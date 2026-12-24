// Apresentação da LISTA DE COMPRAS — partilhada pela v2 (AppV2) e pela app "Lista" (/lista).
// Funções PURAS (sem React): secções, preço por item, quantidades. Extraídas do AppV2 em
// 2026-10-16 sem mudar comportamento (fonte única; mudar aqui muda nas duas apps).

import { t } from './i18n.js';
import { nomeTalao } from './produtoDisplay.js';

// Moeda corrente (camada locale): cada app define-a no load da sessão (/api/me → moeda).
let MOEDA = 'EUR';
export const setMoeda = (m) => { if (m) MOEDA = m; };
export const fmtPreco = (v, moeda = MOEDA) => {
  if (v == null || Number.isNaN(Number(v))) return '—';
  const s = Number(v).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return moeda === 'BRL' ? `R$ ${s}` : `${s} €`;
};
const eur = (v) => fmtPreco(v);

// grupo (lente de loja) → rótulo de secção cartoon
export const SEC_LABEL = { frutas: 'Frutas e vegetais', carne: 'Açougue e frios', peixe: 'Peixe e marisco',
  lacticinios: 'Laticínios e ovos', padaria: 'Padaria', congelados: 'Congelados', bebidas: 'Bebidas', merenda: 'Merenda',
  doces: 'Doces e snacks', mercearia: 'Mercearia', especiarias: 'Temperos e especiarias', higiene: 'Higiene', limpeza: 'Limpeza e casa', pet: 'Pet', outros: 'Outros' };
export const secDe = (it) => SEC_LABEL[it.grupo] || 'Outros';
export const SEC_ORDER = ['Frutas e vegetais', 'Açougue e frios', 'Peixe e marisco', 'Padaria', 'Laticínios e ovos', 'Merenda', 'Congelados', 'Mercearia', 'Temperos e especiarias', 'Bebidas', 'Doces e snacks', 'Higiene', 'Limpeza e casa', 'Pet', 'Outros'];
export const ordSec = (s) => { const i = SEC_ORDER.indexOf(s); return i < 0 ? 99 : i; };

// agrupa itens por secção, ordenando por SEC_ORDER (cada cabeçalho aparece 1×)
export function agruparSec(itens) {
  const ord = [...itens].sort((a, b) => ordSec(secDe(a)) - ordSec(secDe(b)));
  const grupos = []; let last = null;
  ord.forEach((it) => { const s = secDe(it); if (!last || last.s !== s) { last = { s, itens: [] }; grupos.push(last); } last.itens.push(it); });
  return grupos;
}

// Os 3 botões da barra ADICIONAM à lista (não consultam): voz (ditado→lote),
// escrever (nome direto, qualquer produto — não exige ficha nutricional), e
// código (scan→adiciona). Antes voz/texto caíam na CONSULTA e falhavam p/ não-alimentos.
// Subtítulo de preço de um item da lista. CORRIGIDO (2026-06-15): a v2 lia
// it.preco_estimado/it.preco (campos que o backend NUNCA define) → mostrava sempre
// "sem preço". O backend dá preco_mercado/melhor_preco (FACTO, €/base) e preco_ref
// (referência de catálogo). Mesma cadeia da v1.
// Rótulo legível de um peso/volume: qtd_medida vem sempre na unidade-base (kg/L); o display
// escolhe g/kg (ou ml/L) pela grandeza: <1 kg → "200 g", senão "1,2 kg".
export function fmtMedida(qtd, unidade) {
  const n = Number(qtd) || 0;
  const v = (x) => String(x).replace('.', ',');
  if (unidade === 'kg') return n < 1 ? `${Math.round(n * 1000)} g` : `${v(Math.round(n * 1000) / 1000)} kg`;
  if (unidade === 'L') return n < 1 ? `${Math.round(n * 1000)} ml` : `${v(Math.round(n * 1000) / 1000)} L`;
  return `${v(n)} ${unidade || ''}`.trim();
}

// Formata um TAMANHO em texto para exibição, AGNÓSTICO à unidade de entrada (canónico "1000 g"/
// "250 ml", legado "0,25 kg"/"25 cl", ou já amigo "1 kg"): normaliza a peso(g)/volume(ml) e aplica
// ≥1000 g → kg, ≥1000 ml → L (dono). Idempotente.
export function fmtTamanho(s) {
  if (!s) return s;
  const m = String(s).match(/^(\d+(?:[.,]\d+)?)\s*(kg|mg|gr|g|lt|l|dl|cl|ml|cc|un)$/i);
  if (!m) return s;
  const val = parseFloat(m[1].replace(',', '.')); const u = m[2].toLowerCase();
  const n = (x) => (Number.isInteger(x) ? String(x) : String(Math.round(x * 1000) / 1000)).replace('.', ',');
  let g = null, ml = null;
  if (u === 'kg') g = val * 1000; else if (u === 'g' || u === 'gr') g = val; else if (u === 'mg') g = val / 1000;
  else if (u === 'l' || u === 'lt') ml = val * 1000; else if (u === 'dl') ml = val * 100; else if (u === 'cl') ml = val * 10; else if (u === 'ml' || u === 'cc') ml = val;
  else return val === 1 ? '' : `${Math.round(val)} un`; // "1 un" não diz nada como tamanho
  if (g != null) return g >= 1000 ? `${n(g / 1000)} kg` : `${n(g)} g`;
  return ml >= 1000 ? `${n(ml / 1000)} L` : `${n(ml)} ml`;
}

// Ovos contam-se por DÚZIA (convenção; produto popular — enriquecimento especial permitido). 1 pack = 1 dúzia.
// Exclui o que não é ovo-de-galinha à dúzia (chocolate/líquido/pó/codorniz/páscoa).
export function ehOvoDuzia(nome) {
  const n = String(nome || '').toLowerCase();
  return /\bovos?\b/.test(n) && !/l[íi]quido|chocolate|p[áa]scoa|kinder|surpresa|\bp[óo]\b|codorn/.test(n);
}

export const SEM_PRECO = 'sem preço';
// lista feita para um mercado: o valor veio de outro → aproximado ("~")
export function precoLista(it) {
  const p = precoDoItem(it);
  return it.preco_outro && p !== SEM_PRECO && !p.startsWith('~') ? `~${p}` : p;
}
function precoDoItem(it) {
  // OVOS → preço por DÚZIA = €/ovo × 12. Antes mostrava o preço do PACOTE rotulado "/dúzia" — mas o
  // pacote mais barato por ovo era de 24 ("OVOS CLASSE M 24UN" 4,99 €) e saía "4,99 €/dúzia" (é 2,50).
  // O €/ovo só vale se plausível (0,08–0,80 €): compras sem contagem no nome têm "€/un" = preço do
  // pacote. Sem €/ovo fiável → preço do pacote SEM o rótulo de dúzia (não se sabe quantos tem).
  if (ehOvoDuzia(it.nome)) {
    const porOvo = it.unidade_base === 'un' ? (it.preco_mercado ?? it.melhor_preco) : null;
    if (porOvo != null && porOvo >= 0.08 && porOvo <= 0.8) return `${eur(porOvo * 12)}/dúzia`;
    const pacote = it.preco_pago ?? null;
    return pacote != null ? eur(pacote) : it.preco_ref != null ? `~${eur(it.preco_ref)}` : SEM_PRECO;
  }
  // €/base (€/kg) SÓ para itens vendidos a PESO (it.unidade = modo peso). Tudo o resto — EAN, embalado, OU
  // um kg-genérico em PACOTE FIXO (rúcula "EMB.100GR") — mostra o PREÇO DO PACOTE pago (facto do talão),
  // nunca €/kg. O €/kg de um pacote de 100 g ("9,9/kg") era enganador; o utilizador compra o pacote.
  if (!it.unidade && it.preco_pago != null) return eur(it.preco_pago);
  const p = it.preco_mercado ?? it.melhor_preco;
  if (p != null) return `${eur(p)}${it.unidade_base ? `/${it.unidade_base}` : ''}`;
  if (it.preco_ref != null) return `~${eur(it.preco_ref)}`;
  return SEM_PRECO;
}

// Quantidade legível de um item: peso (g/kg), dúzias de ovos, ou unidades.
export function qtdTxt(it) {
  if (it.unidade) return fmtMedida(it.qtd_medida, it.unidade);
  const q = it.quantidade || 1;
  if (ehOvoDuzia(it.nome)) return `${q} dúzia${q > 1 ? 's' : ''}`;
  return `${q} un`;
}

// Promoção de loja ligada ao item: "Lidl Plus: 2,69 € até 20/12 · Batata Branca 3 kg".
// Datas 'YYYY-MM-DD' são dias de calendário: formatam-se como texto.
const diaMes = (d) => String(d).slice(0, 10).split('-').slice(1).reverse().join('/');
export function promoPartes(p) {
  const marca = p.marca && !p.nome.toLowerCase().includes(p.marca.toLowerCase()) ? p.marca : null;
  const por = p.por_kg ? '/kg' : '';
  return {
    loja: !p.condicao ? p.loja : p.condicao.startsWith(p.loja) ? p.condicao : t('lista.promoCond', { loja: p.loja, condicao: p.condicao }),
    produto: [nomeTalao(p.nome), marca, fmtTamanho(p.tamanho)].filter(Boolean).join(' '),
    preco: eur(p.preco) + por,
    antes: eur(p.antes) + por,
    quando: p.comeca_depois ? t('lista.promoDe', { de: diaMes(p.de), ate: diaMes(p.ate) }) : t('lista.promoAte', { ate: diaMes(p.ate) }),
    // comparação com o que a casa pagou da última vez, por kg/L/un (só quando as duas são fiáveis)
    comparar: p.pagamos ? [Math.abs(p.por_base - p.preco) < 0.01 ? null : porBase(p.por_base, p.unidade_base), t('promo.pagou', { preco: porBase(p.pagamos, p.unidade_base) })].filter(Boolean).join(' · ') : null,
  };
}
// poucos cêntimos por unidade (guardanapos, cápsulas): 3 casas, senão 0,020 e 0,013 pareciam iguais
const porBase = (v, u) => `${v < 0.1 ? `${Number(v).toLocaleString('pt-BR', { minimumFractionDigits: 3, maximumFractionDigits: 3 })} €` : eur(v)}/${u}`;
// Cupom de um cartão de cliente: diz de quem é, porque só vale com esse cartão.
export const cupomCurto = (c) => [t('lista.cupom', { n: c.desconto, loja: c.loja }), c.cartao && t('lista.cupomCartao', { nome: c.cartao })].filter(Boolean).join(' · ');
export const cupomQuando = (c) => [c.comeca_depois ? t('lista.promoDe', { de: diaMes(c.de), ate: diaMes(c.ate) }) : t('lista.promoAte', { ate: diaMes(c.ate) }), c.por_ativar && t('lista.cupomAtivar')].filter(Boolean).join(' · ');
export const cupomTxt = (c) => `${cupomCurto(c)} · ${cupomQuando(c)}`;
export const promoTxt = (it) => (it.promo ? t('lista.promo', promoPartes(it.promo)) : null);
