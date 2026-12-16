// Leitura das páginas de produto do Aldi Nord (aldi.pt, aldi.es: mesma plataforma). Puro e testado
// (test/aldiNord.test.mjs). A colheita vive em scripts/harvest_aldi.mjs.
const num = (v) => { const n = Number(v); return Number.isFinite(n) && n > 0 ? n : null; };
const BASE = { kg: 'kg', l: 'L', unidad: 'un', unidade: 'un', 'stck.': 'un' };
const FATOR = { kg: ['kg', 1], g: ['kg', 0.001], l: ['L', 1], cl: ['L', 0.01], ml: ['L', 0.001] };
const CONTADOS = /^(?:unid\S*|un\.?|c[áa]psulas?|saquetas?|bolsitas?|comprimidos?|pastilhas?|rolos?|rollos?)$/i;
const arred = (n, c) => Number(n.toFixed(c));

// O objeto do produto vem dentro do __NEXT_DATA__ (às vezes num JSON em texto, "apiData").
export function lerProdutoAldi(html) {
  const bloco = String(html || '').match(/id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/)?.[1];
  if (!bloco) return null;
  let achado = null;
  const ver = (o) => {
    if (achado || o == null) return;
    if (typeof o === 'string') { if (o.includes('"objectID"')) { try { ver(JSON.parse(o)); } catch { /* texto normal */ } } return; }
    if (typeof o !== 'object') return;
    if (o.objectID && 'salesUnit' in o) { achado = o; return; }
    for (const v of Object.values(o)) ver(v);
  };
  try { ver(JSON.parse(bloco)); } catch { return null; }
  return achado;
}

// Dia local da loja ('YYYY-MM-DD'): a meia-noite de Lisboa no verão é 23:00 UTC da véspera.
export function diaLocal(epoch, fuso = 'Europe/Lisbon') {
  if (!num(epoch)) return null;
  return new Intl.DateTimeFormat('sv-SE', { timeZone: fuso, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(epoch * 1000));
}

// "1 l unidade - 1 l" · "pack de 2 x 75 g" · "pack de 10 unidades". A peso ("kg - 1000 g",
// "precio kg (a granel)") e intervalos ("1,2-1,5 kg") não têm tamanho de embalagem → null.
export function lerTamanhoAldi(txt) {
  const s = String(txt || '').toLowerCase().replace(/,/g, '.').trim();
  if (/^(?:preç?c?io\s+)?kg\b/.test(s) || /granel/.test(s)) return null;
  if (/\d\s*[-/]\s*\d/.test(s)) return null;
  const m = s.match(/(?:(\d+)\s*x\s*)?(\d+(?:\.\d+)?)\s*(kg|g|cl|ml|l)(?![a-zà-ú])/);
  if (m) {
    const [u, f] = FATOR[m[3]];
    const v = arred((Number(m[1]) || 1) * Number(m[2]) * f, 4);
    return v > 0 ? { formato_valor: v, unidade_base: u } : null;
  }
  const c = s.match(/(\d+)\s+(\S+)/);
  return c && CONTADOS.test(c[2]) && Number(c[1]) > 0 ? { formato_valor: Number(c[1]), unidade_base: 'un' } : null;
}

// Departamento "NN-NN" do caminho da imagem: ".../products/06_fresh-meat-fish/06-62_fresh-meat/…"
// (PT e ES novo) ou ".../products/16/16_85/…" (ES antigo). null = sem imagem classificável.
export function departamentoAldi(p) {
  for (const a of p?.assets || []) {
    const m = String(a?.url || '').match(/\/products\/(\d\d)[^/]*\/(\d\d)[-_](\d\d)/);
    if (m && m[2] === m[1]) return `${m[2]}-${m[3]}`;
  }
  return null;
}

// 'food' | 'non_food' (comida / casa) ou null = não interessa. Sem departamento só fica o que
// se vende por quilo ou litro (as roupas e brinquedos nunca têm €/kg).
export function ramoAldi(p, cfg) {
  const d = departamentoAldi(p);
  if (!d) {
    const b = (p?.currentPrice?.basePrice || p?.promotionPrices?.[0]?.basePrice)?.[0]?.basePriceScale;
    return /^(kg|l)$/i.test(b || '') ? 'indefinido' : null;
  }
  const tem = (l) => l.includes(d) || l.includes(d.slice(0, 2));
  if (tem(cfg.excluidos)) return null;
  return tem(cfg.comida) ? 'food' : tem(cfg.casa) ? 'non_food' : null;
}

// Todos os preços publicados, com datas. Com data de fim = promoção; sem data de fim = preço normal.
export function precosAldi(p, fuso = 'Europe/Lisbon') {
  const out = new Map();
  for (const x of [p?.currentPrice, ...(p?.promotionPrices || [])]) {
    const preco = num(x?.priceValue);
    const de = x?.validFromLocalDate || diaLocal(x?.validFrom, fuso);
    if (!preco || !de) continue;
    const ate = num(x.validUntil) ? (x.validUntilLocalDate || diaLocal(x.validUntil, fuso)) : null;
    const b = x.basePrice?.[0];
    const normal = num(x.strikePrice?.strikePriceValue);
    const linha = {
      tipo: ate ? 'promocao' : 'normal', preco: arred(preco, 2), preco_normal: normal && normal > preco ? normal : null,
      preco_por_base: BASE[String(b?.basePriceScale || '').toLowerCase()] ? num(b.basePriceValue) : null,
      valido_de: de, valido_ate: ate,
    };
    out.set(`${linha.tipo}|${de}|${linha.preco}`, linha);
  }
  return [...out.values()];
}

export function fichaAldi(p, cfg) {
  const ramo = ramoAldi(p, cfg);
  const nome = String(p?.name || '').replace(/\s+/g, ' ').trim();
  if (!ramo || !nome) return null;
  const t = lerTamanhoAldi(p.salesUnit);
  const aPeso = !t && /\bkg\b/i.test(p.salesUnit || '');
  const foto = (p.assets || []).find((a) => a?.type === 'primary') || p.assets?.[0];
  return {
    sku_fonte: String(p.objectID), nome, marca: String(p.brandName || '').replace(/[®™]/g, '').replace(/\s+/g, ' ').trim() || null,
    formato: t ? `${t.formato_valor}${t.unidade_base}` : null, formato_valor: t?.formato_valor ?? null,
    unidade_base: t?.unidade_base || (aPeso ? 'kg' : null), imagem_url: foto?.url || null,
    product_type: ramo === 'indefinido' ? null : ramo,
  };
}
