// PROMOÇÕES lidas das páginas do Pingo Doce e do Continente (puro; test/promocaoPagina.test.mjs).
// Só conta como promoção o que a loja mostra com preço anterior E data de fim:
//  - Pingo Doce: "Promoção até 27/12" + preço riscado;
//  - Continente: preço riscado + `priceValidUntil` próximo (sem promoção, o site põe um ano à frente).
//    Selo "pvpr" = preço recomendado pelo fabricante, não é o preço anterior da loja → fora.
export const MAX_DIAS = 45;
const num = (s) => { const n = Number(String(s ?? '').replace(/&euro;|[€\s]/g, '').replace(',', '.')); return Number.isFinite(n) && n > 0 ? n : null; };
const dias = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);
const promo = (preco, antes, ate, hoje) => (preco && antes > preco && ate && ate >= hoje && dias(hoje, ate) <= MAX_DIAS
  ? { fator: antes / preco, valido_ate: ate } : null);

// "27/12" → o ano em que essa data fica mais perto de hoje (em dezembro, "3/1" é do ano seguinte)
export function dataCurta(txt, hoje) {
  const m = String(txt || '').match(/(\d{1,2})\/(\d{1,2})/);
  if (!m) return null;
  const a = Number(hoje.slice(0, 4));
  return [a - 1, a, a + 1].map((x) => `${x}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`)
    .filter((d) => Number.isFinite(Date.parse(d))).sort((x, y) => Math.abs(dias(hoje, x)) - Math.abs(dias(hoje, y)))[0] || null;
}

// → { fator, valido_ate } ou null. `fator` = preço anterior / preço (serve para preços ao quilo e à unidade).
export function promoPingoDoce(html, hoje) {
  const h = String(html);
  const i = h.indexOf('product-promo-end');
  if (i < 0) return null;
  const z = h.slice(i, i + 3000);
  return promo(num(z.match(/class="sales">\s*<span class="value" content="([^"]*)"/)?.[1]),
    num(z.match(/class="strike-through[^"]*">\s*<span class="value" content="([^"]*)"/)?.[1]),
    dataCurta(z.match(/^[^>]*>([^<]*)/)?.[1], hoje), hoje);
}

// O preço riscado do bloco de preço: vem imediatamente antes do preço atual.
function riscado(h) {
  const i = h.indexOf('pwc-tile--price-primary');
  if (i < 0) return null;
  const antes = h.slice(0, i);
  const j = antes.lastIndexOf('pwc-tile--price-dashed');
  if (j < 0 || i - j > 900) return null;
  const selo = antes.lastIndexOf('badge-value-wrapper--pvpr');
  if (selo >= 0 && selo > antes.lastIndexOf('badge-value-wrapper--superprice')) return null;
  const m = antes.slice(j).match(/content="([^"]*)"[^>]*>\s*([^<]*)/);
  return m && { preco: num(m[1]), antes: num(m[2]) };
}

export function promoContinente(html, hoje) {
  const h = String(html), r = riscado(h);
  return r && promo(r.preco, r.antes, h.match(/"priceValidUntil":"(\d{4}-\d\d-\d\d)/)?.[1], hoje);
}

// Página de categoria do Continente → [{ url, preco }] dos produtos com preço riscado (a data só está na página do produto)
export function promosDaCategoria(html) {
  const out = new Map();
  for (const bloco of String(html).split('data-product-tile-impression=').slice(1)) {
    const url = bloco.match(/href="(https:\/\/www\.continente\.pt\/produto\/[^"?]*)/)?.[1];
    const r = url && riscado(bloco);
    if (r?.preco && r.antes > r.preco) out.set(url, { url, preco: r.preco });
  }
  return [...out.values()];
}
export const categoriasContinente = (html) => [...new Set([...String(html).matchAll(/href="(https:\/\/www\.continente\.pt\/supermercado\/[a-z0-9/-]+\/)"/g)].map((m) => m[1]))]
  .filter((u) => !/ver-todos|lojas-de-marcas/.test(u));
