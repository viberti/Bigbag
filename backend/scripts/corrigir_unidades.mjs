// Corrige a UNIDADE DE COMPARAÇÃO dos produtos (sku_normalizado) e refaz o €/base das compras.
//   node --env-file=.env scripts/corrigir_unidades.mjs            ← mostra o que mudaria (nada fica gravado)
//   node --env-file=.env scripts/corrigir_unidades.mjs --aplicar  ← grava (cópia prévia em ~/corrigir_unidades_<data>.json)
// Regras (gerais, as mesmas de formato.js/ppb.js):
//   1. conteúdo da embalagem em falta na ficha → o dos catálogos, pelo mesmo código de barras
//   2. produto contado (ovos, cápsulas, sacos do lixo) guardado em kg/L → unidade
//   3. produto em 'un' cujas linhas trazem peso/volume → kg/L
//   4. tamanho impossível em kg/L (16 crepes = "16 kg") → sem tamanho
//   5. €/base de todas as compras. Um valor calculado nunca se troca por vazio, salvo se for contado.
import { writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { getPool, closePool } from '../src/db.js';
import { extrairFormato, comparaPorUnidade, vendidoEmCaixa } from '../src/normaliza/formato.js';
import { atualizarConteudoFicha } from '../src/normaliza/conteudo.js';
import { autoCorrigirOutliers } from '../src/normaliza/autoCorrige.js';
import { recomputarPpbFatura, precoPecaImpresso } from '../src/normaliza/ppb.js';

const APLICAR = process.argv.includes('--aplicar');
const c = await getPool().getConnection();
await c.beginTransaction();
try {
  const foto = async () => new Map((await c.query(
    `SELECT i.id, i.fatura_id, i.sku_id, i.descricao_original d, i.linha_peso lp, i.quantidade q, i.preco_liquido p, i.preco_por_base b, i.peso_em_falta pef,
            s.nome_canonico n, s.unidade_base u, s.formato_valor fv, pe.conteudo_unidade cu
       FROM item i LEFT JOIN sku_normalizado s ON s.id = i.sku_id LEFT JOIN produto_ean pe ON pe.ean = i.ean WHERE i.is_non_product = 0`))[0].map((r) => [r.id, r]));
  const [copiaSku] = await c.query('SELECT id, unidade_base, formato_valor FROM sku_normalizado');
  const [copiaFicha] = await c.query('SELECT ean, conteudo_valor, conteudo_unidade, conteudo_pack FROM produto_ean');
  const antes = await foto();
  // ovos: caixa de 24 com "quantidade 2" lida a mais; valor conferido à mão, não recalcular
  await c.query('UPDATE item SET ppb_inferido = 1 WHERE id = 3566 AND ppb_inferido = 0');

  const [fichas] = await c.query(`SELECT DISTINCT pe.ean FROM produto_ean pe JOIN item i ON i.ean = pe.ean WHERE pe.conteudo_valor IS NULL`);
  for (const { ean } of fichas) await atualizarConteudoFicha(c, ean);

  const porSku = new Map();
  for (const r of (await foto()).values()) if (r.sku_id) (porSku.get(r.sku_id) || porSku.set(r.sku_id, []).get(r.sku_id)).push(r);
  for (const [id, ls] of porSku) {
    const { n, u, fv } = ls[0];
    const fmts = ls.map((l) => extrairFormato([l.d, l.lp].filter(Boolean).join(' ')));
    let nu = u, nfv = fv;
    if (u !== 'un') {
      if (comparaPorUnidade(n)) { nu = 'un'; nfv = 1; }
      else if (Number(fv) >= 3 && !fmts.some((f) => f.unidade_base === u && Math.abs(f.formato_valor - Number(fv)) < 0.01)) nfv = 1;
    } else if (!comparaPorUnidade(n)) {
      const peso = { kg: 0, L: 0 }; let naLinha = 0, contagem = 0;
      ls.forEach((l, i) => {
        if (precoPecaImpresso({ linha_peso: l.lp, preco_liquido: l.p, unidade_base: 'un' }) != null) { contagem++; return; }
        const f = fmts[i];
        if (f.unidade_base !== 'un') { peso[f.unidade_base]++; naLinha++; }
        else if (f.formato_valor > 1 || l.cu === 'un') contagem++;
        else if (l.cu) peso[l.cu]++;
      });
      const tot = peso.kg + peso.L;
      if (tot && !(peso.kg && peso.L) && !contagem && (tot / ls.length >= 0.5 || (naLinha && tot / ls.length >= 1 / 3))) nu = peso.kg ? 'kg' : 'L';
    }
    if (nu !== u || nfv !== fv) {
      console.log(`PRODUTO ${id} ${n}: ${u}/${fv} → ${nu}/${nfv} (${ls.length} compras)`);
      await c.query('UPDATE sku_normalizado SET unidade_base = ?, formato_valor = ? WHERE id = ?', [nu, nfv, id]);
    }
  }

  for (const f of new Set([...antes.values()].map((r) => r.fatura_id))) await recomputarPpbFatura(c, f);
  // embalagens de N vendidas como uma ("LEITE MEIO GORDO 5,16" = 6 pacotes)
  for (const x of (await autoCorrigirOutliers(c, { aplicar: true })).corrigidos) console.log(`pack ${x.id} ${x.descr}: ${x.de} → ${x.para} (÷${x.pack})`);
  const depois = await foto();
  const cont = { 'com→sem': 0, 'sem→com': 0, muda: 0, mantido: 0 };
  for (const [id, a] of antes) {
    const d = depois.get(id);
    if (a.b != null && d.b == null && a.u === d.u && !vendidoEmCaixa(`${d.n} ${d.d}`)
      && Math.abs(Number(a.b) - Number(a.p) / (Number(a.q) || 1)) > 0.0002) { // já era calculado
      await c.query('UPDATE item SET preco_por_base = ?, peso_em_falta = ? WHERE id = ?', [a.b, a.pef, id]);
      cont.mantido++; console.log(`mantido ${id} ${a.d} ${a.b}`); continue;
    }
    if ((a.b == null) === (d.b == null) && Math.abs(Number(a.b ?? 0) - Number(d.b ?? 0)) < 0.0002) continue;
    cont[d.b == null ? 'com→sem' : a.b == null ? 'sem→com' : 'muda']++;
    console.log(`${id} f${a.fatura_id} ${a.d}${a.lp ? ` (${a.lp})` : ''} q${a.q} ${a.p} [${d.n} ${d.u}] ${a.b} → ${d.b}`);
  }
  console.log(cont);
  if (APLICAR) {
    const fich = `${homedir()}/corrigir_unidades_${new Date().toISOString().slice(0, 16).replace(':', '')}.json`;
    await writeFile(fich, JSON.stringify({ sku: copiaSku, fichas: copiaFicha, itens: [...antes.values()] }), { mode: 0o600 });
    await c.commit(); console.log('GRAVADO; cópia do estado anterior em', fich);
  } else { await c.rollback(); console.log('(ensaio: nada gravado)'); }
} catch (e) { await c.rollback(); throw e; } finally { c.release(); await closePool(); }
