// "O que falta?" (2026-12-23): montar a lista tocando. O que a casa compra com frequência, por seção do mercado
// (dono, 2026-12-23) e em cada seção o mais comprado à frente, com estrela. O que se toca SOBE para a lista, que está em cima
// na mesma tela; o lugar fica vazio até sair da tela, para nenhum quadro fugir do dedo. O que já estava na lista ao abrir (`jaEstavam`) nem aparece.
// Puro, testado em backend/test/montarLista.test.mjs.
import { NOME_GERAL, grupoGeral, pedidoGeral, secaoGeral } from '../../../backend/src/normaliza/gruposLista.js';
import { grupoNaLista, normAlfa } from '../../../backend/src/normaliza/categoria.js';
import { nomeNaLista } from '../../../backend/src/normaliza/nomeLista.js';
import { comMemoria, nomeBr } from '../../../backend/src/normaliza/nomesBr.js';
import { agruparSec } from '../listaFormato.js';
export const MAX_HABITUAIS = 120; // quem decide é a frequência (ritmoCompra.js); isto é só um teto de segurança

// A seção do quadro sai SÓ do nome: não muda quando o servidor responde, senão o quadro mudava de sítio depois do toque.
// Nomes curtos que o vocabulário geral não conhece. Revisão: dono, 2026-12-23.
const SECAO_DO_NOME = [['lacticinios', /\b(parmesao|parmigiano|grana padano|creme fraiche|achocolatado|kefir)\b/], ['higiene', /\b(fio dental|dentario|interdental)\b/], ['padaria', /\btacos?\b/]];
export const secaoDoQuadro = comMemoria((nome) => {
  const g = grupoGeral(nome); if (g) return secaoGeral(g);
  const s = grupoNaLista(nome); if (s !== 'outros') return s;
  const n = normAlfa(nome); return SECAO_DO_NOME.find(([, re]) => re.test(n))?.[0] || s;
});

// PARENTES (dono, 2026-12-24): dentro da seção, os produtos do mesmo tipo ficam seguidos (café, café em cápsulas, descafeinado; peito, lombinhos e
// coxas de frango). A família mais comprada vem primeiro, e nela o mais comprado. Lê-se no nome curto em PT-BR; a primeira linha que casar decide,
// e quem não está na tabela junta-se pela 1.ª palavra (batata, batata doce). Tabela de juízo humano. Revisão: dono, 2026-12-24.
const PARENTES = [
  ['merenda', /\bmerenda\b/], ['fruta', /^(frutas?(?! seca)|bananas?)\b/], ['folhas', /^(saladas?|rucula|alfaces?|espinafres?|agri(ao|oes))\b/], ['couves', /^(brocolis|couves?|repolhos?)\b/],
  ['tempero', /^massa de (alho|pimentao)\b/], ['pao', /^(pao|paes)\b/], ['frango', /\bfrango\b/], ['peru', /\b(peru|pato)\b/], ['carne', /^(carnes?|hamburguer(es)?|almondegas?)\b/], ['porco', /\bporco\b/], ['frios', /^(presunto|mortadela|salame|bacon|salsichas?|linguicas?)\b/],
  ['queijo', /^(mini )?(queijos?|mussarela|parmesao|cottage|burrata|requeijao|ricota|mascarpone)\b/], ['iogurte', /^(iogurtes?|skyr|kefir)\b/], ['lacteo', /^(leites?(?! de coco)|achocolatado)\b/],
  ['folhado', /^(mini )?(croissants?|pain au chocolat|folhados?|brioches?)\b/], ['massafina', /^(tortilhas?|wraps?|pinsas?|tacos?|pizzas?)\b/],
  ['cafe', /^(cafes?|chas?)\b/], ['tempero', /^(sal|pimentas?|cominhos?|(alho|cebola) (desidratad|granulad|em po)\w*|noz moscada|paprica|canela|curcuma|acafrao|oregan?os?|louro|tomilho|curry|tempero)\b/], ['farinha', /^farinha de amendoas?\b/], ['frutoseco', /\b(sec[oa]s?|desidratad[oa]s?|tamaras?|noz(es)?|castanhas?|caju|amendoas?|avelas?|pistaches?|passas?|amendoim)\b/],
  ['graos', /^(feijao|grao de bico|lentilhas?|ervilhas?)\b/], ['arroz', /^arroz\b/], ['massa', /^(massas?|spaghetti|espaguete|penne|fusilli|tagliatelle|lasanha|gnocchi|macarrao)\b/],
  ['conserva', /^(atum|sardinhas?|cavala|palmito|passata|azeitonas?|milho|polpa de tomate)\b/], ['aveia', /^(aveia|flocos de aveia|farelos?)\b/], ['ovo', /^(ovos?|claras?)\b/], ['cereais', /^(cereais|muesli|musli|granola)\b/], ['sementes', /^(chia|linhaca)\b/],
  ['oleo', /^(oleo|azeite|vinagre(?! de limpeza))\b/], ['molho', /^(ketchup|mostarda|maionese|molhos?)\b/], ['farinha', /^(farinha|acucar|fermento|maizena|amido)\b/],
  ['geleia', /^(geleia|marmelada|goiabada|mel|doce de)\b/], ['bolacha', /^(bolachas?|cookies?|biscoitos?)\b/], ['chocolate', /^(chocolates?|bombo(m|ns))\b/],
  ['papel', /^(papel (higienico|toalha)|guardanapos?|lencos?)\b/], ['roupa', /\broupa\b|^amaciante\b/], ['louca', /^(detergente|pastilhas?|abrilhantador|esponjas?)\b/],
  ['dentes', /\b(dentes?|dental|interdental)\b/], ['cabelo', /^(xampu|condicionador)\b/], ['banho', /^(sabonetes?|gel de banho|desodorante|cotonetes?|discos de algodao)\b/],
  ['cozinha', /^(sacos?|papel|filme)\b/], ['limpeza', /^(agua sanitaria|limpa|limpador|creme de limpeza|vinagre de limpeza|gel sanitario)\b/],
];
const curto = (n) => nomeBr(nomeNaLista(n)).toLowerCase();
export const parente = comMemoria((nome) => {
  const n = normAlfa(curto(grupoGeral(nome) ? NOME_GERAL[grupoGeral(nome)] : nome));
  return PARENTES.find(([, re]) => re.test(n))?.[0] || n.split(' ')[0].replace(/s$/, '');
});

// → { secoes: [{ s, itens }], produtos }. Uma coisa só (dono, 2026-12-24): já não há "deve estar acabando" à parte. Os MAIS_COMPRADOS levam
// a estrela (`estrela`); as sugestões só dizem quantos se levam de cada vez (6 leites).
// Sempre à mão, mesmo comprados só de vez em quando (dono, 2026-12-24).
// Casa, higiene e temperos duram meses: pela frequência nunca apareciam. São os que a casa já comprou, mais os temperos que o dono pediu.
export const SEMPRE = ['Leite da Merenda', 'Leite Achocolatado', 'Suco de Laranja',
  'Pimenta', 'Cominho', 'Alho Desidratado', 'Massa de Alho', 'Cebola Desidratada', 'Noz-moscada', 'Páprica', 'Canela', 'Cúrcuma', 'Orégano', 'Louro', 'Tomilho',
  'Azeite', 'Azeite em Spray', 'Vinagre', 'Ketchup', 'Mostarda', 'Molho de Soja', 'Farinha de Trigo', 'Farinha de Mandioca', 'Farinha de Amêndoa', 'Farinha de Linhaça', 'Maizena', 'Açúcar', 'Cereais Frosties', 'Cereais Integrais', 'Musli', 'Fermento', 'Chá', 'Chocolate em Pó', 'Clara de Ovo', 'Milho', 'Aveia em Flocos', 'Farelo de Aveia', 'Amêndoas', 'Cebola', 'Alho', 'Pimentão', 'Salmão', 'Salmão Defumado', 'Pescada',
  'Papel Higiênico', 'Papel Toalha', 'Guardanapos', 'Detergente', 'Pastilhas para Máquina de Louça', 'Abrilhantador', 'Sabão para Roupa', 'Amaciante', 'Água Sanitária', 'Limpa Vidros',
  'Limpador Multiuso', 'Limpa Inox', 'Limpa Piso de Madeira', 'Creme de Limpeza', 'Gel Sanitário', 'Vinagre de Limpeza', 'Esponja', 'Saco de Lixo', 'Papel Alumínio', 'Papel para Assar', 'Filme Plástico',
  'Sabonete', 'Gel de Banho', 'Xampu', 'Condicionador', 'Pasta de Dentes', 'Escova de Dentes', 'Fio Dental', 'Desodorante', 'Cotonetes',
  'Biscoito de Cachorro', 'Saquinho'];
// Nunca nos quadros, por mais que se comprem (dono, 2026-12-24); escrevendo, vão para a lista como tudo.
const FORA = /\bdragei?as?\b|^cervejas?\b|^pouch\b|^pernil\b|^perna de porco\b|^pinsas?\b|^(pao|paes) de deus\b|^pain au chocolat\b|^burratas?\b|^castanhas? do (brasil|para)\b|^palmitos?\b|^vinhos?\b|^agua (das |com gas )?pedras\b/;
export const MAIS_COMPRADOS = 15; // revisão: dono, 2026-12-24
export function gruposParaMontar({ sugestoes = [], habituais = [], itens = [], jaEstavam = new Set(), chave: chaveDe }) {
  if (!habituais.length) return { secoes: [], produtos: [] };
  // "Alcatra", "Bife" e "Carne" são o mesmo quadro, "Carne"; o mesmo para "Fruta" (gruposLista.js). Os dois aparecem sempre que há habituais.
  const chave = (n) => { const g = grupoGeral(n); return g ? `g:${g}` : chaveDe(n); };
  const naLista = new Map();
  for (const it of itens) { const k = chave(it.nome); if (!naLista.has(k)) naLista.set(k, []); naLista.get(k).push(it); }
  const quantos = new Map(sugestoes.map((s) => [chave(s.nome), s.quantidade]));
  const vezes = new Map(); // "Fruta" soma as suas frutas
  for (const h of habituais) { const k = chave(h.produto); vezes.set(k, (vezes.get(k) || 0) + (Number(h.vezes) || 0)); }
  const comEstrela = new Set([...vezes].filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]).slice(0, MAIS_COMPRADOS).map(([k]) => k));
  const vistos = new Set();
  const quadro = (nome) => {
    const k = chave(nome);
    if (!k || vistos.has(k) || FORA.test(normAlfa(curto(nome)))) return null;
    vistos.add(k);
    const seus = naLista.get(k) || [], geral = grupoGeral(nome), estrela = comEstrela.has(k);
    if (seus.some((x) => jaEstavam.has(x.id) && (x.estado !== 'carrinho' || !geral || pedidoGeral(x.nome)))) return null;
    // com a maçã no carrinho ainda se pode pedir fruta: só fica fechado se foi o próprio "Fruta" que se apanhou
    if (geral) return { chave: k, geral, estrela, grupo: secaoGeral(geral), nome: NOME_GERAL[geral], quantidade: 1, ativos: seus.filter((x) => x.estado !== 'carrinho'), noCarrinho: seus.length > 0 && seus.every((x) => x.estado === 'carrinho' && pedidoGeral(x.nome)) };
    return { chave: k, nome, estrela, grupo: secaoDoQuadro(nome), quantidade: quantos.get(k) || 1, ativos: seus.filter((x) => x.estado !== 'carrinho'), noCarrinho: seus.some((x) => x.estado === 'carrinho') };
  };
  const nomes = [...habituais, ...Object.values(NOME_GERAL).map((produto) => ({ produto }))]
    .sort((a, b) => !!grupoGeral(b.produto) - !!grupoGeral(a.produto)).map((h) => h.produto);
  const quadros = nomes.map(quadro).filter(Boolean).slice(0, MAX_HABITUAIS);
  // "Creme de Limpeza com Limão" já se mostra como "Creme de Limpeza": não se repete
  const jaHa = new Set([...habituais.map((h) => h.produto), ...itens.filter((x) => jaEstavam.has(x.id)).map((x) => x.nome)].map(curto));
  quadros.push(...SEMPRE.filter((n) => vistos.has(chave(n)) || !jaHa.has(curto(n))).map(quadro).filter(Boolean));
  // a ordem das famílias sai de todos os nomes, também dos que já estão na lista: tocar ou tirar um não muda os outros de sítio
  const ordem = new Map(); for (const n of [...nomes, ...SEMPRE]) { const p = parente(n); if (!ordem.has(p)) ordem.set(p, ordem.size); }
  const lugar = new Map(quadros.map((q) => [q, ordem.get(parente(q.nome))]));
  const secoes = agruparSec(quadros.sort((a, b) => lugar.get(a) - lugar.get(b)));
  return { secoes, produtos: secoes.flatMap((s) => s.itens) };
}
