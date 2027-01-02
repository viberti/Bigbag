// NOMES EM PT-BR (dono, 2026-12-20: "lembra de usar pt br, por exemplo curgete e abobrinha"). Os talões e os
// catálogos são de Portugal; a casa fala PT-BR. O nome GUARDADO não muda (é com ele que se comparam produtos):
//   nomeBr(nome)      → como se MOSTRA ("Curgete Verde" → "Abobrinha Verde")
//   paraTalao(nome)   → o contrário, para PROCURAR o que a casa escreveu ("Creme de leite" → "natas")
// Quem COMPARA nomes passa os DOIS lados por paraTalao (lista, catálogo, risco pelo talão, chave da lista).
// Puro e sem dependências (usado no servidor e nas apps).
//
// Troca-se por FRASE, a mais longa primeiro e uma vez só: "carne picada" é carne moída, mas tomilho picado é
// tomilho picado; "pimento" vira pimentão e "pimentão doce" vira páprica, sem uma coisa cair na outra.
// Ficam de FORA as palavras que enganam: "presunto" (PT: cru; BR: cozido), "requeijão", "lima",
// "esfregão" (PT: esponja; BR: o que lava o chão), "frutos secos" (PT: castanhas; BR: passas).
// Tabela de juízo humano. Revisão: 2026-12-20, dono.
//   [PT (singular ou plural, sem acentos), BR, condição sobre o nome todo]
const leite = /^(?:bebida de )?leite\b(?! (?:de|condensado|evaporado)\b)|^iogurte/;
const REGRAS = [
  // frescos
  ['curgete|courgette|courgete', 'abobrinha'], ['curgetes|courgettes|courgetes', 'abobrinhas'],
  ['brocolo|brocolos|couve brocolo|couve brocolos', 'brócolis'],
  ['ananas', 'abacaxi'], ['beringela', 'berinjela'], ['beringelas', 'berinjelas'],
  ['alperce', 'damasco'], ['alperces', 'damascos'], ['diospiro', 'caqui'], ['diospiros', 'caquis'],
  ['espargo', 'aspargo'], ['espargos', 'aspargos'], ['pimento', 'pimentão'], ['pimentos', 'pimentões'],
  ['pimentao doce', 'páprica doce'], ['pimentao fumado', 'páprica defumada'],
  ['couve roxa', 'repolho roxo'], ['couve roxa ripada', 'repolho roxo ripado'], ['couve coracao', 'repolho coração'],
  ['cenoura ripada', 'cenoura ralada'], ['beterraba ripada', 'beterraba ralada'],
  ['feijao verde', 'vagem'], ['feijao frade', 'feijão-fradinho'], ['cebolinho', 'cebolinha'], ['coentros', 'coentro'], ['oregaos', 'orégano'], ['cominhos', 'cominho'],
  ['alho frances', 'alho-poró'],
  ['frutos vermelhos', 'frutas vermelhas'], ['frutos vermelhos congelados', 'frutas vermelhas congeladas'],
  // açougue e frios
  ['carne picada', 'carne moída'], ['picada', 'moída', /^(?:preparado de )?carne\b/], ['carnes picadas', 'carnes moídas'],
  ['borrego', 'cordeiro'], ['fiambre', 'presunto cozido'], ['bife da vazia|vazia de bovino|vazia de novilho', 'contrafilé'],
  ['fumado', 'defumado'], ['fumada', 'defumada'], ['fumados', 'defumados'], ['fumadas', 'defumadas'], ['talho', 'açougue'],
  ['panado', 'empanado'], ['panada', 'empanada'], ['panados', 'empanados'], ['panadas', 'empanadas'],
  // laticínios
  ['meio gordo', 'semidesnatado', leite], ['magro', 'desnatado', leite], ['gordo', 'integral', leite], ['inteiro', 'integral', leite],
  ['^natas|^nata', 'creme de leite'], ['^natas acidas', 'creme azedo'], ['^natas frescas', 'creme de leite fresco'],
  ['^natas uht culinaria|^nata uht culinaria', 'creme de leite UHT culinário'], ['^natas pasteurizadas', 'creme de leite pasteurizado'],
  ['mozzarella|mozarela|mozzarela|mucarela', 'mussarela'], // a casa prefere com "ss" (dono, 2026-12-24)
  ['para barrar', 'para passar'], ['creme barrar|creme de barrar', 'creme para passar'],
  // padaria e mercearia
  ['pao ralado', 'farinha de rosca'], ['papo seco', 'pão francês'], ['papos secos', 'pães franceses'], ['sande', 'sanduíche'], ['sandes', 'sanduíches'],
  ['tarte', 'torta'], ['tarte de nata', 'pastel de nata'], ['tartes de nata', 'pastéis de nata'], ['tartes', 'tortas'], ['esparguete', 'espaguete'], ['pickle', 'picles'], ['pickles', 'picles'],
  ['pequeno almoco', 'café da manhã'], ['pure', 'purê'],
  // doces e bebidas
  ['^gelado', 'sorvete'], ['^gelados', 'sorvetes'], ['rebucado', 'bala'], ['rebucados', 'balas'],
  ['chocolate negro|chocolate preto', 'chocolate amargo'], ['tablete de chocolate', 'barra de chocolate'], ['tabletes de chocolate', 'barras de chocolate'],
  ['tablete de chocolate negro|tablete de chocolate preto', 'barra de chocolate amargo'],
  ['pastilha elastica', 'chiclete'], ['pastilhas elasticas', 'chicletes'],
  ['sumo', 'suco'], ['sumos', 'sucos'],
  // higiene, limpeza e casa
  ['champo', 'xampu'], ['champos', 'xampus'], ['dentifrico', 'pasta de dente'], ['dentifricos', 'pastas de dente'],
  ['desodorizante', 'desodorante'], ['desodorizantes', 'desodorantes'],
  ['fio dentario', 'fio dental'], ['amaciador', 'amaciante'], ['amaciador de cabelo', 'condicionador'],
  ['penso higienico', 'absorvente'], ['pensos higienicos', 'absorventes'], ['penso diario', 'protetor diário'], ['pensos diarios', 'protetores diários'],
  ['penso', 'curativo'], ['pensos', 'curativos'],
  ['toalhita|toalhita humida|toalhete', 'lenço umedecido'], ['toalhitas|toalhitas humidas|toalhetes|toalhetes humidos', 'lenços umedecidos'],
  ['higienico', 'higiênico'], ['higienicos', 'higiênicos'], ['bebe', 'bebê'], ['bebes', 'bebês'],
  ['escovilhao interdental', 'escova interdental'], ['escovilhoes interdental|escovilhoes interdentais|escovilhoes dentarios interdental', 'escovas interdentais'],
  ['rolo de cozinha|rolos de cozinha|rolo cozinha', 'papel toalha'], ['pelicula aderente', 'filme plástico'],
  ['saco lixo|saco do lixo', 'saco de lixo'], ['sacos lixo|sacos do lixo', 'sacos de lixo'],
  ['lixivia', 'água sanitária'], ['esfregona', 'esfregão'], ['lava loica', 'detergente de louça'],
  ['loica', 'louça'], ['maquina loica|maquina da loica|maquina de loica|maquina de lavar loica', 'máquina de lavar louça'],
];
// "Doce de figo" é geleia (dono, 2026-12-24), e o mesmo com as outras frutas; doce de leite não.
export const FRUTAS_DE_GELEIA = 'figo|figos|alperce|damasco|pessego|morango|morangos|framboesa|framboesas|mirtilo|mirtilos|arandos|amora|amoras|cereja|cerejas|laranja|ameixa|frutos|4 frutos|frutos vermelhos|frutos silvestres'.split('|');
// Só para PROCURAR (o que se escreve em PT-BR de outra maneira).
const SO_PROCURA = [['sabao para roupa|sabao de roupa|detergente para roupa|detergente roupa', 'sabao roupa'], ['detergente em pastilhas', 'pastilhas'], ['amaciador de cabelo', 'condicionador'], ['limpa vidros|limpa vidro', 'limpador de vidros'], ['papel aluminio', 'papel de aluminio'], ['esponja', 'esfregao esponja', /^esponjas?$/],
  ['presunto extrafino', 'fiambre extrafino'], ['salmao defumado', 'salmao fumado'], ['alho desidratado|alho em po', 'alho granulado'], ['cebola desidratada|cebola em po', 'cebola granulada'], ['curcuma', 'acafrao da india'],
  ['limpador de inox|limpador inox|creme de limpeza inox|creme limpeza inox|creme de limpeza para inox', 'limpa inox'], ['limpa chao', 'limpa piso'],
  ['limpador de madeira|limpa madeiras|limpa soalho|limpa soalhos|limpador de soalho|lava soalho|lava tudo madeira|lava pavimentos madeira|limpa pavimentos madeira|detergente para soalho|detergente soalho|detergente para madeira|limpa chao madeira', 'limpa piso madeira'],
  ['maizena', 'amido de milho'], ['feijao', 'feijao preto', /^feijao$/], ['feijao em lata|feijao de lata|feijao enlatado|feijao cozido|feijao preto em lata|feijao cozido em lata', 'feijao preto cozido'], ['biscoito', 'bolacha', /^biscoito$/], ['biscoitos', 'bolachas', /^biscoitos$/], ['biscoito de aveia', 'bolacha digestive aveia'], ['biscoitos de aveia', 'bolacha digestive aveia'], ['cacau em po|cacau magro em po|cacau puro|chocolate soluvel', 'chocolate em po'], ['queijo branco', 'requeijao', /^queijo branco/], ['farinha', 'farinha de trigo', /^farinha$/], ['farinha t45|farinha t55|farinha t65|farinha t80|farinha 00|farinha com fermento|farinha sem fermento|farinha para bolos', 'farinha de trigo'], ['linhaca moida|linhaca dourada moida|linhaca castanha moida', 'farinha de linhaca'], ['cereais do tigre|sucrilhos', 'cereais frosties'],
  ['cereais especial|cereais linha|cereais fitness|special flakes|flocos com farelo de trigo', 'cereais integrais'],
  ['papel para assar|papel para forno|papel de forno|papel manteiga', 'papel vegetal'],
  ['saquinho', 'sacos higienicos para caes', /^saquinhos?$/], ['saquinhos', 'sacos higienicos para caes', /^saquinhos?$/], ['mini stick dental|snacks dentarios para caes', 'biscoito de cachorro'],
  ['pastilhas para louca|pastilhas para maquina de louca|capsulas maquina loica', 'pastilhas maquina loica'],
  ...FRUTAS_DE_GELEIA.flatMap((f) => [[`doce de ${f}`, `geleia de ${f}`], [`doce extra de ${f}`, `geleia de ${f}`], [`compota de ${f}`, `geleia de ${f}`]]), ['agua das pedras|agua pedras', 'agua com gas pedras'], ['mucarela', 'mozzarella'], ['iogurte oikos', 'iogurte grego', /^iogurte oikos$/], ['oikos', 'iogurte grego', /^oikos$/], ['napolitana de chocolate|napolitanas de chocolate', 'pain au chocolat'], ['presunto', 'fiambre', /^presunto$/], ['presunto cru', 'presunto serrano', /^presunto cru$/], // em casa "presunto" é o cozido (dono, 2026-12-24)
  ['shampoo', 'champo'], ['picadinho de carne', 'carne picada'], ['file mignon', 'lombo de novilho'], ['detergente de louca', 'detergente da loica'],
  ['queijo creme', 'queijo fresco para barrar'], ['cream cheese', 'queijo fresco para barrar'],
  ['musli', 'muesli'], ['granola musli', 'muesli'], ['granola muesli', 'muesli']]; // a casa escreve "granola musli" e quer o muesli (dono, 2026-12-20)

const semAcento = (s) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const MIUDAS = new Set(['de', 'da', 'do', 'para', 'em', 'com']);
const MAX = 5;

// { frase: [{ troca, se, inicio }] } — `inicio` ("^"): só quando é a cabeça do nome
function indice(regras) {
  const m = new Map();
  for (const [de, para, se] of regras) for (const f of de.split('|')) {
    const k = f.replace('^', ''); m.set(k, [...(m.get(k) || []), { para, se, inicio: f[0] === '^' }]);
  }
  return m;
}
const PT_BR = indice(REGRAS);
// ao contrário: a 1.ª forma PT de cada nome BR. Ficam de fora as trocas que dependem do resto do nome
// ("integral" não é sempre "gordo") e as que já são palavra corrente em Portugal.
const SEM_VOLTA = new Set(['condicionador', 'bebê', 'bebês', 'purê', 'esfregão', 'para passar', 'picles', 'moída', 'higiênico', 'higiênicos', 'pimentão', 'pimentões', 'defumado', 'defumada', 'defumados', 'defumadas', 'detergente de louça']);
const BR_PT = indice([
  ...REGRAS.filter(([, br, se]) => !se && !SEM_VOLTA.has(br)).map(([pt, br]) => [semAcento(br).replace(/-/g, ' '), pt.split('|')[0].replace('^', '')]),
  ['semidesnatado', 'meio gordo', leite], ['desnatado', 'magro', leite], ['integral', 'inteiro', leite], ...SO_PROCURA,
  ['pimentao', 'pimento', /^pimentao(?!.*\b(?:doce|fumado|defumado|picante|po|moido)\b)/], ['pimentoes', 'pimentos'],
]);

function trocar(nome, idx) {
  const s = String(nome || '');
  const ps = [...s.matchAll(/[\p{L}\p{M}\d%]+/gu)].map((m) => ({ t: m[0], i: m.index, f: m.index + m[0].length, n: semAcento(m[0]) }));
  if (!ps.length) return s;
  const todo = ps.map((p) => p.n).join(' ');
  const titulo = ps.slice(1).some((p) => /^\p{Lu}/u.test(p.t)); // "Carne Picada" → "Carne Moída"
  let out = '', fim = 0;
  for (let a = 0; a < ps.length;) {
    let n = Math.min(MAX, ps.length - a), r = null;
    for (; n > 0 && !r; n--) r = (idx.get(ps.slice(a, a + n).map((p) => p.n).join(' ')) || []).find((x) => (!x.inicio || a === 0) && (!x.se || x.se.test(todo)));
    if (!r) { a++; continue; }
    const k = n + 1, maiuscula = /^\p{Lu}/u.test(ps[a].t), algumaM = ps.slice(a, a + k).some((p) => /^\p{Lu}/u.test(p.t));
    out += s.slice(fim, ps[a].i) + r.para.split(' ').map((w, i) => ((i === 0 ? maiuscula : titulo && algumaM && !MIUDAS.has(w)) ? w.charAt(0).toUpperCase() + w.slice(1) : w)).join(' ');
    fim = ps[a + k - 1].f; a += k;
  }
  return out + s.slice(fim);
}
// os mesmos nomes voltam milhares de vezes (catálogo, sondagem da lista): guarda-se a resposta
export const comMemoria = (fn) => { const m = new Map(); return (nome) => { const k = String(nome || ''); let r = m.get(k); if (r === undefined) { if (m.size > 20000) m.clear(); r = fn(k); m.set(k, r); } return r; }; };
export const nomeBr = comMemoria((k) => trocar(k, PT_BR));
export const paraTalao = comMemoria((k) => trocar(k, BR_PT));

// O que se está ESCREVENDO ("abobri", "creme de l") → os nomes de talão que podem ser, para o autocomplete.
export function comecoNoTalao(texto) {
  const q = semAcento(String(texto || '')).replace(/-/g, ' ').trim();
  if (q.length < 3) return [];
  return [...new Set([...BR_PT].filter(([br, v]) => br.startsWith(q) && !v[0].se).map(([, v]) => v[0].para))].slice(0, 4);
}
