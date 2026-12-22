// O NOME CURTO na lista. Puro: usado no servidor e nas apps.
import { tipoCafe } from './detalheCompra.js';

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

// NA LISTA o detalhe da compra não se escreve (dono, 2026-12-20): ovos, papel higiênico, chocolate e café
// são um pedido só; a classe, as folhas, a % de cacau e o tipo de café ficam na compra, porque mudam o preço
// (normaliza/detalheCompra.js). Corta só quando TODAS as outras palavras são detalhe conhecido: "Chocolate
// Culinário" é outro pedido e fica. Café, café em cápsulas, café descafeinado e café solúvel são pedidos diferentes (tipoCafe).
// Tabela de juízo humano. Revisão: dono, 2026-12-22.
const NUM = /^\d+%?$/;
const palavras = (s) => new Set(s.split(/\s+/));
const cabeca = (n) => (t) => t.slice(0, n).join(' ');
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
  // Pedidos em que a casa diz só o nome curto (dono, 2026-12-22: "hambúrguer da vazia deve ser só hambúrguer"). Fica o que muda
  // o que se põe no carrinho: hambúrguer DE FRANGO, manteiga SEM sal, carne DE PORCO, sal GROSSO, leite magro/meio gordo.
  [/^hamburguer(es)?$/, 1, palavras('de da do vazia bovino bovina vaca novilho carne angus classico contrafile'), cabeca(1)],
  [/^pao de forma$/, 3, palavras('integral escuro shape familiar com de e cereais sementes'), cabeca(3)],
  [/^iogurte grego$/, 2, palavras('natural'), cabeca(2)], [/^queijo minas$/, 2, palavras('frescal'), cabeca(2)],
  [/^peito de frango$/, 3, palavras('do campo fresco'), cabeca(3)], [/^carne (picada|moida)$/, 2, palavras('de bovina bovino vaca novilho'), cabeca(2)],
  [/^fiambre$/, 1, palavras('de da perna extra duroc forno'), cabeca(1)], [/^(espinafres?|rucula)$/, 1, palavras('em folha folhas baby selvagem'), cabeca(1)],
  [/^manteiga$/, 1, palavras('com sal acores'), cabeca(1)], [/^azeite$/, 1, palavras('virgem extra'), cabeca(1)], [/^oleo$/, 1, palavras('de girassol alimentar'), cabeca(1)],
  [/^mel$/, 1, palavras('de rosmaninho flores multiflora portugues'), cabeca(1)], [/^acucar$/, 1, palavras('branco'), cabeca(1)], [/^farinha$/, 1, palavras('de trigo'), cabeca(1)],
  [/^sal$/, 1, palavras('fino de mesa marinho iodado'), cabeca(1)], [/^agua$/, 1, palavras('mineral natural sem gas'), cabeca(1)],
  [/^detergente$/, 1, palavras('da de para loica louca concentrado manual'), cabeca(1)],
];
export function semDetalheNaLista(nome) {
  const toks = String(nome || '').trim().split(/\s+/); const t = toks.map(semAcento);
  for (const [quem, n, detalhe, geral] of DETALHE) {
    const k = n || (t[0] === 'tablete' ? 3 : 1);
    if (quem.test(t.slice(0, k).join(' ')) && t.slice(k).every((w) => NUM.test(w) || detalhe.has(w))) return geral(toks);
  }
  return nome;
}
// Nestes o nome geral é só um jeito curto de escrever o que a casa compra sempre (requeijão = o de ovelha; skyr = o
// natural): o preço é o desse produto, não o da variante mais barata (dono, 2026-12-20).
export const pedeHabitual = (nome) => /^(requeij(ao|oes)|skyr|hamburguer(es)?|pao de forma|peito de frango|fiambre|azeite|mel)$/.test(semAcento(String(nome || '').trim()));
// O nome como se MOSTRA na lista. O guardado fica inteiro (é com ele que se acha o preço); quem compara itens da lista usa este.
export const nomeLista = (nome) => semDetalheNaLista(frescoGeral(String(nome || '')));
