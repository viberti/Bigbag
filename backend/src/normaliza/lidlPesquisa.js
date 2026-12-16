// Leitura dos produtos da pesquisa do site do Lidl PT (/q/api/search). Puro e testado
// (test/lidlPesquisa.test.mjs). A colheita vive em scripts/harvest_lidl.mjs.
import { diaLocal } from './aldiNord.js';

const num = (v) => { const n = Number(String(v ?? '').replace(',', '.')); return Number.isFinite(n) && n > 0 ? n : null; };
const FATOR = { kg: ['kg', 1], g: ['kg', 0.001], l: ['L', 1], cl: ['L', 0.01], ml: ['L', 0.001] };
const CONTADOS = /(\d+)\s*(?:unid(?:ades?)?\b|rolos?\b|c[áa]psulas?\b|saquetas?\b|pastilhas?\b|doses\b)/i;
const arred = (n, c) => Number(n.toFixed(c));
const FUSO = 'Europe/Lisbon';

// "Emb. 180 g" · "Pack 6x330 ml" · "12x85g" · "Emb. 40 unid." · "Vendido ao kg" (sem tamanho, a peso).
// "Cada emb.", "Pack", "Unid.", "Vaso: 12 cm", "6 Peças" não dizem o tamanho → null, nunca "1 un".
export function lerEmbalagemLidl(txt) {
  const s = String(txt || '').toLowerCase().replace(/,/g, '.');
  if (/\bao\s+kg\b/.test(s)) return { aPeso: true, formato_valor: null, unidade_base: 'kg' };
  const m = s.match(/(?:(\d+)\s*x\s*)?(\d+(?:\.\d+)?)\s*(kg|g|cl|ml|l)(?![a-zà-ú])/);
  if (m) {
    const [u, f] = FATOR[m[3]];
    const v = arred((Number(m[1]) || 1) * Number(m[2]) * f, 4);
    // "100 ml (cada); 2 Unid.": não é certo a quantas unidades o preço se refere
    if (v > 0 && !(/cada\)/.test(s) && CONTADOS.test(s))) return { aPeso: false, formato_valor: v, unidade_base: u };
    return null;
  }
  const c = s.match(CONTADOS);
  return c && Number(c[1]) > 1 ? { aPeso: false, formato_valor: Number(c[1]), unidade_base: 'un' } : null;
}

// "1 kg = 6,65" · "100 ml = 6,65" · "1 unid. = 0,40" · "1 L = 5,32; 1 L c/ LP = 5,05" → [{valor, unidade_base}]
export function lerPrecoBaseLidl(txt) {
  return [...String(txt || '').matchAll(/(\d+(?:[.,]\d+)?)\s*(kg|g|cl|ml|l|unid)\b[^=;]*=\s*(\d+(?:[.,]\d+)?)/gi)].map((m) => {
    const [u, f] = FATOR[m[2].toLowerCase()] || ['un', 1];
    const q = num(m[1]) * f;
    return q && num(m[3]) ? { valor: arred(num(m[3]) / q, 4), unidade_base: u } : null;
  }).filter(Boolean);
}

// €/kg, €/L ou €/un de um preço. Manda o valor que o site publica quando contradiz o tamanho
// (peso escorrido, por exemplo); com dois valores, escolhe o que bate com este preço.
export function precoPorBaseLidl(preco, emb, txtBase) {
  if (!preco) return null;
  if (emb?.aPeso) return preco;
  const site = lerPrecoBaseLidl(txtBase);
  if (!emb) return site.length === 1 ? site[0].valor : null;
  const calc = arred(preco / emb.formato_valor, 4);
  const mesma = site.filter((x) => x.unidade_base === emb.unidade_base);
  if (!mesma.length || mesma.some((x) => Math.abs(x.valor - calc) <= Math.max(0.011, calc * 0.02))) return calc;
  return mesma.length === 1 ? mesma[0].valor : null;
}

const regiao = (d) => Object.values(d?.regionsPrices || {})[0] || {};

// Em rolos de papel, "120 unid." são folhas, não rolos.
function tamanho(d) {
  const { currentPrice, currentLidlPlusPrice } = regiao(d);
  const e = lerEmbalagemLidl((currentPrice || currentLidlPlusPrice?.price)?.packaging?.text);
  return e?.unidade_base === 'un' && e.formato_valor > 48 && /\brolos?\b|papel hig/i.test(d?.title || '') ? null : e;
}

// Preços com datas. O início é o da LOJA (storeStartDate): o `startDate` do preço é só quando foi
// publicado. Fim em 2029/2030/2050 = sem data de fim → preço normal. Preço "Com Lidl Plus" leva `condicao`.
export function precosLidl(d, hoje = diaLocal(Date.now() / 1000, FUSO)) {
  const emb = tamanho(d);
  const fimLoja = d?.storeEndDate ? diaLocal(d.storeEndDate, FUSO) : null;
  if (fimLoja && fimLoja < hoje) return [];
  const { currentPrice, currentLidlPlusPrice: lp } = regiao(d);
  const out = [];
  for (const [x, condicao] of [[currentPrice, null], [lp?.price, 'Lidl Plus']]) {
    const preco = num(x?.price);
    if (!preco) continue;
    const de = d.storeStartDate ? diaLocal(d.storeStartDate, FUSO) : diaLocal(Date.parse(x.startDate) / 1000, FUSO);
    if (!de) continue;
    const fim = x.endDate ? String(x.endDate).slice(0, 10) : fimLoja;
    const ate = fim && Number(fim.slice(0, 4)) - Number(hoje.slice(0, 4)) < 2 ? fim : null;
    if (ate && (ate < hoje || ate < de)) continue;
    const antes = num(x.oldPrice); // o "preço recomendado" não é preço praticado: não conta
    out.push({
      tipo: ate ? 'promocao' : 'normal', preco, preco_normal: antes && antes > preco ? antes : null,
      preco_por_base: precoPorBaseLidl(preco, emb, x.basePrice?.text),
      valido_de: de, valido_ate: ate, condicao,
    });
  }
  return out;
}
export function fichaLidl(d, cfg) {
  const nome = String(d?.title || '').replace(/\s+/g, ' ').trim();
  if (!d?.itemId || !nome) return null;
  const { currentPrice, currentLidlPlusPrice } = regiao(d);
  const x = currentPrice || currentLidlPlusPrice?.price;
  const emb = tamanho(d);
  // a marca do campo próprio às vezes está errada (couve "QUALITÉ SUISSE"): só vale se o site a escreve no título
  const marca = String(d.brand?.name || '').trim();
  const noTitulo = marca.length > 1 && String(d.fullTitle || '').toLowerCase().startsWith(marca.toLowerCase());
  const niveis = String(d.keyfacts?.wonCategoryPrimary || '').split('/').map((s) => s.trim()).filter(Boolean).slice(1);
  const comida = cfg.comida.includes(niveis[0]) && !cfg.comida_exceto.includes(niveis[1]);
  const cat = niveis[0] === cfg.comida[0] ? niveis.slice(1) : niveis;
  // referência fora de promoção: o preço riscado ou, sem ele, o publicado (nunca o condicional nem um "recomendado")
  const ref = num(x?.oldPrice) || (currentPrice && !currentPrice.discount?.fromRecommendedPrice ? num(currentPrice.price) : null);
  return {
    sku_fonte: String(d.itemId), nome, marca: noTitulo ? marca : null, niveis: cat,
    product_type: niveis.length ? (comida ? 'food' : 'non_food') : null,
    formato: emb?.formato_valor ? `${emb.formato_valor}${emb.unidade_base}` : null,
    formato_valor: emb?.formato_valor ?? null, unidade_base: emb?.unidade_base ?? null,
    preco: ref, preco_por_base: ref ? precoPorBaseLidl(ref, emb, ref === num(x?.price) ? x?.basePrice?.text : null) : null,
    url: d.canonicalUrl || null, imagem_url: d.image || null,
  };
}
