// FORMA GERAL de um nome de produto para SUGERIR numa lista (dono, 2026-10-16): numa lista
// escreve-se "café descafeinado" ou "ovos frescos", não "Café Descafeinado Nestlé 250g" nem
// "24 OVOS Frescos". Fonte ÚNICA para o autocomplete (nomes que a casa já escreveu — muitos
// entraram por código de barras com o nome completo do produto), os chips "talvez precise de"
// e os genéricos do índice de pesquisa (construir_produto_busca).
import { tipoCafe } from './normaliza/detalheCompra.js';
import { marcaDeterministica } from './normaliza/marca.js';
import { marcaEhTipo, nomeSemMarca } from './normaliza/categoria.js';

// Parte PURA (testável): tira quantidades/tamanhos e normaliza MAIÚSCULAS de talão/etiqueta.
const RE_TAMANHO = /\b\d+([.,]\d+)?\s*(x\s*\d+([.,]\d+)?\s*)?(kg|g|gr|grs|mg|ml|cl|dl|l|lt|lts|un|uni|unid|unidades|saquetas?|cápsulas?|capsulas?|doses?)\b\.?/gi;
const RE_MULTI = /\b\d+\s*x\s*\d*\b/gi;       // "6x", "4 x 125" (o resto do tamanho já saiu)
const RE_CONTAGEM_INICIO = /^\s*\d+\s+/;        // "24 OVOS Frescos" → "OVOS Frescos"
export function limparFormaGeral(nome) {
  let s = String(nome || '');
  s = s.replace(RE_TAMANHO, ' ').replace(RE_MULTI, ' ').replace(RE_CONTAGEM_INICIO, '');
  s = s.replace(/\s*[-–·,&/]\s*$/, '').replace(/\s{2,}/g, ' ').trim();
  // palavra TODA em maiúsculas (talão/etiqueta) → "Ovos"; siglas até 3 letras ficam (UHT, IGP, BIO)
  s = s.split(' ').map((w) => (w.length > 3 && w === w.toUpperCase() && /[A-ZÀ-Ý]/.test(w)
    ? w.charAt(0) + w.slice(1).toLowerCase() : w)).join(' ');
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : s;
}

// FRUTA E LEGUMES FRESCOS: na lista diz-se "ameixa" e "tomate"; a variedade (roxa, cacho, rocha…)
// escolhe-se na loja (dono, 2026-12-16). Só se corta quando TODAS as outras palavras são variedade
// conhecida: "Batata Doce", "Tomate Cherry" ou "Cenoura Ralada" são outro produto e ficam.
// Cebola, couve e pimento ficam de fora: ali a cor muda o que se leva.
// Tabelas de juízo humano. Revisão: dono, 2026-12-16.
const FRESCO_SIMPLES = new Set(`ameixa tomate batata curgete pera maca uva pessego nectarina alperce melao meloa melancia manga
  abacate laranja tangerina clementina lima limao cereja figo diospiro kiwi papaia mamao banana morango abobora cogumelo espargo
  pitaya toranja beringela pepino`.split(/\s+/));
const VARIEDADE = new Set(`vermelha vermelho roxa roxo amarela amarelo verde verdes branca branco brancos preta preto rosa
  cacho chuca chucha rama alongado redondo coracao cocktail mini mole maduro madura extra nacional kids mesa algarve citrinos igp
  gala fuji golden starking reineta rocha conference general leclerc hass galia cantaloupe paraguaio honey red globe grainha
  marrom marron butternut machada manteiga hokkaido sem com de do da em bio biologico biologica fresco fresca`.split(/\s+/));
const VARIEDADE_DE = { melao: ['doce'], meloa: ['doce'], tomate: ['pera'] };
const semAcento = (t) => t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
export function frescoGeral(nome) {
  const toks = String(nome || '').replace(/[()]/g, ' ').trim().split(/\s+/);
  if (toks.length < 2) return nome;
  const t = toks.map(semAcento);
  const cabeca = FRESCO_SIMPLES.has(t[0]) ? t[0] : t[0].replace(/s$/, '');
  if (!FRESCO_SIMPLES.has(cabeca)) return nome;
  return t.slice(1).every((w) => VARIEDADE.has(w) || VARIEDADE_DE[cabeca]?.includes(w)) ? toks[0] : nome;
}

// Forma geral completa: tira a MARCA quando o detetor a reconhece com posição plausível e não é
// um TIPO (ver marcaPlausivelNoNome), depois limpa tamanhos/maiúsculas. Nunca devolve vazio.
export async function formaGeral(pool, nome) {
  const md = (await marcaDeterministica(pool, nome).catch(() => null))?.marca || null;
  const semMarca = md && !marcaEhTipo(md) ? nomeSemMarca(nome, md) : nome;
  return frescoGeral(limparFormaGeral(semMarca) || limparFormaGeral(nome) || String(nome || ''));
}

// NA LISTA o detalhe da compra não se escreve (dono, 2026-12-20): ovos, papel higiênico, chocolate e café
// são um pedido só; a classe, as folhas, a % de cacau e o tipo de café ficam na compra, porque mudam o preço
// (normaliza/detalheCompra.js). Corta só quando TODAS as outras palavras são detalhe conhecido: "Chocolate
// Culinário" é outro pedido e fica. Café, café em cápsulas, café descafeinado e café solúvel são pedidos diferentes (tipoCafe).
// Tabela de juízo humano. Revisão: dono, 2026-12-20.
const NUM = /^\d+%?$/;
const palavras = (s) => new Set(s.split(/\s+/));
const DETALHE = [
  [/^ovos?$/, 1, palavras('classe m l xl m/l l/m solo do de frescos fresco'), () => 'Ovos'],
  [/^papel higienico$/, 2, palavras('folhas folha decorado acolchoado compacto'), (t) => t.slice(0, 2).join(' ')],
  [/^guardanapos?$/, 1, palavras('folhas folha de papel brancos branco'), () => 'Guardanapos'],
  [/^(tablete de )?chocolates?$/, 0, palavras('preto negro extra arriba equador cacau com de e sal marinho flor caramelo avelas mousse ao leite tablete'), () => 'Chocolate'],
  // requeijão de ovelha, cabra ou mistura, skyr natural: pede-se só "requeijão" e "skyr" (dono, 2026-12-20)
  [/^requeij(ao|oes)$/, 1, palavras('de do da e com ovelha cabra vaca mistura serrano serra estrela dop tradicional fresco'), () => 'Requeijão'],
  [/^skyr$/, 1, palavras('natural'), () => 'Skyr'],
  [/^cafe$/, 1, palavras('moido intenso fortissimo fortissim platinum forte normal gold brasil colombia do torrado braseado ristretto soluvel instantaneo descafeinado em capsulas capsula'),
    (t) => { const c = tipoCafe(t.join(' ')); return `Café${c.includes('soluvel') ? ' Solúvel' : ''}${c.includes('descafeinado') ? ' Descafeinado' : ''}${c.includes('capsulas') ? ' em Cápsulas' : ''}`; }],
];
export function semDetalheNaLista(nome) {
  const toks = String(nome || '').trim().split(/\s+/); const t = toks.map(semAcento);
  for (const [cabeca, n, detalhe, geral] of DETALHE) {
    const k = n || (t[0] === 'tablete' ? 3 : 1);
    if (cabeca.test(t.slice(0, k).join(' ')) && t.slice(k).every((w) => NUM.test(w) || detalhe.has(w))) return geral(toks);
  }
  return nome;
}
// Nestes o nome geral é só um jeito curto de escrever o que a casa compra sempre (requeijão = o de ovelha; skyr = o
// natural): o preço é o desse produto, não o da variante mais barata (dono, 2026-12-20).
export const pedeHabitual = (nome) => /^(requeij(ao|oes)|skyr)$/.test(semAcento(String(nome || '').trim()));
export const formaLista = async (pool, nome) => semDetalheNaLista(await formaGeral(pool, nome));
