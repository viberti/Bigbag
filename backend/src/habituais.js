// Produtos HABITUAIS da casa na FORMA GERAL (folha "Habituais" e arranque da lista): "Tomate Cacho" e
// "Tomate Chuça" são o mesmo hábito, "Tomate". Conta idas distintas e traz o preço da última compra:
// por kg no que se pesa ao balcão, por unidade no resto (pack de 6 leites → preço de 1).
import { formaLista } from './nomeGeral.js';
import { chaveItemLista } from './normaliza/categoria.js';
import { pecasDaLinha } from './normaliza/formato.js';

export async function habituaisGerais(pool, { dias = 60, minIdas = 2, limite = 40 } = {}) {
  const [rows] = await pool.query(
    `SELECT COALESCE(s.nome_simplificado, s.nome_canonico) AS nome, s.categoria, s.unidade_base AS unidade, s.formato_valor AS formato,
            i.fatura_id, i.descricao_original AS descricao, i.linha_peso, i.preco_por_base AS ppb, i.ppb_inferido AS inferido,
            i.preco_liquido * IF(f.precos_com_iva = 0 AND i.taxa_iva IS NOT NULL, 1 + i.taxa_iva, 1) / GREATEST(i.quantidade, 1) AS pago
       FROM item i JOIN fatura f ON f.id = i.fatura_id JOIN sku_normalizado s ON s.id = i.sku_id
      WHERE i.is_non_product = 0 AND f.needs_review = 0 AND f.data_compra >= CURDATE() - INTERVAL ? DAY AND f.data_compra <= CURDATE()
      ORDER BY f.data_compra DESC, i.id DESC`, [dias]);
  const gerais = new Map(); // nome do produto → forma geral
  const por = new Map();
  for (const r of rows) {
    if (!gerais.has(r.nome)) gerais.set(r.nome, await formaLista(pool, r.nome));
    const produto = gerais.get(r.nome);
    const k = chaveItemLista(produto);
    if (!k) continue;
    let e = por.get(k);
    if (!e) por.set(k, e = { produto, categoria: r.categoria, idas: new Set(), ultimo_preco: null, unidade: null });
    e.idas.add(r.fatura_id);
    if (e.ultimo_preco == null && Number(r.pago) > 0) {
      const peso = r.linha_peso && r.unidade === 'kg' && Number(r.ppb) > 0;
      e.ultimo_preco = Math.round((peso ? Number(r.ppb) : Number(r.pago) / pecasDaLinha(r)) * 100) / 100;
      if (peso) e.unidade = 'kg';
    }
  }
  return [...por.values()].map((e) => ({ ...e, idas: e.idas.size })).filter((e) => e.idas >= minIdas)
    .sort((a, b) => b.idas - a.idas).slice(0, limite);
}
