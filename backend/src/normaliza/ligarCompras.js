// Aprovar um código de barras no /admin › EANs liga-o às COMPRAS com aquele nome, e não só à ficha (2026-12-26: a
// aprovação criava a ficha e, quando ela já existia, a compra continuava sem código em lista, talão e histórico).
// O mesmo nome noutra cadeia, ou a um preço de outra embalagem, pode ser outro produto: fica por ligar.
import { precosDaLinha, precoCompativel } from './ligarCatalogo.js';

const CADEIA_DA_FONTE = { continente: 'Continente', auchan: 'Auchan', mercadona: 'Mercadona', 'mercadona-off': 'Mercadona', lidl: 'Lidl', 'lidl-fr': 'Lidl', aldi: 'Aldi', pingodoce: 'Pingo Doce' };
const FONTE_COM_PRECO = { Continente: 'continente', Auchan: 'auchan', Mercadona: 'mercadona', 'Pingo Doce': 'pingodoce' }; // preço da própria loja, com código
export const cadeiaDaFonte = (fonte) => {
  const f = String(fonte || '').replace(/^auto-/, '');
  return f.startsWith('pd-verbatim') ? 'Pingo Doce' : CADEIA_DA_FONTE[f] || null;
};

// A cadeia de onde veio a proposta, se lá se comprou; senão a da compra mais recente. linhas: da mais recente para a mais antiga
export function cadeiaDasCompras(linhas, fonte) {
  const c = cadeiaDaFonte(fonte);
  return linhas.some((l) => l.cadeia === c) ? c : linhas[0]?.cadeia ?? null;
}

const meio = (v) => v.slice().sort((a, b) => a - b)[Math.floor((v.length - 1) / 2)];
// precosLoja: os que a loja já pediu por este código. Sem eles, a referência é o preço habitual da casa por este nome.
export function linhasParaLigar(linhas, { cadeia, precosLoja = [] }) {
  const l = linhas.filter((x) => x.cadeia === cadeia && !x.ean && !x.ean_ficha && !x.linha_peso);
  const precos = l.map((x) => precosDaLinha({ ...x, desc: x.descr }));
  const ref = precosLoja.length ? precosLoja : [meio(precos.map((p) => p[0]).filter((p) => p > 0))].filter(Boolean);
  return ref.length ? l.filter((_, i) => precoCompativel(precos[i], ref)) : l;
}

export async function comprasParaLigar(pool, { descricao, ean, fonte }) {
  const [linhas] = await pool.query(
    `SELECT i.id, i.sku_id, i.ean, i.descricao_original AS descr, i.linha_peso, i.quantidade, i.preco_liquido, i.preco_unitario, i.desconto_direto,
            COALESCE(l.cadeia, l.nome) AS cadeia,
            (SELECT pe.ean FROM produto_ean pe WHERE pe.item_id = i.id AND pe.ean IS NOT NULL LIMIT 1) AS ean_ficha
       FROM item i JOIN fatura f ON f.id = i.fatura_id JOIN loja l ON l.id = f.loja_id
      WHERE i.descricao_original = ? AND i.is_non_product = 0
      ORDER BY f.data_compra DESC, i.id DESC`, [descricao]);
  const cadeia = cadeiaDasCompras(linhas, fonte), loja = FONTE_COM_PRECO[cadeia];
  const [precos] = loja ? await pool.query(
    `SELECT preco FROM catalogo_produto WHERE fonte = ? AND ean = ? AND preco > 0
      UNION SELECT preco FROM catalogo_preco_hist WHERE fonte = ? AND ean = ? AND preco > 0`, [loja, ean, loja, ean]) : [[]];
  // a compra que já estava na ficha deste código também fica com ele na linha
  const daFicha = linhas.filter((l) => l.cadeia === cadeia && !l.ean && l.ean_ficha === ean);
  const ligar = [...daFicha, ...linhasParaLigar(linhas, { cadeia, precosLoja: precos.map((p) => Number(p.preco)) })];
  // representa o produto na ficha mesmo que nenhuma compra tenha um preço compatível: quem aprovou foi o dono
  return { cadeia, linhas: ligar, representante: ligar[0] || linhas.find((l) => l.cadeia === cadeia && !l.ean && !l.ean_ficha) || null };
}

export async function gravarNasCompras(pool, ean, linhas) {
  if (!linhas.length) return 0;
  const [r] = await pool.query('UPDATE item SET ean = ? WHERE id IN (?) AND ean IS NULL', [ean, linhas.map((l) => l.id)]);
  return r.affectedRows;
}
