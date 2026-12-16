// PROMOÇÕES na lista de compras: "Leite" → "Promo: Nova Açores 1 L · 0,79 € no Lidl com Lidl Plus".
// Lê os folhetos com datas (catalogo_preco_datado: Aldi e Lidl) e liga-os ao que está escrito na lista.
// É só um aviso: nunca entra no histórico nem substitui o preço do talão. Na dúvida, não avisa:
//  - só descontos verdadeiros (a loja mostra o preço anterior, mais alto);
//  - mesma palavra-cabeça, todas as palavras pedidas, mesma secção e mesma família;
//  - nada que mude o produto sem ter sido pedido (OUTRO_PRODUTO);
//  - se a casa já paga menos por kg/L, não há aviso.
// OUTRO_PRODUTO, limites e cadeias são juízo humano. Revisão: 2026-12-16, dono.
import { norm, grupoDeNome, nomeSemMarca, GRUPO_OUTROS } from './categoria.js';
import { marcaDeterministica } from './marca.js';
import { familiaPorNome } from './familia.js';
import { doMesmoTipo } from './referenciaCatalogo.js';
import { chaveMarca } from '../marcaCompra.js';

export const DIAS_ANTES = 7;      // avisa de promoções que começam até daqui a uma semana
export const MAX_DURACAO = 45;    // "promoção" de meses é o preço normal da loja
const CADEIA = { aldi: 'Aldi', lidl: 'Lidl' };
// "com X" muda o produto (lixívia com detergente, pão com chouriço); "sem grainha/pele/espinha" não.
const OUTRO_PRODUTO = /\b(com|sem(?! (?:grainha|pele|espinha|osso))|forma|queijo|chourico|detergente|preta|ralad[oa]s?|condensado|evaporado|po|vegetal|culinaria|bebe|infantil|solave[il]|soluvel|liquid[oa]s?|panad[oa]s?|recheado?a?s?|recheio|aromatizad[oa]s?|pre|cozid[oa]s?|frit[oa]s?|assad[oa]s?|fumad[oa]s?|congelad[oa]s?|mini|gato|cao|capsulas?|cevada|doce|biscoitos?|zero|light|biologic[oa]s?|bio|integral|sabor|para|molho|desfiad[oa]|preparad[oa]|especiarias|temperad[oa]s?)\b/g;

const dias = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);

// Puro: a promoção é do produto pedido?
export function promoServe(item, promo) {
  const nomeP = promo.nome;
  if (!doMesmoTipo(item.nome, [{ nome: nomeP }]).length) return false;
  if (item.marca && chaveMarca(item.marca) !== chaveMarca(promo.marca || '')) return false;
  const pedido = norm(item.nome);
  for (const [w] of norm(nomeP).matchAll(OUTRO_PRODUTO)) if (!new RegExp(w.length > 4 ? `\\b${w.slice(0, -1)}` : `\\b${w}\\b`).test(pedido)) return false;
  const g = grupoDeNome(nomeP);
  if (item.grupo && item.grupo !== GRUPO_OUTROS && g !== GRUPO_OUTROS && g !== item.grupo) return false;
  const fi = familiaPorNome(item.nome), fp = familiaPorNome(nomeP);
  return !(fi && fp && fi !== fp);
}

// Puro: a melhor promoção para um item, ou null. `promos` já só com descontos verdadeiros.
export function melhorPromo(item, promos, hoje) {
  const casa = item.melhor_preco > 0 && item.unidade_base ? { v: Number(item.melhor_preco), u: item.unidade_base } : null;
  const boas = promos.filter((p) => {
    if (!(Number(p.preco_normal) > Number(p.preco))) return false;
    if (!p.valido_ate || p.valido_ate < hoje || dias(hoje, p.valido_de) > DIAS_ANTES || dias(p.valido_de, p.valido_ate) > MAX_DURACAO) return false;
    if (!promoServe(item, p)) return false;
    if (!casa) return true;
    return p.unidade_base === casa.u && p.preco_por_base > 0 && Number(p.preco_por_base) < casa.v;
  });
  // a mais barata por kg/L; sem €/base, a de maior desconto. Em vigor antes de futura, em caso de empate.
  boas.sort((a, b) => (a.unidade_base && a.unidade_base === b.unidade_base && a.preco_por_base > 0 && b.preco_por_base > 0 ? a.preco_por_base - b.preco_por_base : 0)
    || a.preco / a.preco_normal - b.preco / b.preco_normal || a.valido_de.localeCompare(b.valido_de));
  const p = boas[0];
  if (!p) return null;
  return {
    loja: CADEIA[p.fonte] || p.fonte, nome: p.nome, marca: p.marca || null, tamanho: p.formato || null,
    preco: Number(p.preco), antes: Number(p.preco_normal), por_kg: !p.formato && p.unidade_base === 'kg' && Math.abs(p.preco - p.preco_por_base) < 0.01,
    condicao: p.condicao || null, de: p.valido_de, ate: p.valido_ate, comeca_depois: p.valido_de > hoje,
  };
}

let _cache = null; // { em, dia, promos, versao }
export async function promocoesAtuais(pool) {
  const hoje = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Lisbon' }).format(new Date());
  if (_cache && _cache.dia === hoje && Date.now() - _cache.em < 30 * 60000) return _cache;
  const [promos] = await pool.query(
    `SELECT d.fonte, d.sku_fonte, p.nome, p.marca, p.formato, p.unidade_base, d.preco, d.preco_normal, d.preco_por_base, d.condicao, d.valido_de, d.valido_ate
       FROM catalogo_preco_datado d JOIN catalogo_produto p ON p.fonte = d.fonte AND p.sku_fonte = d.sku_fonte
      WHERE d.preco_normal > d.preco AND d.moeda = 'EUR' AND d.valido_ate >= ? AND d.valido_de <= ? + INTERVAL ? DAY
        AND d.visto_em >= NOW() - INTERVAL 9 DAY`, [hoje, hoje, DIAS_ANTES]);
  for (const p of promos) {
    if (p.marca === 'Marca Exclusiva ALDI') p.marca = null;
    p.nome = p.nome.replace(/^msc /i, '');
    if (p.marca) continue;
    // o Lidl põe a marca no nome ("Nova Açores Leite Meio Gordo"): sem a tirar, o produto seria "Nova"
    const m = (await marcaDeterministica(pool, p.nome).catch(() => null))?.marca;
    if (m && norm(p.nome).startsWith(`${norm(m)} `)) { p.marca = m; p.nome = nomeSemMarca(p.nome, m); }
  }
  _cache = { em: Date.now(), dia: hoje, promos };
  _cache.versao = `${hoje}:${promos.length}:${promos.reduce((s, p) => s + Number(p.preco) * 100, 0).toFixed(0)}`;
  return _cache;
}

// Entra no ETag da lista: folheto novo (ou dia novo) → o telemóvel volta a pedir a lista.
export async function versaoPromocoes(pool) {
  try { return (await promocoesAtuais(pool)).versao; } catch { return ''; }
}

export async function aplicarPromocoes(pool, itens) {
  try {
    const { promos, dia } = await promocoesAtuais(pool);
    for (const it of itens) it.promo = melhorPromo(it, promos, dia);
  } catch (e) { console.error('[lista] promoções:', e.message); } // aviso é extra: a lista nunca falha por ele
}
