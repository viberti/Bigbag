// Preço e tamanho da página de produto do Pingo Doce. O JSON-LD do site não traz `offers`; o preço
// está no HTML (<span class="sales">) e o tamanho em "product-unit-measure" ("0.5 Kg | 11,98 €/Kg").
// Puro e testado (test/precoPingoDoce.test.mjs).
const num = (s) => { const n = Number(String(s ?? '').trim().replace(',', '.')); return Number.isFinite(n) && n > 0 ? n : null; };
const BASE = { kg: ['kg', 1], g: ['kg', 0.001], gr: ['kg', 0.001], l: ['L', 1], lt: ['L', 1], cl: ['L', 0.01], ml: ['L', 0.001], un: ['un', 1], dos: ['un', 1] };
const arred = (n, c) => Number(n.toFixed(c));

// "1.24 Kg" · "2 X1.75 L | 1,28 €/L" · "40 Dos | 0,2 €/Dos" → { unidade_base, formato_valor, declarado }
export function lerMedidaPD(txt) {
  const m = String(txt || '').match(/^\s*(?:(\d+)\s*x\s*)?(\d+(?:[.,]\d+)?)\s*([a-z]+)\b\s*(?:\|\s*(\d+(?:[.,]\d+)?)\s*(?:€|&euro;)\s*\/)?/i);
  const u = m && BASE[m[3].toLowerCase()];
  const v = m && num(m[2]);
  if (!u || !v) return null;
  return { unidade_base: u[0], formato_valor: arred((Number(m[1]) || 1) * v * u[1], 4), declarado: num(m[4]) };
}

// → { preco, unidade_base, formato_valor, formato, preco_por_base } ou null se a página não tem a zona de preço.
// Indisponível ("0,00 €", "null/Kg") → preco null: nunca zero.
export function lerPrecoPD(html) {
  const h = String(html || '');
  const med = h.match(/class="product-unit-measure"[^>]*>\s*([^<]*)/i);
  const zona = med ? h.slice(med.index) : h;
  const v = zona.match(/<span class="sales">\s*<span class="value" content="([^"]*)"[^>]*>\s*<\/span>\s*([^<]*)/i);
  if (!med && !v) return null;
  const fmt = lerMedidaPD(med?.[1]);
  const valor = num(v?.[1]);
  const aPeso = /\/\s*kg/i.test(v?.[2] || ''); // "4,99 €/Kg": o preço É por quilo; o tamanho é o peso médio
  let preco = valor; let ppb = null;
  if (valor && aPeso) {
    ppb = valor;
    preco = fmt?.unidade_base === 'kg' ? arred(valor * fmt.formato_valor, 2) : valor;
  } else if (valor && fmt) {
    ppb = arred(valor / fmt.formato_valor, 4);
    // o site declara o €/kg (ex.: peso escorrido): se diverge mesmo, vale o dele. Em "un" vem muito arredondado.
    if (fmt.unidade_base !== 'un' && fmt.declarado && Math.abs(fmt.declarado - ppb) / ppb > 0.05) ppb = fmt.declarado;
  }
  const f = fmt || (aPeso && valor ? { unidade_base: 'kg', formato_valor: 1 } : null);
  return {
    preco, preco_por_base: ppb, unidade_base: f?.unidade_base || null, formato_valor: f?.formato_valor ?? null,
    ao_quilo: !!(aPeso && valor),
    formato: f ? `${f.formato_valor}${f.unidade_base}` : null,
  };
}
