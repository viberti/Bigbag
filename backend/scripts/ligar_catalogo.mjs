// Liga nomes de talão ao produto exato da loja online da mesma cadeia (normaliza/ligarCatalogo.js).
//   node --env-file=.env scripts/ligar_catalogo.mjs              → ensaio: mostra o que ligaria (não grava)
//   … --aplicar                  grava as seguras confirmadas pela IA; desacordo → sugestão no /admin › EANs
//   … --fatura=ID --aplicar      só os nomes de um talão (corre assim a cada talão novo, em processo à parte:
//                                o catálogo ocupa ~200 MB e não pode prender o servidor)
//   … --avaliar                  mede nos nomes já ligados: acerto da regra e da regra + IA
//   … --desfazer=ficheiro        repõe as linhas de logs/ligacoes_catalogo.ndjson (ou de um pedaço dele)
// O que o dono já aprovou ou recusou no /admin › EANs nunca é alterado aqui.
import fs from 'node:fs';
import { getPool } from '../src/db.js';
import { FONTE_DA_CADEIA, indiceDoCatalogo, candidatosDoCatalogo, decidir, precoCompativel, escolherNoCatalogo, precosDaLinha } from '../src/normaliza/ligarCatalogo.js';
import { atualizarConteudoFicha } from '../src/normaliza/conteudo.js';
import { eanSuspeito } from '../src/ingest/enriquecer.js';
import { refrescarPpb } from '../src/normaliza/ppb.js';

const arg = (n) => process.argv.find((a) => a === `--${n}` || a.startsWith(`--${n}=`))?.split('=')[1] ?? (process.argv.includes(`--${n}`) ? true : null);
const APLICAR = !!arg('aplicar'), AVALIAR = !!arg('avaliar'), FATURA = Number(arg('fatura')) || null;
const cadeia = 'Continente', regra = FONTE_DA_CADEIA[cadeia], FONTE = `auto-${regra.fonte}`;
const REGISTO = new URL('../../logs/ligacoes_catalogo.ndjson', import.meta.url); // para desfazer: linha a linha
const NAO_LIGAR = new Set([1197]); // leite enriquecido Continente: à espera do dono conferir a embalagem (2026-12-20)
const pool = getPool();

if (arg('desfazer')) {
  for (const t of fs.readFileSync(arg('desfazer'), 'utf8').split('\n').filter(Boolean)) {
    const r = JSON.parse(t);
    await pool.query('UPDATE item SET ean = NULL, preco_por_base = ? WHERE id = ? AND ean = ?', [r.ppb_antes, r.item_id, r.ean]);
    await pool.query("UPDATE match_ean_sugestao SET estado = 'pendente', decidido_em = NULL WHERE descricao = ? AND ean = ? AND fonte = ?", [r.desc, r.ean, FONTE]);
  }
  process.exit(0);
}

const [linhas] = await pool.query(
  `SELECT i.id, i.fatura_id, i.descricao_original AS descr, i.ean, i.linha_peso, i.quantidade, i.preco_liquido, i.preco_unitario, i.desconto_direto, i.preco_por_base, i.sku_id, s.nome_canonico
     FROM item i JOIN fatura f ON f.id = i.fatura_id JOIN loja l ON l.id = f.loja_id LEFT JOIN sku_normalizado s ON s.id = i.sku_id
    WHERE COALESCE(l.cadeia, l.nome) = ? AND i.is_non_product = 0 AND i.descricao_original IS NOT NULL`, [cadeia]);
// ligação por scan/foto que só ficou na ficha (sem código na linha) também é resposta conhecida
const [porFicha] = await pool.query('SELECT item_id, ean FROM produto_ean WHERE item_id IN (?) AND ean IS NOT NULL', [linhas.map((l) => l.id).concat(0)]);
const eanFicha = new Map(porFicha.map((r) => [r.item_id, r.ean]));
const [sugs] = await pool.query('SELECT descricao, fonte, estado FROM match_ean_sugestao');
const decisao = new Map(sugs.map((r) => [r.descricao, r]));

const nomes = new Map();
for (const l of linhas) {
  const g = nomes.get(l.descr) || nomes.set(l.descr, { desc: l.descr, nome: l.nome_canonico, eans: new Set(), precos: new Set(), linhas: [], peso: false }).get(l.descr);
  const ean = l.ean || eanFicha.get(l.id);
  if (ean) g.eans.add(ean);
  if (l.linha_peso || NAO_LIGAR.has(l.sku_id) || /^2/.test(ean || '')) g.peso = true;
  precosDaLinha({ ...l, desc: l.descr }).forEach((p) => g.precos.add(p));
  g.linhas.push(l);
}
const alvo = [...nomes.values()].filter((g) => !g.peso && (AVALIAR ? g.eans.size === 1
  : g.linhas.some((l) => !l.ean && (!FATURA || l.fatura_id === FATURA)) && g.eans.size <= 1
  && decisao.get(g.desc)?.estado !== 'rejeitado'
  && !(FATURA && decisao.get(g.desc)?.fonte === FONTE && decisao.get(g.desc).estado === 'pendente'))); // dúvida já posta: não volta a perguntar
if (!alvo.length) { console.log('[ligar] nada por ligar'); process.exit(0); }

const [cat] = await pool.query("SELECT ean, nome, marca, preco, preco_por_base, unidade_base FROM catalogo_produto WHERE fonte = ? AND ean IS NOT NULL AND ean <> '' AND nome IS NOT NULL", [regra.fonte]);
const [hist] = await pool.query('SELECT DISTINCT ean, preco FROM catalogo_preco_hist WHERE fonte = ? AND ean IS NOT NULL AND preco > 0', [regra.fonte]);
const ind = indiceDoCatalogo(cat, hist, regra);

const res = { ligados: 0, duvidas: 0, sem: 0, falhas: 0 };
const ficou = [];
async function tratar(g) {
  const precos = [...g.precos];
  const cands = candidatosDoCatalogo(ind, { desc: g.desc, nome: g.nome, precos });
  const d = decidir(g.desc, cands);
  const conhecido = [...g.eans][0] || null;
  // outra compra com o MESMO nome já tem código: a proposta é esse código, e a IA confere na mesma
  const c = !AVALIAR && conhecido ? cands.find((x) => x.ean === conhecido) : d.escolha;
  const proposta = !AVALIAR && conhecido ? c?.precoIgual && c.sNome > 0.55 : d.segura || (d.boa && d.gemeo);
  if (!c || !proposta || eanSuspeito(g.desc, { nomeCand: c.nome })) { res.sem++; if (AVALIAR) ficou.push({ g, d, conhecido }); return; }
  let ia;
  try { ia = await escolherNoCatalogo({ desc: g.desc, cadeia, precos, cands: [c, ...cands.filter((x) => x !== c)] }); }
  catch (e) { res.falhas++; console.warn(`[ligar] IA falhou em "${g.desc}": ${e.message}`); return; }
  ficou.push({ g, d, c, conhecido, cands, ok: ia === c.ean && (!d.gemeo || (!AVALIAR && !!conhecido)), ia: ia === c.ean && d.gemeo ? 'o mesmo, mas há 2 códigos com este nome' : cands.find((x) => x.ean === ia)?.nome || 'nenhum', via: conhecido ? 'mesmo nome + IA' : 'regra + IA' });
}
const fila = [...alvo];
await Promise.all(Array.from({ length: 6 }, async () => { while (fila.length) await tratar(fila.shift()); }));

if (AVALIAR) {
  const s = ficou.filter((x) => x.ok != null), conf = s.filter((x) => x.ok), certo = (x) => x.c.ean === x.conhecido;
  console.log(`nomes conhecidos: ${alvo.length} · 1.º certo: ${ficou.filter((x) => x.d.escolha?.ean === x.conhecido).length}`);
  console.log(`propostos pela regra: ${s.filter(certo).length}/${s.length} certos · confirmados pela IA: ${conf.filter(certo).length}/${conf.length} certos`);
  for (const x of s) if (!certo(x) || !x.ok) console.log(`  ${certo(x) ? 'certo mas a IA discorda' : x.ok ? 'ERRO' : 'erro travado pela IA'}: "${x.g.desc}" → ${x.c.nome} · IA: ${x.ia}`);
  process.exit(0);
}

const { consultarOuGuardar } = APLICAR ? await import('../src/routes/produto.js') : {};
for (const x of ficou) {
  const { ok, g, c } = x;
  const alvoLinhas = g.linhas.filter((l) => !l.ean && !eanFicha.has(l.id) && precoCompativel(precosDaLinha({ ...l, desc: l.descr }), c.precos));
  console.log(`${ok ? 'LIGA  ' : 'DÚVIDA'} "${g.desc}" → ${c.nome} (${c.ean}) · ${alvoLinhas.length}/${g.linhas.filter((l) => !l.ean).length} linhas${ok ? '' : ` · IA: ${x.ia}`} · ${x.via}`);
  ok ? res.ligados++ : res.duvidas++;
  if (!APLICAR) continue;
  try {
    const sug = decisao.get(g.desc);
    if (!sug || sug.estado === 'pendente' || sug.fonte === FONTE) {
      const alt = x.cands.filter((y) => y.ean !== c.ean).slice(0, 3).map((y) => `${y.ean}|${y.nome}|${Math.min(0.99, Math.max(0, y.score)).toFixed(2)}`).join('||') || null;
      await pool.query(
        `INSERT INTO match_ean_sugestao (descricao, ean, nome_cand, marca, fonte, confianca, preco_pago, preco_cand, alternativas, estado, decidido_em)
           VALUES (?,?,?,?,?,?,?,?,?,?,${ok ? 'NOW()' : 'NULL'})
         ON DUPLICATE KEY UPDATE ean=VALUES(ean), nome_cand=VALUES(nome_cand), marca=VALUES(marca), fonte=VALUES(fonte), confianca=VALUES(confianca),
           preco_pago=VALUES(preco_pago), preco_cand=VALUES(preco_cand), alternativas=VALUES(alternativas), formato_pago=NULL, formato_cand=NULL, estado=VALUES(estado), decidido_em=VALUES(decidido_em)`,
        [g.desc.slice(0, 200), c.ean, c.nome.slice(0, 255), c.marca?.slice(0, 120) ?? null, FONTE, Math.max(0, Math.min(0.99, c.score)).toFixed(2),
          [...g.precos][0] ?? null, c.precos[0] ?? null, alt?.slice(0, 1000) ?? null, ok ? 'aprovado' : 'pendente']);
    }
    if (!ok || !alvoLinhas.length) continue;
    fs.appendFileSync(REGISTO, alvoLinhas.map((l) => JSON.stringify({ quando: new Date().toISOString(), item_id: l.id, desc: g.desc, ean: c.ean, ppb_antes: l.preco_por_base }) + '\n').join(''));
    // a ficha primeiro: se falhar, a linha não fica com um código sem nome
    // ficha que já existe não se toca: pode ter correções à mão (ex.: peso escorrido da muçarela)
    const [[existe]] = await pool.query('SELECT 1 AS ok FROM produto_ean WHERE ean = ? AND nome IS NOT NULL', [c.ean]);
    if (!existe) {
      const ficha = await consultarOuGuardar(c.ean, { traduzir: true });
      if (!ficha.encontrado) throw new Error('sem ficha');
      await atualizarConteudoFicha(pool, c.ean);
    }
    await pool.query('UPDATE item SET ean = ? WHERE id IN (?) AND ean IS NULL', [c.ean, alvoLinhas.map((l) => l.id)]);
    const sku = alvoLinhas.at(-1).sku_id;
    await pool.query('UPDATE produto_ean SET sku_id = COALESCE(sku_id, ?) WHERE ean = ?', [sku, c.ean]);
    await pool.query("INSERT IGNORE INTO produto_nome (ean, sku_id, nome, origem) VALUES (?,?,?,'talao')", [c.ean, sku, g.desc]);
  } catch (e) { res.falhas++; console.error(`[ligar] "${g.desc}": ${e.message}`); }
}
// a ficha traz o tamanho da embalagem → €/kg só das linhas que não o tinham
if (APLICAR && res.ligados) await refrescarPpb(pool);
console.log(`[ligar] memória ${Math.round(process.resourceUsage().maxRSS / 1024)} MB · ${process.uptime().toFixed(0)} s`);
console.log(`[ligar] ${APLICAR ? '' : 'ENSAIO '}ligados ${res.ligados} · dúvidas ${res.duvidas} · sem proposta segura ${res.sem} · falhas ${res.falhas}`);
process.exit(0);
