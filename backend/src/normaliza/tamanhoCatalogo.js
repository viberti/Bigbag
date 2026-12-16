// Tamanho e preço por kg/L/un de um produto de CATÁLOGO. Regra única: o tamanho só se guarda se estiver
// escrito (na página ou no nome) ou se sair do preço por kg que a própria loja publica. Nunca "1un" por
// omissão: fazia do preço da embalagem um "preço por unidade" e, no reconhecimento dos talões, parecia um
// tamanho diferente do comprado (2026-12-16: 83 mil linhas do Continente e do Auchan).
// Puro e testado (test/tamanhoCatalogo.test.mjs).
import { formatoEscrito, precoPorBase } from './formato.js';

const num = (s) => Number(String(s).replace(',', '.'));
const BASE = { kg: 'kg', l: 'L', lt: 'L', un: 'un' };
const texto = (s) => String(s || '').replace(/<[^>]+>/g, ' ').replace(/&euro;/gi, '€').replace(/&nbsp;/gi, ' ').replace(/\s+/g, ' ').trim();

// "59,80€/kg" · "6.95 €/Kg" · "0.11 €/un" → { unidade_base, valor }
export function lerPorBase(txt) {
  const m = texto(txt).match(/(\d+(?:[.,]\d+)?)\s*€\s*\/\s*(kg|lt|l|un)\b/i);
  const valor = m ? num(m[1]) : 0;
  return valor > 0 ? { unidade_base: BASE[m[2].toLowerCase()], valor } : null;
}

// Escritas que só os nomes de catálogo usam (num talão "30D" ou "350(200)G" podem ser outra coisa).
export function tamanhoNoNome(nome) {
  const s = String(nome || '');
  // conserva "350(200)G": vale o peso escorrido, é sobre ele que a loja declara o €/kg
  let m = s.match(/\d\s*(?:g|gr|ml)?\s*\(\s*(\d+(?:[.,]\d+)?)\s*(?:g|gr)?\s*\)\s*(g|gr|kg)?\b/i);
  if (m && /\d\s*(?:g|gr)\s*\(|\)\s*(?:g|gr|kg)\b/i.test(m[0])) {
    const f = formatoEscrito(`${m[1]}${/kg/i.test(m[2] || '') ? 'kg' : 'g'}`);
    if (f) return f;
  }
  const f = formatoEscrito(s);
  if (f) return f.formato_valor > 0 ? f : null;
  m = s.match(/(?<![\d.,])(\d{1,3})\s*(?:saq(?:uetas?)?|past(?:ilhas?)?|c[aá]ps?|c[aá]psulas?|cps|comp(?:rimidos?)?|doses?|(?<=\d\d)d|(?<=\d\d )d|fraldas?|rolos?|toalhitas?|unidades?)\b(?!\s*\d*\s*(?:g|ml|mg)\b)/i);
  if (m && num(m[1]) > 0) return { unidade_base: 'un', formato_valor: num(m[1]) };
  if (/\skg\s*$/i.test(s)) return { unidade_base: 'kg', formato_valor: 1 }; // "Pimento Verde Kg": o preço é por quilo
  if (/\sun\s*$/i.test(s)) return { unidade_base: 'un', formato_valor: 1 }; // "Alface Frisada Un"
  return null;
}

const vazio = { formato: null, unidade_base: null, formato_valor: null, preco_por_base: null };
const arred = (n, c) => Number(n.toFixed(c));

// `embalagem` = texto do tamanho na página ("emb. 50 gr"); `porBase` = preço por kg/L/un na página.
export function tamanhoCatalogo({ nome, preco, embalagem, porBase }) {
  const p = Number(preco) > 0 ? Number(preco) : null;
  const decl = lerPorBase(porBase);
  const doTexto = embalagem ? formatoEscrito(texto(embalagem)) : null;
  let f = doTexto?.formato_valor > 0 ? doTexto : tamanhoNoNome(nome);
  if (f?.unidade_base === 'un' && f.formato_valor === 1 && decl && decl.unidade_base !== 'un') f = null; // "1 un" + €/kg: o peso diz mais
  if (!f && decl && p) {
    // o €/kg vem arredondado ao cêntimo: só serve quando o erro no tamanho fica abaixo de 3%
    // (e, em contagens, de meia unidade)
    const n = p / decl.valor, erro = 0.005 / decl.valor + 0.005 / p;
    if (decl.unidade_base === 'un') { if (n * erro < 0.5 && n > 0.95) f = { unidade_base: 'un', formato_valor: Math.round(n) }; }
    else if (erro < 0.03) f = { unidade_base: decl.unidade_base, formato_valor: arred(n, 3) };
    if (!f || !(f.formato_valor > 0)) return { ...vazio, unidade_base: decl.unidade_base, preco_por_base: decl.valor };
  }
  if (!f) return { ...vazio };
  let ppb = p ? precoPorBase({ preco_liquido: p, quantidade: 1 }, f) : null;
  // a loja declara o €/kg (peso escorrido, conjunto): se diverge mesmo, vale o dela
  if (ppb && decl && decl.unidade_base === f.unidade_base && f.unidade_base !== 'un' && Math.abs(decl.valor - ppb) / ppb > 0.05) ppb = decl.valor;
  return { formato: `${f.formato_valor}${f.unidade_base}`, unidade_base: f.unidade_base, formato_valor: f.formato_valor, preco_por_base: ppb };
}

// Onde cada loja escreve isto na página
export const zonaContinente = (html) => {
  const h = String(html);
  const principal = texto(h.match(/class="pwc-tile--price-primary[^"]*"[^>]*>([\s\S]{0,200}?)(?:<\/div>|$)/i)?.[1]);
  if (/€\s*\/\s*kg/i.test(principal)) return { embalagem: '1 kg', porBase: null }; // "1,19€/kg": vendido ao quilo
  let embalagem = texto(h.match(/class="ct-pdp--unit[^"]*"[^>]*>([^<]*)/i)?.[1]) || null;
  // "Quant. Mínima = 6 un" é o mínimo de compra, não a embalagem: o preço é de cada uma
  if (/^quant/i.test(embalagem || '')) embalagem = /\bun\b/i.test(embalagem) ? '1 un' : null;
  // "2 rolos = 4 rolos" (compactos): conta o equivalente, como nos talões
  embalagem = embalagem?.replace(/^.*\brolos?\s*=\s*(\d+)\s*rolos?.*$/i, '$1 un') ?? null;
  return { embalagem, porBase: h.match(/class="pwc-tile--price-secondary[^"]*"[^>]*>([\s\S]{0,120}?)<\/div>/i)?.[1] || null };
};
export const zonaAuchan = (html) => {
  const h = String(html);
  // "Quant. Mínima = 300g (1 un)": vendido ao quilo; o preço da página já é o do quilo e o €/un é da peça média
  const aPeso = /data-unit-measure="KG"/.test(h) && /auc-measures--avg-weight/.test(h);
  return { embalagem: aPeso ? '1 kg' : null, porBase: aPeso ? null : h.match(/class="auc-measures--price-per-unit"[^>]*>([^<]*)/i)?.[1] || null };
};
