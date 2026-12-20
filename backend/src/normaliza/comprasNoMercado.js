// LISTA PARA UM MERCADO (dono, 2026-12-20: "hoje a Sue quer ir ao Continente, então a lista será com
// produtos de lá"): de cada item da lista, o produto que a casa costuma comprar NESSE mercado e o preço da
// última vez. Só talões. Puro.
// Juízo humano (revisão 2026-12-20, dono): o que não se compra lá há mais de 12 meses não conta, a mesma
// janela do "Onde ir hoje?" (ondeIr.js), para os dois dizerem o mesmo.
import { cabecaDe } from './referenciaCatalogo.js';
import { familiaPorNome } from './familia.js';
import { paraTalao } from './nomesBr.js';
export const MESES = 12;

// "Já comprado lá" é uma afirmação: tem de ser o MESMO tipo de produto. O reconhecimento por palavras da lista
// é mais largo ("Pizza" → queijo ralado para pizza, "Massa" → massa de alho, "Aveia" → bolacha de aveia).
export function mesmoProduto(pedido, nomeSku) {
  const fa = familiaPorNome(paraTalao(pedido)), fb = familiaPorNome(paraTalao(nomeSku));
  return cabecaDe(pedido) === cabecaDe(nomeSku) ? !fa || !fb || fa === fb : !!fa && fa === fb && familiaPorNome(cabecaDe(nomeSku)) === fb; // "Creme de barrar de aveia" não é aveia
}

const porKg = (r) => r.unidade === 'kg' && Number(r.ppb) > 0 && !Number(r.pef); // pef = talão sem o peso
const comPreco = (r) => Number(r.pu) > 0 || (Number(r.ppb) > 0 && !Number(r.pef));

// compras = as do item NESSE mercado, mais recentes primeiro [{ sku_id, fatura_id, data, ppb, pu, pef, saldo, unidade }]
// → { vezes, compra (a última do produto escolhido), preco (a linha que dá o preço | null) } | null
export function compraNoMercado(compras, { peso = false, desde = '' } = {}) {
  const serve = peso ? porKg : comPreco;
  const porSku = new Map();
  for (const r of compras) {
    if (Number(r.saldo) || String(r.data) < desde) continue;
    (porSku.get(r.sku_id) || porSku.set(r.sku_id, []).get(r.sku_id)).push(r);
  }
  const grupos = [...porSku.values()].map((rs) => ({ rs, vezes: new Set(rs.map((r) => r.fatura_id)).size, preco: rs.find(serve) || null }));
  // o mais comprado lá; um sem preço utilizável só ganha se nenhum o tiver
  grupos.sort((a, b) => !!b.preco - !!a.preco || b.vezes - a.vezes || String(b.rs[0].data).localeCompare(String(a.rs[0].data)));
  const g = grupos[0];
  return g ? { vezes: g.vezes, compra: g.rs[0], preco: g.preco } : null;
}
