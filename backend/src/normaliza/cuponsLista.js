// CUPONS na lista de compras: "Peito de peru" → "Cupom de 25% no Continente · cartão da Ana · até 26/12".
// O cupom é de UM cartão, por isso o aviso diz de quem é. Só um aviso: não mexe em preços nem no histórico.
// Na dúvida não avisa (mesmas regras das promoções, promoServe). Cupom sobre a compra toda não é de nenhum
// produto: fica guardado, sem aviso. Vocabulário é juízo humano. Revisão: 2026-12-20, dono.
import { norm, grupoDeNome, GRUPO_OUTROS } from './categoria.js';
import { familiaPorNome } from './familia.js';
import { promoServe, DIAS_ANTES } from './promocoesLista.js';

const ESPECIES = new Set(['frango', 'boi', 'porco', 'peru', 'pato', 'cordeiro']);
const NAO_FRESCA = /\b(hamburguer(es)?|almondegas?|panad[oa]s?|espetadas?|salsichas?|fiambre|fatiad[oa]s?|fumad[oa]s?|temperad[oa]s?|congelad[oa]s?|nuggets|cozid[oa]s?)\b/;

// Puro: texto da loja → { produtos: [nomes], marcas: [nomes] }
export function lerCupom(texto) {
  const t = String(texto || '').toLowerCase().replace(/\([^)]*\)/g, ' ').replace(/\s+/g, ' ').trim();
  if (/^(numa|na|em toda a|em) (sua )?compras?\b/.test(t)) return { produtos: [], marcas: [] };
  const m = /^(?:em )?(?:todos os )?produtos d[aeo]s? marcas? (.+)$/.exec(t);
  if (m) return { produtos: [], marcas: m[1].split(/,| e /).map((x) => x.trim()).filter(Boolean) };
  const limpo = t.replace(/^(em|numa unidade de|na compra de)\s+/, '').replace(/\bna sec[cç][aã]o d.*$/, '')
    .replace(/\bselec(ionad[oa]s?|\.)?(?=\s|$)/g, ' ').replace(/\bemb\.?(?=\s|$)/g, ' ')
    .replace(/\b\d+([.,]\d+)?\s*(g|kg|ml|cl|l|un)\b/g, ' ').replace(/\b(continente|lidl)\b/g, ' ');
  const partes = limpo.split(/ ou | \/ /).map((x) => x.replace(/\s+/g, ' ').trim()).filter(Boolean);
  // "ambientador caramelo ou bosque de inverno": a 2.ª parte só é um produto se for da mesma secção da 1.ª
  const g = partes.length ? grupoDeNome(partes[0]) : null;
  return { produtos: partes.filter((p, i) => !i || (g !== GRUPO_OUTROS && grupoDeNome(p) === g)), marcas: [] };
}

// Puro: o cupom serve para este item da lista?
export function cupomServe(item, texto) {
  const { produtos, marcas } = lerCupom(texto);
  const ni = norm(item.nome);
  if (marcas.length) return marcas.some((x) => ` ${ni} `.includes(` ${norm(x)} `) || (item.marca && norm(item.marca) === norm(x)));
  return produtos.some((p) => {
    // "carne fresca de peru" vale para qualquer corte dessa carne, não para o preparado
    const f = familiaPorNome(p);
    if (/^carne\b/.test(p) && ESPECIES.has(f)) return familiaPorNome(item.nome) === f && !NAO_FRESCA.test(ni);
    // nos dois sentidos: cupom mais específico ("uva branca" para "uvas") ou mais geral ("azeite" para "azeite virgem extra")
    return promoServe({ nome: item.nome, grupo: item.grupo }, { nome: p }) || promoServe({ nome: p, grupo: item.grupo }, { nome: item.nome });
  });
}

const maisDias = (d, n) => new Date(Date.parse(d) + n * 864e5).toISOString().slice(0, 10);
const frase = (s) => { const x = s.toLowerCase(); return x.charAt(0).toUpperCase() + x.slice(1); };

// Puro: os cupons do item, o maior desconto primeiro. `loja`: só os desse mercado.
export function cuponsDoItem(item, cupons, hoje, loja = null) {
  return cupons.filter((c) => (!loja || c.loja === loja) && c.valido_ate >= hoje
      && (!c.valido_de || c.valido_de <= maisDias(hoje, DIAS_ANTES)) && cupomServe(item, c.texto))
    .sort((a, b) => b.desconto - a.desconto || a.valido_ate.localeCompare(b.valido_ate))
    .map((c) => ({ loja: c.loja, cartao: c.cartao || null, desconto: Number(c.desconto), texto: frase(c.texto.replace(/^em\s+/i, '')),
      de: c.valido_de, ate: c.valido_ate, comeca_depois: !!c.valido_de && c.valido_de > hoje, por_ativar: !!c.por_ativar }));
}

let _cache = null; // { em, dia, cupons, versao }
async function cuponsAtuais(pool) {
  const dia = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Lisbon' }).format(new Date());
  if (_cache && _cache.dia === dia && Date.now() - _cache.em < 5 * 60000) return _cache;
  const [cupons] = await pool.query(
    'SELECT id, loja, cartao, desconto, texto, valido_de, valido_ate, por_ativar FROM cupom WHERE atual = 1 AND valido_ate >= ? ORDER BY id', [dia]);
  _cache = { em: Date.now(), dia, cupons, versao: `${dia}:${cupons.map((c) => `${c.id}${c.por_ativar ? 'a' : ''}`).join(',')}` };
  return _cache;
}
// Entra no ETag da lista: cupom novo, usado ou ativado → o telemóvel volta a pedir a lista.
export async function versaoCupons(pool) {
  try { return (await cuponsAtuais(pool)).versao; } catch { return ''; }
}
export async function aplicarCupons(pool, itens, loja = null) {
  try {
    const { cupons, dia } = await cuponsAtuais(pool);
    for (const it of itens) it.cupons = cuponsDoItem(it, cupons, dia, loja);
  } catch (e) { console.error('[lista] cupons:', e.message); } // aviso é extra: a lista nunca falha por ele
}
