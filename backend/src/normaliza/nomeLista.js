// O NOME CURTO na lista. Puro: usado no servidor e nas apps.
import { tipoCafe, FEIJAO_LATA } from './detalheCompra.js';
import { grupoGeral } from './gruposLista.js';
import { FRUTAS_DE_GELEIA, comMemoria } from './nomesBr.js';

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
  // requeijão de ovelha, cabra ou mistura, skyr natural ou de sabor: pede-se só "requeijão" e "skyr" (dono, 2026-12-20 e 24)
  [/^requeij(ao|oes)$/, 1, palavras('de do da e com ovelha cabra vaca mistura serrano serra estrela dop tradicional fresco'), () => 'Requeijão'], [/^queijos? brancos?$/, 2, new Set(), () => 'Requeijão'], [/^biscoitos? de aveia$/, 3, new Set(), () => 'Bolacha Digestive de Aveia'],
  [/^(?:iogurtes? )?skyr$/, 0, palavras('natural de com e sabor fruta frutas morango mirtilo mirtilos framboesa coco ananas abacaxi pessego maracuja pessego-maracuja manga banana cereja baunilha limao vermelhos frutos'), () => 'Skyr'],
  [/^cafe$/, 1, palavras('moido intenso fortissimo fortissim platinum forte normal gold brasil colombia do torrado braseado ristretto soluvel instantaneo descafeinado em capsulas capsula'),
    (t) => { const c = tipoCafe(t.join(' ')); return `Café${c.includes('soluvel') ? ' Solúvel' : ''}${c.includes('descafeinado') ? ' Descafeinado' : ''}${c.includes('capsulas') ? ' em Cápsulas' : ''}`; }],
  // Pedidos em que a casa diz só o nome curto (dono, 2026-12-22: "hambúrguer da vazia deve ser só hambúrguer"). Fica o que muda
  // o que se põe no carrinho: hambúrguer DE FRANGO, manteiga SEM sal, carne DE PORCO, sal GROSSO.
  // leite: o de sempre (dono, 2026-12-23); sem lactose, com proteína, em pó, de coco ou condensado é outro pedido
  [/^leites?$/, 1, palavras('uht magro m/gordo m/magro meio gordo meio-gordo desnatado semidesnatado inteiro integral fresco pasteurizado de vaca'), () => 'Leite'],
  // croissant de manteiga, brioche ou folhado é o croissant de sempre (dono, 2026-12-23); com chocolate, integral ou mini é outro pedido
  [/^croissants?$/, 1, palavras('de com manteiga simples frances brioche folhado folhados pequeno pequenos industrializado'), () => 'Croissant'],
  // muçarela fatiada, light ou magra é a muçarela (dono, 2026-12-24); de búfala, ralada, mini ou para pizza é outro pedido
  [/^(?:queijo )?(?:mozz?arell?a|mucarela|mussarela)$/, 0, palavras('fatiada fatiado fatias em light ligeira ligeiro magra magro'), () => 'Queijo Mozzarella'],
  // o alho seco do talão é o alho fresco, em cabeça; o desidratado e a massa de alho são outros pedidos (dono, 2026-12-24)
  [/^alhos?$/, 1, palavras('seco secos fresco roxo branco'), () => 'Alho'],
  // tomate cherry é tomate (dono, 2026-12-24); pelado, seco, polpa ou para pizza é outro pedido
  [/^tomates?$/, 1, palavras('cherry cereja cocktail pera mini alongado cacho rama chucha redondo salada maduro'), () => 'Tomate'],
  // arroz, sem mais, é o basmati (dono, 2026-12-24); o agulha/longo comum também é "arroz"; thai, integral, de risoto ou de sushi é outro pedido
  [/^arroz$/, 1, palavras('basmati agulha longo comum branco extra'), () => 'Arroz'],
  // "feijão", sem mais, é o preto cru; o cozido é o "feijão em lata" (dono, 2027-01-02). Nas outras cores o cozido continua a ser o feijão (2026-12-24)
  [/^feijao$/, 1, palavras('preto seco cru em de lata cozido enlatado frasco'), (t) => (FEIJAO_LATA.test(t.map(semAcento).join(' ')) ? 'Feijão em Lata' : 'Feijão')],
  [/^feijao (?!com|de|em|e)\w+$/, 2, palavras('cozido em lata frasco'), cabeca(2)],
  // a napolitana de chocolate é o pain au chocolat (dono, 2026-12-24)
  [/^(?:napolitanas?|pain au chocolat)$/, 0, palavras('de com chocolate choco'), () => 'Pain au Chocolat'],
  // a mistura de folhas (aromática, gourmet, ibérica…) escolhe-se na loja: é "salada" (dono, 2026-12-24); de frutas, russa ou de rebentos é outro pedido
  [/^saladas?$/, 1, palavras('gourmet iberica iberico aromatica aromaticas exotica riva variada mista premium lolo e tango estacoes'), () => 'Salada'],
  [/^hamburguer(es)?$/, 1, palavras('de da do vazia bovino bovina vaca novilho carne angus classico contrafile'), cabeca(1)],
  [/^pao de forma$/, 3, palavras('integral escuro shape familiar com de e cereais sementes'), cabeca(3)],
  [/^iogurte grego$/, 2, palavras('natural'), cabeca(2)], [/^queijo minas$/, 2, palavras('frescal'), cabeca(2)],
  [/^peito de frango$/, 3, palavras('do campo fresco'), cabeca(3)],
  // carne moída, sem mais, é a de porco (dono, 2026-12-24); a de boi fica com o nome e a lista junta-a em "Carne"
  [/^carne (picada|moida)$/, 2, palavras('de porco'), cabeca(2)],
  [/^carnes?$/, 1, palavras('de bovina bovino vaca novilho'), () => 'Carne'], [/^frutas?$/, 1, palavras('fresca frescas da epoca variada variadas'), () => 'Fruta'], [/^frutas? (?:secas?|desidratadas?)$/, 2, palavras('variadas'), () => 'Fruta Seca'],
  // presunto extrafino é o presunto (dono, 2026-12-24); o serrano/cru é outro
  [/^(?:fiambre|presunto)$/, 1, palavras('de da perna extra duroc forno cozido extrafino extrafinas fino finas fatias'), () => 'Fiambre'], [/^(espinafres?|rucula)$/, 1, palavras('em folha folhas baby selvagem'), cabeca(1)],
  [/^manteiga$/, 1, palavras('com sal acores'), cabeca(1)], [/^azeite$/, 1, palavras('virgem extra'), cabeca(1)], [/^oleo$/, 1, palavras('de girassol alimentar'), cabeca(1)],
  [/^mel$/, 1, palavras('de rosmaninho flores multiflora portugues'), cabeca(1)], [/^acucar$/, 1, palavras('branco'), cabeca(1)], [/^farinha$/, 1, palavras('de trigo'), () => 'Farinha de Trigo'],
  [/^sal$/, 1, palavras('fino de mesa marinho iodado'), cabeca(1)], [/^agua$/, 1, palavras('mineral natural sem gas'), cabeca(1)],
  [/^detergente$/, 1, palavras('da de para loica louca concentrado manual'), cabeca(1)],
];
const GELEIA = new RegExp(`^(?:(?:doce|compota|geleia)(?: extra)? de (?:${FRUTAS_DE_GELEIA.join('|')})\\b.*|geleias?)$`);
export function semDetalheNaLista(nome) {
  if (GELEIA.test(semAcento(String(nome || '').trim()))) return 'Geleia';
  const toks = String(nome || '').trim().split(/\s+/); const t = toks.map(semAcento);
  for (const [quem, n, detalhe, geral] of DETALHE) {
    const k = n || (t[0] === 'tablete' || t[0] === 'pain' ? 3 : /^(?:iogurtes?|queijo)$/.test(t[0]) ? 2 : 1);
    if (quem.test(t.slice(0, k).join(' ')) && t.slice(k).every((w) => NUM.test(w) || detalhe.has(w))) return geral(toks);
  }
  return nome;
}
// Nestes o nome geral é só um jeito curto de escrever o que a casa compra sempre (requeijão = o de ovelha; skyr = o
// natural; leite = o que mais se leva): o preço é o desse produto, não o da variante mais barata (dono, 2026-12-20).
// aqui em casa "queijo", sem mais, é o gouda (dono, 2026-12-23), como "carne" é a bovina
export const oQueProcura = (nome) => (/^queijos?$/i.test(String(nome || '').trim()) ? 'Queijo Gouda' : nome);
export const pedeHabitual = (nome) => /^(requeij(ao|oes)|queijo branco|skyr|leite|queijo|salada|arroz|feijao|feijao preto|feijao em lata|biscoito de cachorro|tomates?|geleia|hamburguer(es)?|pao de forma|peito de frango|fiambre|presunto|presunto cozido|carne (picada|moida)|azeite|mel)$/.test(semAcento(String(nome || '').trim()));
// O nome como se MOSTRA na lista. O guardado fica inteiro (é com ele que se acha o preço); quem compara itens da lista usa este.
// Além do detalhe, sai o que só repete ou só localiza (dono, 2026-12-22: "simplifica os nomes"): o tipo antes do nome próprio
// ("Queijo Gouda" → "Gouda"), "sem pele", a região, e a gama em coisas que se pedem sempre do mesmo jeito (pasta de dentes…).
// Tabela de juízo humano. Revisão: dono, 2026-12-22.
const REPETE = [/^queijo (?=(?:mozz?arell?a|mucarela|mussarela|gouda|emmental|edam|cheddar|cottage|ricota|brie|feta|roquefort|gorgonzola|parmigiano|parmesao|grana|pecorino|provolone|scamorza|manchego|havarti|flamengo|stracciatella)\b)/,
  /^iogurte (?=skyr\b)/, /^massa (?=(?:fusilli|penne|aletria|bucatini|conchiglie|gemelli|paccheri|spaghetti|tagliatelle|udon|cotovelos)\b)/, /^(?:gelado|sorvete) (?=(?:mini )?magnum\b)/];
// "Queijo Mozzarella" → "Mozzarella": a palavra que diz qual é o produto, sem o tipo que só repete (também para escolher o preço, routes/lista.js)
export function semTipoRepetido(nome) { let s = semAcento(String(nome || '')); for (const re of REPETE) s = s.replace(re, ''); return s; }
const ATE_AQUI = /^(?:vinho (?:tinto|branco|rose|do porto)|espumante|(?:pasta|escova) de dentes?|(?:desodorizante|desodorante)|sabonete(?: liquido)?|gel de banho|mini panett?one|panett?one|presunto serrano|salmao (?:de)?fumado|grana padano|parmigiano reggiano|saco (?:para |de |do )?lixo|sacos (?:de |do )?lixo)\b/;
const SOBRA = /(?: (?:sem (?:pele|osso|caroco)(?: e sem (?:pele|osso))?|em vacuo|igp|dop|doc|da argentina|do cabo|noruega|3 folhas|2 folhas|4 folhas))+$/;
// "sobremesa láctea natural + proteínas" é o nome legal; em casa é iogurte (dono, 2026-12-23). Só para mostrar: o preço é o do produto.
const LEGAL_IOGURTE = /^sobremesas? lacteas?(?: (?:natural|com|de|\+|proteinas?))*$/;
// "mini stick dental" é petisco de cachorro, não fio dental (dono, 2026-12-23). O fio dentário e a escova interdental são outra coisa.
const PETISCO_CAO = /^(?:mini )?(?:sticks?|snacks?|palitos?) denta(?:l|is|rios?)(?: (?:para )?(?:caes|cao|cachorros?)\b.*)?$/;
function encurtar(nome) {
  if (PETISCO_CAO.test(semAcento(nome))) return 'Biscoito de Cachorro';
  if (/^sacos? higienicos?(?: para (?:caes|cao|cachorros?))?$/.test(semAcento(nome))) return 'Saquinho'; // o saco do cachorro (dono, 2026-12-24)
  if (/^papel vegetal\b/.test(semAcento(nome))) return 'Papel para Assar'; // dono, 2026-12-24
  if (LEGAL_IOGURTE.test(semAcento(nome))) return 'Iogurte';
  let s = nome; const b = () => semAcento(s); // semAcento não muda o comprimento de texto já composto (NFC)
  for (const re of REPETE) { const m = re.exec(b()); if (m) s = s.slice(m[0].length); }
  if (s !== nome && /^m(?:ozz?arella|ucarela|ussarela)/.test(b())) s = s.replace(/\b(fatiad|ralad|magr)o\b/gi, '$1a'); // o queijo fatiado, a muçarela fatiada
  const m = ATE_AQUI.exec(b()); if (m && !/^ para /.test(b().slice(m[0].length))) s = s.slice(0, m[0].length);
  const f = SOBRA.exec(b()); if (f && f.index) s = s.slice(0, f.index);
  return s.charAt(0).toUpperCase() + s.slice(1);
}
// com memória: cada toque num quadro refaz os nomes de toda a tela (2027-01-01)
export const nomeLista = comMemoria((nome) => { const n = nome.normalize('NFC'); return encurtar(semDetalheNaLista(frescoGeral(limparFormaGeral(n) || n))); });

// O PEDIDO EM UMA OU DUAS PALAVRAS (dono, 2026-12-23: "se o nome tiver mais de uma palavra, simplifica se possível"; feito sobre tudo o que a
// casa já comprou). Vale na lista e no talão, SÓ para mostrar: preço, busca e comparação usam o nome guardado, que se vê ao abrir o item.
// Cada linha: quem é, o que se mostra ($1 = como está escrito). Fica o que muda a escolha (peito de frango, muçarela de búfala, skyr de
// morango, carne de porco). Tabela de juízo humano. Revisão: dono, 2026-12-23.
const MASSAS = 'gnocchi|raviolis?|tagliatelle|spaghetti|esparguete|espaguete|paccheri|cappelletti|girasoli|lasanha';
const PEDIDO = [
  [/^agua (?:com gas |das )?pedras\b.*$/, 'Água das Pedras'],
  // em PT-BR "presunto" é o cozido (fiambre, no talão); o serrano é o cru (dono, 2026-12-24)
  // o requeijão português não é o brasileiro, de barrar: a casa chama-lhe queijo branco (dono, 2026-12-24)
  [/^requeij(?:ao|oes)\b.*$/, 'Queijo Branco'],
  [/^(?:fiambre|presunto cozido)$/, 'Presunto'], [/^presunto (?:serrano|cru)\b.*$/, 'Presunto Cru'],
  [/^((?:mini )?croissants?) (?:de manteiga|folhado|brioche|pequeno|simples|frances)\b(?!.*chocolate).*$/], [/^croissants? folhado com chocolate.*$/, 'Croissant de Chocolate'], [/^(croissants? de chocolate) .*$/],
  [/^(alcatra|maminha|picanha|fraldinha) (?:de )?(?:bovino|novilho|vaca).*$/], [/^bovino (fraldinha|maminha|alcatra|picanha)$/], [/^(bifes?) (?:de (?:novilho|bovino|vaca|vitela|vitelo)|extra tenro)$/],
  [/^(?:parmigiano|grana padano|parmesao)\b.*$/, 'Parmesão'], [/^(gouda|emmental|edam|flamengo|havarti|gorgonzola|provolone|pecorino|scamorza) .*$/], [/^(m(?:ozz?arell?a|ucarela|ussarela)) (?:fatiad[ao]|light|magr[ao])$/],
  [/^queijo fresco (quark)$/], [/^(queijo (?:de cabra|de ovelha|fresco|creme)) (?:mini|light|magro|barrado|amanteigado)$/],
  [/^leite (?:achocolatado|com aroma a chocolate|com cacau)$/, 'Achocolatado'], [/^(achocolatado) .*$/], [/^(iogurte grego) (?:natural )?(?:ligeiro|light)$/],
  [/^(atum|cavala|sardinhas?) (?:em|ao) .*$/], [/^filetes? de (atum|anchovas?|pescada|panga)\b.*$/], [/^(?:lombos?|medalh(?:ao|oes)|postas?) de (salmao|bacalhau)$/], [/^(bacalhau) em postas$/],
  [/^(mortadela|salame|kefir|tofu|muesli|ketchup|mostarda|cerveja|tortilhas?|wraps?|canela|malagueta|gengibre|manjericao|tomilho) .*$/],
  [new RegExp(`^(${MASSAS}) .*$`)], [/^(penne|fusilli) rigat[ei]$/], [/^(passata) de tomate.*$/], [/^(pa(?:o|es) (?:de|para) hamburguer) .*$/], [/^(pa(?:o|es) de centeio) .*$/], [/^pao forma proteico$/, 'Pão Proteico'],
  [/^(pao com nozes) .*$/], [/^(tomates? cherry) .*$/], [/^(cogumelos?) (?:portobello|laminados?|marron|brancos?)$/],
  [/^(azeitonas?) (?:verdes?|pretas?|gigantes|rodelas|chupadedos)$/], [/^(caju|avela) (?:frito|torrad[ao]).*$/], [/^(amendoas?) (?:com pele|laminadas?|palitadas?|moid[ao])$/], [/^(noz(?:es)?) em pedacos$/],
  [/^(tamaras?) .*$/], [/^sementes? de (chia|linhaca)\b.*$/], [/^(linhaca) .*$/], [/^flocos de (aveia)\b.*$/], [/^(milho) doce$/], [/^(peras?) (?:abate.*|rocha|conference)$/], [/^(batata doce) laranja$/],
  [/^(grao de bico) cozido$/], [/^(?:sumo|suco) 100% laranja$/, 'Suco de Laranja'], [/^(cafe) (?:encorpado|qualita oro|para maquina)$/], [/^(cha preto) .*$/], [/^(cereais) multicereais$/], [/^(cereais frosties) .*$/],
  // os de flocos integrais que a casa compra (silhueta, linha, fitness, farelo de trigo) são um pedido só (dono, 2026-12-24)
  [/^(?:cereais (?:especial|fitness|linha|integra(?:l|is))|special flakes|flocos com farelo de trigo)\b.*$/, 'Cereais Integrais'],
  [/^(bombons?|bombom) .*$/], [/^(chocolate) (?:com (?:coco|amendoas|avelas)|ferrero)$/], [/^bolachas? digestive\b.*\baveia\b.*$/, 'Biscoito de Aveia'], [/^(bolachas? digestive) .*$/], [/^(bolachas?) (?:francesa|integral|suecas|recheadas?|biscuits|de|com)\b.*$/], [/^(cookies?) .*$/],
  [/^((?:gelado|sorvete)) .*$/], [/^(agua com gas) .*$/], [/^(?:champo|xampu) .*$/, 'Xampu'], [/^(amaciador|amaciante)(?! de cabelo) .*$/], [/^(?:condicionador|amaciador de cabelo)\b.*$/, 'Condicionador'],
  [/^creme solar .*$/, 'Protetor Solar'], [/^leite de protecao solar.*$/, 'Protetor Solar'], [/^(caderno) .*$/], [/^(gel sanitario) .*$/], [/^(lixivia|agua sanitaria) .*$/], [/^(detergente) roupa .*$/, '$1 para Roupa'],
  [/^(creme de limpeza) .*$/], [/^(?:capsulas?|pastilhas?|detergente em pastilhas)(?: para)? maquina (?:de )?(?:lavar )?(?:loica|louca).*$/, 'Pastilhas para Louça'], [/^(limpador multiusos?)\b.*$/],
];
// dieta, criança e bicho nunca saem do nome: aí não é o mesmo pedido
const NUNCA = /\b(?:sem (?:lactose|gluten|alcool|acucar)|bebes?|crian|infantil|caes|gatos?|bufala|vegan|vegetal|lentilhas?)/;
function pedidoCurto(nome) {
  const b = semAcento(nome); if (NUNCA.test(b)) return nome;
  for (const [re, fixo] of PEDIDO) {
    const m = re.exec(b); if (!m) continue;
    if (fixo && !fixo.includes('$1')) return fixo;
    const i = b.indexOf(m[1]), curto = nome.slice(i, i + m[1].length); // semAcento não muda o comprimento
    const out = fixo ? fixo.replace('$1', curto) : curto; return out.charAt(0).toUpperCase() + out.slice(1);
  }
  return nome;
}
// Na lista ainda se vai escolher: "light" e "zero" ficam ("Muçarela Light"); no talão, já comprado, saem.
function pedidoNaLista(nome) {
  const curto = pedidoCurto(nome), b = semAcento(nome); if (curto === nome) return nome;
  const tipo = /\b(?:light|ligeir[oa])\b/.test(b) ? ' Light' : /\bzero\b/.test(b) ? ' Zero' : '';
  return curto.endsWith(tipo) ? curto : curto + tipo;
}

// O NOME NO QUADRO DO TALÃO: ainda mais curto do que na lista (dono, 2026-12-22). Ali a compra já está feita e o nome completo
// abre-se com um toque; na lista "muçarela para pizza" ainda ajuda a escolher. SÓ para mostrar: nunca para comparar nem procurar.
// Fica o produto; sai para que serve, com que vem, a percentagem, o corte e a gama. Tabelas de juízo humano. Revisão: dono, 2026-12-22.
const LIGA = /^(com|sem|para|em|a|ao|e|ou|\+)$/;
const NAO_CORTA = /^(feijao em lata|cafe|mistura|mix|preparado|conjunto|creme|locao|placa|mascara|suporte|far|sacos?|lima)\b/; // sem o resto não se percebe o que é
const GAMA = new Set(`natural naturais tradicional tradicionais inteiro inteira inteiros cozido compacto fatiado fatiada fatias laminado laminada ripada
  picado picada picados moido moida congelado congelada congelados congeladas pasteurizada liquido liquida ligeiro light magro bio biologico biologica
  original classico classica premium extra mini regular sortidos sortidas industrializado cremoso picante torrado selecionado selecao`.split(/\s+/));
const PREFIXO = /^(?:miolo de |bolachas? (?=(?:cream cracker|cookies?)\b)|tablete de |mistura de (?=(?:brocolos|tomate)\b))/;
// aqui a palavra é o produto, não a gama: leite magro, carne picada, sabonete líquido
const E_O_PRODUTO = /^(leite (magro|inteiro|meio gordo)|carne (picada|moida)|sabonete liquido|ovos? liquidos?)$/;
const FIM_SOLTO = /^(de|do|da|dos|das|fps|no\.?)$/;
// "Leite Magro com Proteínas" → "Leite com Proteínas": a gordura sai, o que o distingue fica
const leiteCom = (s) => s.replace(/^(leite)(?: uht)?(?: (?:magro|meio[ -]gordo|desnatado|semidesnatado|inteiro|integral))(?= (?:com|sem) )/i, '$1');
export function nomeQuadro(nome) {
  if (grupoGeral(nome) === 'queijo') return 'Queijo'; // na lista quem os junta é a tela (gruposLista.js)
  const inteiro = leiteCom(nomeLista(nome)), curto = pedidoCurto(inteiro); if (curto !== inteiro) return curto;
  let s = inteiro; const pre = PREFIXO.exec(semAcento(s)); if (pre) s = s.slice(pre[0].length);
  let toks = s.replace(/ (?:do campo|da avo|da avó)\b.*$/i, '').split(/\s+/); const t = () => toks.map(semAcento);
  const num = toks.findIndex((w, i) => i > 0 && /^[a-z]?\d/i.test(w)); if (num > 0) toks = toks.slice(0, num);
  if (!NAO_CORTA.test(semAcento(s))) {
    const i = t().findIndex((w, k) => k > 0 && LIGA.test(w));
    // "pão com nozes", "água com gás", "manteiga sem sal": numa palavra só, a primeira coisa que traz é que diz qual é
    const diz = i === 1 && /^(com|sem)$/.test(t()[1]) && !/^(aroma|cobertura|reducao|recheio)$/.test(t()[2] || '');
    if (i > 0 && !(t()[i] === 'em' && t()[i + 1] === 'po')) toks = toks.slice(0, diz ? 3 : i);
  }
  const v = toks.findIndex((w) => w.endsWith(',')); if (v >= 0) toks = [...toks.slice(0, v), toks[v].slice(0, -1)];
  while (toks.length > 1 && !E_O_PRODUTO.test(t().join(' ')) && (GAMA.has(t().at(-1)) || FIM_SOLTO.test(t().at(-1)))) toks = toks.slice(0, -1);
  s = nomeLista(toks.join(' '));
  return pedidoCurto(s.charAt(0).toUpperCase() + s.slice(1));
}

// O NOME QUE SE LÊ NA LISTA (dono, 2026-12-22: "simplifica os nomes na lista também"). Corta menos do que o quadro do talão, porque
// aqui ainda se vai comprar e há nomes escritos à mão: "sabão para máquina de lavar roupa", "papel para forno", "arroz e feijão",
// "sem lactose", "light", "congelado" ficam. SÓ para mostrar; quem compara itens usa `nomeLista`. Revisão: dono, 2026-12-22.
const GAMA_LISTA = new Set(`natural naturais tradicional tradicionais inteiro inteira compacto pasteurizada pasteurizado liquida liquido original classico classica
  premium extra regular sortidos sortidas industrializado selecionado selecao finos`.split(/\s+/));
// o iogurte grego de sempre é, em casa, "o Oikos" (dono, 2026-12-24); no talão fica "Iogurte Grego", porque às vezes é de outra marca
const OIKOS = /^iogurte (?:grego|oikos)$/;
export const nomeNaLista = comMemoria((nome) => {
  if (OIKOS.test(semAcento(nomeLista(nome)))) return 'Iogurte Oikos';
  const base = leiteCom(nomeLista(nome)), curto = pedidoNaLista(base); if (curto !== base) return curto;
  let s = base; const b = () => semAcento(s);
  const pre = PREFIXO.exec(b()); if (pre && !/ moido$/.test(b())) s = s.slice(pre[0].length);
  s = s.replace(/ UHT\b/, '').replace(/ \+ .*$/, '').replace(/ do campo$/i, '');
  for (const re of [/ para (?:barrar|cozinhar|culinaria|bater|assar|cozer)\b.*$/, /(?<=^\S+ \S+.*) com .*$/, /(?<=^\S+ de \S+.*) e .*$/]) { const m = re.exec(b()); if (m && !/ sem /.test(m[0]) && !/^(chocolate|papel) para/.test(b())) s = s.slice(0, m.index); }
  const toks = s.split(' ');
  while (toks.length > 1 && !/^(sabao|sabonete|detergente|ovos?|leite)$/.test(semAcento(toks[0])) && semAcento(toks.at(-2)) !== 'ao' && GAMA_LISTA.has(semAcento(toks.at(-1)))) toks.pop();
  s = nomeLista(toks.join(' ')) || base;
  return pedidoNaLista(s.charAt(0).toUpperCase() + s.slice(1));
});
