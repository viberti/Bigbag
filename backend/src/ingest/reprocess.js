// Reprocessar uma nota JÁ guardada: re-corre a extração sobre o mesmo ficheiro
// (apanha melhorias de prompt/reconciliação retroativamente) e substitui os
// itens + atualiza os campos da fatura. A loja, o ficheiro e as revisões
// anteriores mantêm-se. ATENÇÃO: substitui os itens — edições manuais de
// quantidade nessa nota perdem-se (o operador está a re-ler de propósito). Os
// aliases (incl. manuais) são preservados: os itens novos re-resolvem pela cache.
import { readFile } from 'node:fs/promises';
import { leitorDeImagem, leitorDePdf } from './extract.js';
import { eanValido } from './produto.js';
import { distribuirDesconto, validarLinhas, pistaCirurgica, problemasLeitura } from './reconcile.js';
import { talaoSemValores } from './talaoValores.js';
import { config } from '../config.js';
import { parseJsonCol } from '../db.js';
import { extrairFormato, precoPorBase } from '../normaliza/formato.js';
import { normalizarItensFatura, mergeNomesIdenticos, limparSkusOrfaos } from '../normaliza/matcher.js';
import { recomputarPpbFatura } from '../normaliza/ppb.js';
import { autoCorrigirOutliers } from '../normaliza/autoCorrige.js';

const num = (v) => (v != null && v !== '' && Number.isFinite(Number(v)) ? Number(v) : null);

// Liga cada item antigo ao item novo correspondente: mesmo EAN, senão a mesma descrição, senão (texto
// relido com diferenças) a mesma posição com o mesmo preço. Linhas repetidas ("CROISSANT" duas vezes)
// ficam uma para cada; só quando a leitura nova juntou linhas é que dois antigos partilham o mesmo novo.
// `antigos`/`novos`: [{ id, descricao_original, ean, preco_liquido }] pela ordem do talão. Pura.
export function religarItens(antigos, novos) {
  const n = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[^a-z0-9]/g, '');
  const pares = new Map(), usados = new Set();
  const precoIgual = (a, x) => Number(x.preco_liquido) === Number(a.preco_liquido);
  const ligar = (serve, repetir = false) => antigos.forEach((a, i) => {
    if (pares.has(a.id)) return;
    const cand = novos.filter((x, k) => (repetir || !usados.has(x.id)) && serve(a, x, i, k));
    const novo = cand.find((x) => precoIgual(a, x)) || cand[0];
    if (novo) { pares.set(a.id, novo.id); usados.add(novo.id); }
  });
  const mesmoEan = (a, x) => !!a.ean && x.ean === a.ean, mesmoNome = (a, x) => n(x.descricao_original) === n(a.descricao_original);
  ligar(mesmoEan);
  ligar(mesmoNome);
  ligar(mesmoEan, true);
  ligar(mesmoNome, true);
  if (antigos.length === novos.length) ligar((a, x, i, k) => i === k && precoIgual(a, x));
  return new Map(antigos.filter((a) => pares.has(a.id)).map((a) => [a.id, pares.get(a.id)]));
}

// Códigos de barras a repor nos itens novos: Map(id novo → ean). O código que veio de fora do talão (lido no
// telefone, aprovado no /admin, achado no catálogo) vale mais do que o da releitura; o que a própria leitura
// anterior tinha tirado do papel (`lidos`) só preenche a falta.
export function eansReligados(antigos, novos, pares, lidos = []) {
  const doTalao = new Set(lidos.map((e) => String(e || '').replace(/\D/g, '')).filter(Boolean));
  const porId = new Map(novos.map((x) => [x.id, x])), repor = new Map();
  for (const a of antigos) {
    const novo = a.ean ? porId.get(pares.get(a.id)) : null;
    if (!novo || novo.ean === a.ean || repor.has(novo.id)) continue;
    if (!novo.ean || !doTalao.has(a.ean)) repor.set(novo.id, a.ean);
  }
  return repor;
}

// Troca os itens e os totais de uma fatura gravada pelos de uma leitura nova, numa transação
// (fichas e fotos religadas). Usada pelo reprocesso e pela correção que corre depois de o talão
// já estar visível (processarNota.js). `dataCompra` só quando a data também deve mudar.
export async function substituirLeitura(pool, faturaId, { dados, rec, itens, needsReview, extracaoJson, dataCompra = null }) {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [antigos] = await conn.query(
      'SELECT id, descricao_original, ean, preco_liquido FROM item WHERE fatura_id = ? ORDER BY id', [faturaId]);
    const [[antes]] = await conn.query('SELECT extracao_json FROM fatura WHERE id = ?', [faturaId]);
    const [fichas] = await conn.query('SELECT p.id, p.item_id FROM produto_ean p JOIN item i ON i.id = p.item_id WHERE i.fatura_id = ?', [faturaId]);
    const [fotos] = await conn.query('SELECT p.id, p.item_id FROM produto_foto p JOIN item i ON i.id = p.item_id WHERE i.fatura_id = ?', [faturaId]);
    const novos = [];
    // Os itens vão ser substituídos: soltar as referências (ficha/fotos por item)
    // antes de apagar; religam-se aos itens novos logo a seguir (religarItens).
    await conn.query(
      'UPDATE produto_ean SET item_id = NULL WHERE item_id IN (SELECT id FROM (SELECT id FROM item WHERE fatura_id = ?) t)',
      [faturaId],
    );
    await conn.query(
      'UPDATE produto_foto SET item_id = NULL WHERE item_id IN (SELECT id FROM (SELECT id FROM item WHERE fatura_id = ?) t)',
      [faturaId],
    );
    await conn.query('DELETE FROM item WHERE fatura_id = ?', [faturaId]);
    for (const it of itens) {
      const eanItem = it.ean ? String(it.ean).replace(/\D/g, '') : null;
      const [ins] = await conn.query(
        `INSERT INTO item (fatura_id, sku_id, descricao_original, ean, linha_peso, quantidade, preco_unitario, preco_liquido,
           preco_por_base, taxa_iva, is_clearance, desconto_direto, is_non_product)
         VALUES (?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          faturaId,
          String(it.descricao_original || '').slice(0, 200),
          eanItem && eanValido(eanItem) ? eanItem : null,
          it.linha_peso ? String(it.linha_peso).slice(0, 80) : null,
          num(it.quantidade) || 1,
          num(it.preco_unitario),
          num(it.preco_liquido),
          it.preco_por_base != null ? num(it.preco_por_base) : null,
          it.taxa_iva != null ? num(it.taxa_iva) : null,
          it.is_clearance ? 1 : 0,
          num(it.desconto_direto) || 0,
          it.is_non_product ? 1 : 0,
        ],
      );
      novos.push({ id: ins.insertId, descricao_original: it.descricao_original, ean: eanItem && eanValido(eanItem) ? eanItem : null, preco_liquido: it.preco_liquido });
    }
    const pares = religarItens(antigos, novos);
    const lidos = (parseJsonCol(antes?.extracao_json)?.itens || []).map((x) => x?.ean);
    for (const [idNovo, ean] of eansReligados(antigos, novos, pares, lidos)) await conn.query('UPDATE item SET ean = ? WHERE id = ?', [ean, idNovo]);
    for (const [tabela, linhas] of [['produto_ean', fichas], ['produto_foto', fotos]]) {
      for (const l of linhas) {
        const para = pares.get(l.item_id);
        if (para) await conn.query(`UPDATE ${tabela} SET item_id = ? WHERE id = ?`, [para, l.id]);
      }
    }
    const nifComprador = String(dados.nif_comprador || '').replace(/\D/g, '').slice(0, 20) || null;
    const formaPag = ['dinheiro', 'cartao', 'mbway', 'outro'].includes(String(dados.forma_pagamento || '').toLowerCase())
      ? String(dados.forma_pagamento).toLowerCase() : null;
    await conn.query(
      'UPDATE fatura SET nif_comprador = COALESCE(?, nif_comprador), forma_pagamento = COALESCE(?, forma_pagamento) WHERE id = ?',
      [nifComprador, formaPag, faturaId],
    );
    await conn.query(
      `UPDATE fatura SET total_impresso = ?, total_reconciliado = ?, discrepancia = ?, needs_review = ?,
         desconto_global = ?, precos_com_iva = ?, extracao_json = ? WHERE id = ?`,
      [
        num(dados.total_impresso),
        num(rec.totalReconciliado),
        num(rec.discrepancia),
        needsReview ? 1 : 0,
        num(dados.desconto_global) || 0,
        num(rec.iva) > 0 ? 0 : 1, // IVA somado EFETIVO (0 se espúrio) → precos_com_iva
        JSON.stringify(extracaoJson),
        faturaId,
      ],
    );
    if (dataCompra) await conn.query('UPDATE fatura SET data_compra = ? WHERE id = ?', [String(dataCompra).slice(0, 10), faturaId]);
    await conn.commit();
  } catch (e) {
    await conn.rollback();
    throw e;
  } finally {
    conn.release();
  }
}

export async function reprocessarFatura(pool, faturaId) {
  const [[f]] = await pool.query(
    'SELECT f.ficheiro_original, f.metodo_extracao, f.data_compra, f.atcud, l.cadeia FROM fatura f JOIN loja l ON l.id = f.loja_id WHERE f.id = ?',
    [faturaId],
  );
  if (!f?.ficheiro_original) throw new Error('Nota sem ficheiro guardado');
  const buf = await readFile(f.ficheiro_original);
  const ehPdf = buf.subarray(0, 5).toString('latin1') === '%PDF-' || /\.pdf$/i.test(f.ficheiro_original);

  // Extração COM loop de auto-correção (igual à ingestão): re-alimenta a
  // discrepância do total E as inconsistências por linha, fica com o melhor.
  const reextrair = (await (ehPdf ? leitorDePdf(buf) : leitorDeImagem(buf))).ler;
  const reconciliar = (d) =>
    distribuirDesconto(d.itens, { descontoGlobal: num(d.desconto_global) || 0, totalImpresso: d.total_impresso, iva: num(d.iva) || 0 });
  const hintLinhas = (linhas) => {
    if (!linhas?.length) return '';
    const l = linhas[0];
    return ` ATENÇÃO À LINHA "${l.descricao}": ${l.quantidade} × ${l.preco_unitario} = ${l.esperado}, mas o "valor" lido foi ${l.valor} — corrige para ${l.esperado}.`;
  };

  let dados = await reextrair();
  let rec = reconciliar(dados);
  let linhasInc = validarLinhas(dados.itens);
  for (let i = 0; i < config.openrouter.maxCorrecoes && (!rec.extracaoBate || linhasInc.length) && dados.total_impresso != null; i++) {
    const hint = `A soma dos itens deu ${rec.subtotal} mas o total impresso é ${dados.total_impresso} (diferença ${rec.discrepancia}). Reverifica: itens a peso, descontos/promoções, e itens em falta ou a mais.${pistaCirurgica(rec.itens, rec.discrepancia)}${hintLinhas(linhasInc)} Devolve o JSON corrigido.`;
    let d2, r2, li2;
    try {
      d2 = await reextrair(hint);
      r2 = reconciliar(d2);
      li2 = validarLinhas(d2.itens);
    } catch {
      break;
    }
    if (problemasLeitura(r2, li2) < problemasLeitura(rec, linhasInc)) {
      dados = d2;
      rec = r2;
      linhasInc = li2;
    } else break;
  }
  const itens = rec.itens;
  for (const it of itens) {
    if (it.is_non_product) {
      it.preco_por_base = null;
      continue;
    }
    const fmt = extrairFormato([it.descricao_original, it.linha_peso].filter(Boolean).join(' '));
    it.preco_por_base = precoPorBase({ preco_liquido: it.preco_liquido, quantidade: it.quantidade }, fmt);
  }
  const extracaoJson = {
    loja: dados.loja,
    data_compra: dados.data_compra,
    subtotal: dados.subtotal,
    desconto_global: dados.desconto_global,
    iva: dados.iva,
    total_impresso: dados.total_impresso,
    itens: dados.itens,
  };
  // Releitura VAZIA: nunca trocar itens bons por nada (a transação abaixo apaga os atuais).
  if (!itens.length || talaoSemValores({ ...dados, itens })) throw new Error('A releitura não trouxe itens nem valores — mantive a leitura anterior');
  if (dados.total_impresso == null) dados.total_impresso = rec.totalReconciliado;
  // a data guardada não muda no reprocesso; se a relida não a confirma, fica para rever
  // (data vinda do QR fiscal é exata: não precisa de confirmação)
  const dataPorConfirmar = !f.atcud && (!dados.data_compra || String(dados.data_compra).slice(0, 10) !== String(f.data_compra).slice(0, 10));
  const needsReview = !rec.extracaoBate || linhasInc.length > 0 || dataPorConfirmar;

  dados.desconto_global = rec.descontoGlobal; // inclui o cupão que vinha espalhado pelas linhas
  await substituirLeitura(pool, faturaId, { dados, rec, itens, needsReview, extracaoJson });

  // Re-resolve os SKUs (com contexto da cadeia) e recomputa o preco_por_base
  // respeitando o unidade_base do SKU. Best-effort.
  await normalizarItensFatura(pool, faturaId, { cadeia: f.cadeia }).catch(() => {});
  // Funde SKUs de nome idêntico (como a ingestão) — senão re-canonicalizar pode
  // recriar duplicados (ex.: "Maçã Gala" com marca diferente).
  try {
    const [skuRows] = await pool.query(
      'SELECT DISTINCT s.nome_canonico FROM item i JOIN sku_normalizado s ON s.id = i.sku_id WHERE i.fatura_id = ?',
      [faturaId],
    );
    await mergeNomesIdenticos(pool, new Set(skuRows.map((r) => r.nome_canonico)));
  } catch {
    /* noop */
  }
  await recomputarPpbFatura(pool, faturaId).catch(() => {});
  // Auto-correção de outliers (pack não capturado) — mesma passada da ingestão.
  await autoCorrigirOutliers(pool, { aplicar: true }).catch(() => {});
  // Limpa SKUs órfãos que o re-canonicalizar possa ter deixado (0 itens, sem
  // alias manual). Mantém a lista de produtos limpa sem tocar em curadoria.
  await limparSkusOrfaos(pool).catch(() => {});

  return { fatura_id: faturaId, n_itens: itens.length, needs_review: needsReview, discrepancia: rec.discrepancia };
}
