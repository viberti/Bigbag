// B1 (Analise_Fontes, Fase B) — categoria com VOCABULÁRIO FECHADO: o "grupo" de
// alto nível do SKU (11 valores), calculado deterministicamente. Move para a base
// o que o frontend remendava por keywords (categoriaAlto em App.jsx) — os ids são
// OS MESMOS para a UI usar o grupo do servidor diretamente. A `categoria` texto
// livre mantém-se como detalhe; o grupo é o eixo estável para agrupar/filtrar.
// NORMALIZADORES PARTILHADOS (unificação 2026-06-13 — a revisão achou norm()
// redefinida em 7+ ficheiros). Este módulo é PURO (só importa a tabela tiposProduto.js) e é importado
// também pelo FRONTEND (App.jsx) — não acrescentar dependências de node aqui.
//   norm     — minúsculas, sem acentos, espaços colapsados (pontuação PRESERVADA)
//   normAlfa — idem, mas pontuação vira espaço (p/ tokenizar: marca, matching)
// Variantes que FICAM próprias (de propósito): facetas.js (preserva %/),
// verificarNomes.js (compacta tudo, sem espaços).
import { TIPOS_PRODUTO } from './tiposProduto.js';
import { paraTalao } from './nomesBr.js';
export const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim();
export const normAlfa = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();

// Remove SÓ os tokens da MARCA de um nome (a marca mostra-se à parte na lista).
// Distinto de limparNomeProduto (esse corta também quantidade/formato). Conservador:
// se a remoção esvaziar o nome, devolve o original. Regra do dono (2026-06-15): se
// sabemos a marca, é fácil tirá-la do nome — vale para QUALQUER produto, não um caso.
export function nomeSemMarca(nome, marca) {
  if (!nome || !marca) return nome;
  const mt = new Set(normAlfa(marca).split(' ').filter(Boolean));
  if (!mt.size) return nome;
  const palavras = String(nome).split(/\s+/).filter(Boolean);
  const limpas = palavras.filter((w) => !mt.has(normAlfa(w).replace(/\s/g, '')));
  return (limpas.length ? limpas : palavras).join(' ');
}

// Categorias alimentares que DISPENSAM ficha nutricional POR-PRODUTO (não entram na
// worklist "por identificar"): a nutrição vem da CLASSE (cereais/massas; pão, que é
// fresco-like) ou é irrelevante (álcool). Decisão do dono (2026-06-11): "vinho não
// precisa de ficha; arroz é cereal; pães comportam-se como frescos". Match por
// PALAVRA no nome canónico (regex ICU \b, MySQL 8). Fonte de verdade única.
// Álcool — nutrição irrelevante (sai da worklist, mas NÃO recebe nutrição-classe).
const DISPENSA_ALCOOL_KW = [
  'vinho', 'espumante', 'cerveja', 'whisky', 'gin', 'ginja', 'vodka', 'licor',
  'aguardente', 'sidra', 'sangria', 'vermute', 'brandy', 'tequila', 'moscatel', 'champanhe', 'conhaque',
];
// Cereais/massas + pão — nutrição da CLASSE (sai da worklist E recebe nutrição via
// tipo 'basico'). NB: o REGEXP do MySQL é accent-sensitive — manter as duas formas
// (pao/pão) porque casamos o nome canónico (acentuado) E a descrição crua (sem).
const DISPENSA_CLASSE_KW = [
  'arroz', 'esparguete', 'massa', 'macarrao', 'macarrão', 'farinha', 'cuscuz', 'penne', 'fusilli', 'talharim', 'noodles',
  'pao', 'pão', 'paes', 'pães', 'baguete', 'croissant', 'brioche', 'broa', 'tosta', 'carcaca', 'carcaça', 'pain',
];
// Valor com `\\b` para sobreviver ao literal de string do MySQL (interpolado no SQL).
export const DISPENSA_FICHA_RE = `\\\\b(${[...DISPENSA_ALCOOL_KW, ...DISPENSA_CLASSE_KW].join('|')})\\\\b`;
// Subconjunto que GANHA nutrição-de-classe (cereais/massas/pão) — para o backfill.
export const DISPENSA_CLASSE_RE = `\\\\b(${DISPENSA_CLASSE_KW.join('|')})\\\\b`;

export const GRUPOS = [
  { id: 'frutas', t: ['fruta', 'fruit', 'legume', 'vegetal', 'vegetable', 'verdura', 'hortic', 'hortofrut', 'salada', 'cogumelo', 'meloa', 'melao', 'melancia', 'salsa', 'batata', 'abobora', 'milho', 'cenoura'] },
  // cortes/aves (peito/coxa/perna/asa…) entram aqui; 'bife'/'lombo' ficam DE FORA por colidirem com peixe
  // ("bife/lombo de atum", "lombo de salmão") — o grupo carne é testado antes do peixe e roubá-los-ia.
  { id: 'carne', t: ['carne', 'meat', 'charcutaria', 'fiambre', 'ham', 'enchido', 'salsicha', 'sausage', 'salam', 'talho', 'acougue', 'aves', 'poultry', 'bovino', 'beef', 'suino', 'pork', 'porco', 'frango', 'chicken', 'peru', 'presunto', 'chourico', 'pate', 'jamon', 'embutido', 'salchich', 'charcuter', 'peito', 'coxa', 'sobrecoxa', 'perna', 'asa', 'asas', 'costeleta', 'entrecosto', 'febras', 'escalope', 'almondega', 'pechuga', 'muslo', 'pollo', 'pavo', 'ternera', 'cerdo', 'cordero', 'borrego', 'vitela', 'cabrito'] },
  { id: 'peixe', t: ['peixe', 'fish', 'marisco', 'seafood', 'bacalhau', 'atum', 'tuna', 'salmao', 'salmon', 'pescado', 'sardinha', 'cavala', 'biqueir', 'peixaria', 'pescader'] },
  { id: 'lacticinios', t: ['laticinio', 'lacteo', 'lacte', 'dair', 'leite', 'milk_', 'queijo', 'cheese', 'iogurte', 'yogurt', 'yoghurt', 'manteiga', 'butter', 'nata', 'ovo', 'ovos', 'egg', 'eggs', 'requeijao', 'kefir', 'skyr', 'burrata', 'mozzarella', 'gorgonzola', 'queso'] },
  // padaria = só pão/pastelaria FRESCA (como o corredor da loja). Massa/arroz/
  // farinha/cereais são SECOS → mercearia (as lojas classificam-nos aí; o
  // mapeamento-de-loja segue o mercado). A nutrição-por-classe dos básicos é um
  // mecanismo SEPARADO (DISPENSA_CLASSE) e não muda com isto.
  { id: 'padaria', t: ['pao', 'bread', 'padaria', 'bakery', 'pastelaria', 'tosta', 'wrap', 'croissant', 'broa', 'baguete', 'brioche', 'tortilha', 'tortilla', 'panaderia', 'bolleria', 'pan'] },
  { id: 'bebidas', t: ['bebida', 'beverage', 'drink', 'agua', 'water', 'sumo', 'suco', 'juice', 'refrigerante', 'soda', 'cerveja', 'beer', 'vinho', 'wine', 'ice tea', 'iced tea', 'cha gelado', 'cha frio', 'alcool', 'alcohol', 'espumante', 'nectar_', 'nectare', 'cerveza', 'vino', 'bodega', 'zumo'] },
  { id: 'doces', t: ['chocolate', 'doce', 'sweet', 'guloseima', 'candy', 'gelado', 'ice cream', 'snack', 'bolacha', 'biscuit', 'biscoito', 'cookie', 'sobremesa', 'dessert', 'mel', 'honey', 'compota', 'marmelada', 'jam'] },
  { id: 'congelados', t: ['congelado', 'frozen', 'ultracongelado'] },
  { id: 'higiene', t: ['higiene', 'hygiene', 'limpeza', 'cleaning', 'nao alimentar', 'detergente', 'detergent', 'papel', 'paper', 'cosmetic', 'sabonete', 'champo', 'beleza', 'lixivia', 'amaciador', 'champu', 'maquillaje', 'perfume', 'desodor', 'jabon', 'colonia', 'cabello', 'parafarmacia', 'guardanapo', 'servilleta'] },
  { id: 'mercearia', t: ['mercearia', 'grocery', 'conserva', 'azeite', 'olive oil', 'vinagre', 'oleo', 'oil', 'molho', 'sauce', 'tempero', 'especiaria', 'spice', 'enlatado', 'canned', 'sal', 'salt', 'acucar', 'sugar', 'leguminosa', 'feijao', 'grao', 'lentilha', 'lenteja', 'tofu', 'massa', 'macarrao', 'penne', 'fusilli', 'talharim', 'esparguete', 'espaguete', 'noodles', 'lasanha', 'gnocchi', 'nhoque', 'arroz', 'rice', 'farinha', 'flour', 'cuscuz', 'cereai', 'cereal', 'breakfast', 'muesli', 'granola', 'aveia', 'cotovelo', 'cotovelinho', 'conchigli', 'capellini', 'vermicell', 'aletria', 'linguine', 'pappardel', 'paccheri', 'bucatini', 'rigaton', 'tagliatel', 'fettuccin', 'farfalle', 'tortelin', 'raviol', 'cannellon', 'canelone', 'orecchiet', 'ditalini', 'fideo', 'azeitona', 'aceituna', 'encurtido', 'aperitivo', 'picles', 'pickles', 'passata', 'palmito', 'cafe', 'coffee', 'cha', 'tea', 'infus', 'descafeinado'] },
];
export const GRUPO_OUTROS = 'outros';
export const GRUPOS_IDS = [...GRUPOS.map((g) => g.id), GRUPO_OUTROS];

// food_groups do OFF (tags en:) → grupo. Cobertura direta quando há ficha OFF.
const FOOD_GROUPS = {
  'fruits-and-vegetables': 'frutas', 'fruits': 'frutas', 'vegetables': 'frutas',
  'meat': 'carne', 'meat-other-than-poultry': 'carne', 'poultry': 'carne', 'processed-meat': 'carne',
  // NB: 'fish-meat-eggs' (pai agregado no DAG do OFF) foi REMOVIDO de propósito:
  // mapeá-lo a carne engolia atum/claras-de-ovo (auditoria 2026-06-11) — quando o
  // OFF só dá o pai, deixa o NOME decidir.
  'fish-and-seafood': 'peixe',
  'milk-and-dairy-products': 'lacticinios', 'dairy-desserts': 'lacticinios', 'cheese': 'lacticinios', 'eggs': 'lacticinios',
  'cereals-and-potatoes': 'mercearia', 'bread': 'padaria', 'breakfast-cereals': 'mercearia', 'cereals': 'mercearia', // cereais = mercearia desde 2026-06-12 (o mapa tinha ficado na taxonomia antiga)
  'beverages': 'bebidas', 'alcoholic-beverages': 'bebidas', 'unsweetened-beverages': 'bebidas', 'sweetened-beverages': 'bebidas',
  'sugary-snacks': 'doces', 'salty-snacks': 'doces', 'sweets': 'doces', 'biscuits-and-cakes': 'doces', 'ice-cream': 'doces',
  'fats-and-sauces': 'mercearia', 'dressings-and-sauces': 'mercearia', 'fats': 'mercearia', 'canned-foods': 'mercearia',
};

// Match por INÍCIO de palavra, não substring ("VERMELHA" continha "mel" → Doces;
// "CHAMPO" continha "cha" → Bebidas). Termos curtos (≤3) exigem palavra inteira.
const _re = new Map();
function termRe(term) {
  let re = _re.get(term);
  if (!re) {
    // sufixo '_' no termo = PALAVRA INTEIRA obrigatória (ex.: 'milk_' não pode
    // casar "Milka" — apanhado pelo LLM-juiz). Sem sufixo, termos >3 continuam
    // a aceitar continuação ('iogurte'→'iogurtes', 'hortic'→'hortícolas').
    const inteira = term.endsWith('_');
    const t = inteira ? term.slice(0, -1) : term;
    re = new RegExp(`(^|[^a-z0-9])${t}${inteira || t.length <= 3 ? '(?![a-z0-9])' : ''}`);
    _re.set(term, re);
  }
  return re;
}

// FRASES que desambiguam ANTES do voto por termo solto (vencem o loop): um termo
// de produce ('fruta', 'milho') dentro de uma frase muda de grupo. Regra GERAL,
// por classe — não por artigo. norm() já tirou acentos e baixou as maiúsculas.
//  - frutos secos / fruta seca/desecada/desidratada = aperitivo de PRATELEIRA
//    (amêndoa, noz, sésamo, passas…), NÃO fruta fresca → mercearia. ('fruta'
//    casava "fruta desecada" e "frutos secos" e mandava tudo para Frutas.)
//  - milho/maíz DOCE = a conserva de milho (produto de prateleira, o corredor da
//    loja é "Conservas"), distinta do milho fresco/espiga → mercearia.
// HIGIENE, BELEZA E LIMPEZA pelo nome (2026-12-16, caso "Creme de barbear" → Outros). O vocabulário
// por termo solto só tinha detergente/papel/sabonete…, e a cabeça enganava ("Água de colónia" → bebidas,
// "Álcool etílico" → bebidas). Frases por CLASSE de produto, testadas ANTES de tudo o resto.
// Palavras ambíguas só entram acompanhadas (creme DE barbear ≠ creme de leite; pasta de DENTES ≠ pasta).
// Lista de juízo humano. Revisão: 2026-12-16, dono.
const RE_HIGIENE = new RegExp('(^|[^a-z0-9])(' + [
  'barbear', 'barbeador\\w*', 'after ?shave', 'pos[- ]barba', 'afeitar', 'depila\\w*', 'cera depil\\w*',
  '(creme|leite|locao|gel|oleo|serum|mascara|agua|tonico|balsamo|esfoliante)( \\w+)? (de |para |p/ )?(as |o )?(maos?|rosto|corpo|corporal|facial|pes|olhos|hidratante|solar|micelar|capilar|cabelos?|banho|limpeza|assaduras?|fraldas?|colonia|termal|sanitari[ao])',
  'creme anti[- ]?(rugas|idade|celulite)', 'hidratante', 'prote(tor|cao) solar', 'filtro solar', 'bronzeador', 'autobronzeador',
  'condicionador(es)?', 'shampoo', 'champ[ou]s?', 'tinta (para|de|do) cabelo', 'coloracao', 'laca', 'gel de (banho|duche)', 'sabao', 'saboes',
  '(creme|pasta|gel|fio|fita|escov\\w+|elixir|prot\\w+) (de |para )?(dentes?|dental|dentari[ao]|dentifric[ao])', 'dentifric\\w+', '(enxaguante|colutorio)( bucal)?', 'elixir (bucal|oral|dentario)', 'palitos? de dentes?',
  'cotonetes?', 'algodao', 'discos? (de )?(algodao|desmaquilhantes?)', 'desmaquilhante\\w*', 'demaquilante\\w*', 'acetona', 'verniz( de)? unhas?', '(corta|lima|tesoura)( de)? unhas?', 'bato(m|ns)', 'rimel', 'maquilhage\\w+', 'maquiage\\w+',
  'pensos?( higienicos?| rapidos?| diarios?)?', 'absorventes?', 'tampoes', 'copo menstrual', 'preservativos?', 'lubrificante intimo', 'fraldas?', 'toalh(it|et)as?', 'lencos? (umedecidos?|humidos?|de papel|de bolso)', 'resguardos?',
  'agua (sanitaria|oxigenada)', 'alcool (etilico|gel|sanitario|isopropilico)', 'desinfetan\\w*', 'desinfe?ctantes?', 'limpa[- ]?(vidros?|chao|fornos?|moveis|metais|tudo|inox|fogao|canos|sanitas?|estofos|ecras?|casa de banho)', 'vinagre de limpeza', 'papel (vegetal|manteiga|(de )?(forno|aluminio))', 'limpador(es)?', 'multiusos', 'tira[- ]?(nodoas|manchas)', 'lava[- ]?(tudo|loica|louca|roupa)', 'abrilhantador', 'desentupidor', 'ambientador(es)?', 'insetici\\w+',
  'esfregona\\w*', 'esfregao', 'esfregoes', 'esponjas?', 'vassouras?', 'pano (de|do|multi)\\w* ?\\w*', 'panos? de (limpeza|chao|po|cozinha)', 'rodo', 'luvas? (de )?(latex|nitrilo|borracha|limpeza|loica)', 'sac(o|os|as) (de |do |para |p/ )?lixo',
].join('|') + ')(?![a-z0-9])');
// comida que partilha palavras com a higiene (nunca classes de limpeza/beleza)
const RE_HIGIENE_NAO = /algodao doce|bolo de|bolachas?|chocolate|gelado|esponja (de )?chocolate/;
export const ehHigiene = (s) => RE_HIGIENE.test(s) && !RE_HIGIENE_NAO.test(s);

const FRASE_GRUPO = [
  [/(^|[^a-z])meia\s+de\s+leite([^a-z]|$)/, 'bebidas'], // café com leite servido na loja, não leite
  // pastelaria/pão: a CABEÇA manda mesmo com recheio que confunde (croissant MANTEIGA → padaria, não lacticínios).
  [/(^|[^a-z])(croissants?|brioche|folar|bagels?|scones?|baguete|ciabatta|focaccia)/, 'padaria'],
  [/(^|[^a-z])(frutos?\s+secos?|frutos?\s+desecad\w*|fruta\s+(seca|desecada|deshidratada|desidratada))/, 'mercearia'],
  [/(^|[^a-z])(milho\s+doce|maiz\s+dulce)/, 'mercearia'],
  [/(^|[^a-z])em\s+calda/, 'mercearia'], // fruta em calda = conserva de prateleira (pêssego, ananás…)
  // CONGELADO no nome manda para o corredor dos congelados, seja qual for o produto ("Ervilhas congeladas",
  // "Legumes congelados", "Batatas fritas congeladas") — é onde se vai buscar no mercado.
  [/(^|[^a-z])(congelad[oa]s?|ultracongelad[oa]s?|douradinhos?)([^a-z]|$)/, 'congelados'],
  [/(^|[^a-z])feijao\s+verde/, 'frutas'], // feijão-verde é fresco, não leguminosa seca
  // tomate TRANSFORMADO é conserva de prateleira, não fresco (o 'tomate' entrou no vocabulário dos frescos)
  [/(^|[^a-z])((polpa|concentrado|passata|pure)\s+de\s+tomate|tomate\s+(pelado|triturado|concentrado|frito|seco))/, 'mercearia'],
];

// CONSERVA não é fresco (dono 2026-06-25): peixe/carne ENLATADO/em conserva pertence à MERCEARIA
// (corredor ambiente das conservas), NUNCA ao corredor do fresco. Regra GERAL (não p/ um produto):
// só re-roteia quando o grupo deu peixe/carne — uma bebida em lata fica bebidas (não é peixe/carne).
// sinais de conserva: rótulo de lata/enlatado E o modo "em óleo/azeite/água/escabeche" (peixe assim
// é SEMPRE de lata — o fresco é "posta/lombo/filete de … fresco", nunca "em óleo"). Só re-roteia
// peixe/carne, por isso "mozzarella em água" (laticínio) ou "cerveja em lata" (bebida) não são tocados.
const RE_CONSERVA = /(^|[^a-z])(conservas?|enlatad\w*|em\s+(?:lata|oleo|azeite|agua|escabeche|molho de escabeche)|en\s+(?:lata|aceite|agua|escabeche)|\d+\s*latas?)([^a-z]|$)/;
const conservaReroteia = (g, s) => ((g === 'peixe' || g === 'carne') && RE_CONSERVA.test(s) ? 'mercearia' : g);
export function grupoDeTexto(texto) {
  const s = norm(texto);
  if (!s) return GRUPO_OUTROS;
  if (ehHigiene(s)) return 'higiene';
  for (const [re, g] of FRASE_GRUPO) if (re.test(s)) return g;
  for (const g of GRUPOS) if (g.t.some((term) => termRe(term).test(s))) return conservaReroteia(g.id, s);
  return GRUPO_OUTROS;
}

// Reduz um token (já normalizado: minúsculas, sem acentos) ao SINGULAR canónico.
// Cobre as classes do português que aparecem em produtos: -ões/-ães→-ão (limões→
// limão, pães→pão), -éis/-veis→-el (pastéis→pastel, saudáveis→saudável), -ais/-óis
// →-al/-ol (integrais→integral), -ns→-m (bombons→bombom), -res/-zes/-ses→raiz
// (flores→flor, arrozes→arroz, ananases→ananás) e o -s simples (uvas→uva).
// NÃO precisa de ser linguisticamente perfeita: é aplicada AOS DOIS lados da
// comparação, por isso basta ser CONSISTENTE — um erro de redução só estraga se
// duas palavras DIFERENTES colidirem no mesmo singular (ex. teórico: mães/mãos→
// "mao" — irrelevante em nomes de produto). Mínimos de comprimento protegem os
// tokens curtos ("pais", "mais", "gas" ficam intactos).
export function singularizar(t) {
  if (t.length < 4) return t;
  if (t.endsWith('oes') || t.endsWith('aes')) return t.slice(0, -3) + 'ao'; // limões, pães
  if (t.endsWith('eis') && t.length >= 5) return t.slice(0, -3) + 'el';     // pastéis, saudáveis
  if (t.endsWith('ais') && t.length >= 5) return t.slice(0, -2) + 'l';      // integrais, naturais
  if (t.endsWith('ois') && t.length >= 5) return t.slice(0, -2) + 'l';      // espanhóis
  if (t.endsWith('ns')) return t.slice(0, -2) + 'm';                        // bombons
  if (/[rz]es$/.test(t) && t.length >= 5) return t.slice(0, -2);            // flores, arrozes
  if (t.endsWith('ses') && t.length >= 5) return t.slice(0, -2);            // ananases
  // -is fica intacto: "pais"/"mais"/"lápis" são invariantes (os plurais -éis/-ais/
  // -óis longos já foram tratados acima); -ss idem ("expresso" não tem plural aqui).
  if (t.endsWith('s') && !t.endsWith('ss') && !t.endsWith('is')) return t.slice(0, -1); // uvas, iogurtes
  return t;
}

// NOMES REGIONAIS do MESMO produto (dono, 2026-12-16): a casa escreve em PT-BR ("Abobrinha",
// "Brócolis") e os talões e catálogos vêm em PT-PT ("Curgete", "Brócolos"). Palavra (pós-singularizar)
// → a forma dos talões. Vale em TODO o lado onde se comparam nomes: matching, secção, chave da lista e
// risco pelo talão. Nomes de várias palavras ("creme de leite" = natas) e o nome MOSTRADO: nomesBr.js. SÓ pares inequívocos — NUNCA palavras que
// mudam de produto entre países ("presunto" BR = fiambre PT; "pimentão" PT = colorau).
// Lista de juízo humano. Revisão: 2026-12-16, dono.
const REGIONAIS = {
  abobrinha: 'curgete', courgette: 'curgete', courgete: 'curgete', zucchini: 'curgete',
  brocolis: 'brocolo', brocoli: 'brocolo', broculo: 'brocolo',
  ripada: 'ralada', ripado: 'ralado', // Continente e Pingo Doce dizem "ripada", Aldi e Mercadona "ralada"
  suco: 'sumo', berinjela: 'beringela', acougue: 'talho',
  abacaxi: 'ananas', abacaxis: 'ananas', anana: 'ananas', // 'ananás' perde o s no singularizar
};
// token normalizado → singular, na forma dos talões
export function tokenRegional(t) {
  const s = singularizar(t);
  return REGIONAIS[s] || s;
}

// Chave de CONSOLIDAÇÃO de um item da lista de compras: "Ovo", "ovos", "OVOS " e
// "Bananas"/"banana" são o MESMO item — minúsculas, sem acentos, cada token no
// singular canónico. Itens com a mesma chave somam quantidades em vez de duplicar.
export function chaveItemLista(nome) {
  return paraTalao(nome).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter(Boolean).map(tokenRegional).join(' ');
}

// Um token do PEDIDO casa um token do NOME quando: são iguais; são o MESMO
// singular (plural⇄singular nos dois sentidos, incluindo irregulares — pão/pães,
// limão/limões — via singularizar, NÃO por prefixo: prefixo largo foi o que fez
// "sal" casar "salmão"); ou o nome é a raiz de um pedido mais longo (nome ≥4,
// p/ abreviaturas tipo "BOL"→"bolachas" ao contrário).
// Partilhado pelos matchers por token (lista, consulta, ficha) para não divergirem.
// SINÓNIMOS entre línguas/grafias no MATCHING (2026-06-13, revisão 3.2). Semente
// curada: casos reais (esparguete↔spaghetti do OFF; iogurte↔yogur do Mercadona)
// + minados dos 3.565 pares mesmo-EAN entre fontes (tampão↔tampones, mozarela↔
// mozzarella, humus↔hummus). A mineração automática rendeu POUCO além disto —
// os catálogos PT escrevem parecido; crescer este mapa com casos reais, não em massa.
// Só no MATCHING (tokenCasa) — NÃO na chave de consolidação (chaveItemLista), que só junta os REGIONAIS.
const SINONIMOS = {
  pickle: 'picle', spaghetti: 'esparguete', espaguete: 'esparguete',
  gnocchi: 'nhoque',
  mozzarella: 'mozarela',
  hummus: 'humus',
  tampone: 'tampao', // chave PÓS-singularização ('tampones'→singularizar→'tampone')
  yogur: 'iogurte', yogurt: 'iogurte',
  queso: 'queijo',
  culinaria: 'culinario',
};
// token normalizado → forma única de comparação (singular + regional + sinónimo)
export function tokenCanon(t) {
  const s = tokenRegional(t);
  return SINONIMOS[s] || s;
}
// todas as grafias que valem o mesmo que o token, p/ buscas por texto na BD ("abobrinha" → curgete, courgette…)
export function grafiasDe(t) {
  const c = tokenCanon(t);
  const iguais = [...Object.entries(REGIONAIS), ...Object.entries(SINONIMOS)].filter(([, v]) => v === c).map(([k]) => k);
  return [...new Set([singularizar(t), c, ...iguais])];
}
export function tokenCasa(nomeTok, pedidoTok) {
  if (nomeTok === pedidoTok) return true;
  if (tokenCanon(nomeTok) === tokenCanon(pedidoTok)) return true;
  if (pedidoTok.startsWith(nomeTok) && nomeTok.length >= 4) return true;
  return false;
}

// Corta o GENÉRICO da frente do nome no display da lista (revisão 3.7a — a lógica
// vivia inline no App.jsx sem testes). Regras: só corta se o tipo tem genérico
// (GEN_RE), há mais palavras, e a seguinte NÃO é conector ("Pão de Forma" intacto).
// Recebe e devolve o ARRAY de palavras (o chamador trata da marca/join).
// QUANTIDADE embutida no NOME (regra geral do dono, 2026-06-14: "20 Saq" do chá
// Pyramid é quantidade, não nome — vale p/ qualquer unidade de CONTAGEM/embalagem).
// (a) par "número + unidade" sai em qualquer posição ("20 Saq", "2 Rolos",
// "10 Doses"); (b) unidade de embalagem ÓRFÃ no fim também sai ("… Saquetas").
// Partilhada: a fusão da ficha limpa na origem; a lista limpa na exibição
// (nomes já gravados). Nunca esvazia.
const UNIDADES_CONTAGEM = 'saqs?|saquetas?|saquinhos?|sach[eê]s?|sachets?|c[áa]psulas?|caps|doses?|rolos?|folhas?|pastilhas?|comprimidos?|unidades?|unid|uni|un|pe[çc]as?|lavagens?';
const RE_NUM_UNIDADE = new RegExp(`(^|\\s)\\d+\\s*(${UNIDADES_CONTAGEM})(?=\\s|$)`, 'gi');
const RE_UNIDADE_FIM = new RegExp(`\\s+(${UNIDADES_CONTAGEM})\\s*$`, 'i');
export function cortarQuantidadeNome(nome) {
  if (!nome) return nome;
  let r = String(nome).replace(RE_NUM_UNIDADE, ' ').replace(/\s{2,}/g, ' ').trim();
  const semFim = /\s(em|de)\s+\S+$/i.test(r) ? r : r.replace(RE_UNIDADE_FIM, '').trim(); // "Espinafres em Folha" é nome
  if (semFim) r = semFim; // unidade órfã no fim ("… Saquetas") sai se sobrar nome
  return r || String(nome).trim();
}

export function cortarGenerico(words, tipoId) {
  const re = GEN_RE[tipoId];
  if (re && words.length > 1 && re.test(norm(words[0])) && !CONECTORES.has(norm(words[1]))) return words.slice(1);
  return words;
}

// Grupo de um SKU a partir das fontes disponíveis, por força decrescente:
// food_groups do OFF (autoritativo) → NOME → categoria (texto). O nome do produto
// é mais fiável que a categoria de LOJA, que mistura prateleiras: "Charcutaria e
// Queijos" casava 'charcutaria'→carne ANTES de 'queijo'→lacticínios, e punha os
// queijos na carne. O nome ("Queijo Grana Padano") desambigua; a categoria é a rede.
// Grupo a partir do NOME de um produto, com prioridade ao SUBSTANTIVO-CABEÇA:
// "Croissant de Manteiga" é padaria (croissant), não lacticínios (manteiga);
// "Esparguete com Ovo" é massa, não ovo; "Patê de Alho e Salsa" é carne, não
// salsa. Era a fraqueza nº 1 apanhada pelo LLM-juiz (auditoria 2026-06-11):
// uma palavra forte de OUTRO grupo no meio do nome vencia, porque grupoDeTexto
// devolve o 1.º grupo cujo termo apareça em QUALQUER posição. Tenta primeiro o
// segmento antes do 1.º conector (de/com/em/para/e); só depois o texto todo.
// NB: para CATEGORIAS de loja continua o full-text (não têm cabeça única).
// FRESCO PELA CABEÇA (app Lista 2026-10-16). Na lista escreve-se o produto de forma geral
// ("Alface", "Tomate cherry", "Laranjas") e, sem histórico de compra, caía em 'Outros'. Pôr estas
// palavras no vocabulário geral (GRUPOS) era errado: viram SABOR noutros produtos e roubavam-nos
// ("Sumo 100% Laranja", "Pasta de dentes Gengibre", "Raviolis Espinafres", "Chá Preto Limão" — o
// golden apanhou). Regra GERAL: um fresco só decide quando é a PALAVRA-CABEÇA (a 1.ª do nome) e não
// há sinal de transformação (em pó, granulado, desidratado, em calda, moído, polpa…) → frutas.
// Lista de juízo humano. Revisão: dono, 2026-10-16.
const FRESCOS_CABECA = new Set([
  'alface', 'pepino', 'alho', 'cebola', 'tomate', 'curgete', 'espinafre', 'agriao', 'pimento', 'beringela',
  'couve', 'brocolo', 'rucula', 'coentro', 'hortela', 'gengibre', 'nabo', 'rabanete', 'beterraba', 'espargo', 'alcachofra',
  'alho-frances', 'cenoura', 'batata', 'abobora', 'cogumelo', 'salsa', 'banana', 'laranja', 'tangerina', 'clementina',
  'limao', 'lima', 'maca', 'pera', 'kiwi', 'manga', 'ananas', 'abacate', 'papaia', 'mamao', 'morango', 'mirtilo',
  'framboesa', 'cereja', 'uva', 'ameixa', 'alperce', 'pessego', 'nectarina', 'figo', 'roma', 'melao', 'meloa', 'melancia',
]);
const PROCESSADO_RE = /(desidratad|liofiliz|granulad|(^|\s)em\s+po(\s|$)|(^|\s)po(\s|$)|moid[oa]|calda|extrat|polpa|concentrad|pelad|triturad|(^|\s)sec[oa]s?(\s|$)|frasco|compota|xarope|aroma|sabor|congelad|lata|conserva|chips|snack|pizza|molho)/;
function frescoPelaCabeca(n) {
  const primeira = n.split(/\s+/).find((w) => w.length >= 3);
  if (!primeira || !FRESCOS_CABECA.has(tokenRegional(primeira))) return null;
  if (PROCESSADO_RE.test(n)) return null;
  return 'frutas';
}

// SECÇÃO PELO TIPO DO PRODUTO (tabela em tiposProduto.js) → grupo | null (tipo desconhecido).
// 'outros' é uma resposta (vela, ração): o chamador não deve ir procurar mais.
const _LIGACAO = new Set(['de', 'do', 'da', 'dos', 'das', 'a', 'o', 'mini', 'pack']);
const tokensTipo = (s) => normAlfa(s).split(' ').filter((t) => t && !/^\d/.test(t) && !_LIGACAO.has(t)).map(tokenRegional).filter((t) => !_LIGACAO.has(t));
const _tipos = new Map();
for (const [g, frases] of Object.entries(TIPOS_PRODUTO)) for (const f of frases.split(',')) for (const v of [f, f.trim() + 's']) _tipos.set(tokensTipo(v).join(' '), g); // o plural também: singularizar('espinafres') ≠ 'espinafre'
const MAX_PALAVRAS_TIPO = Math.max(...[..._tipos.keys()].map((k) => k.split(' ').length));
const RE_PEIXE = /(^| )(peixe|bacalhau|salmao|atum|truta|dourada|robalo|sardinha|cavala|pescada|panga|polvo|lula|camarao|marisco|linguado|tamboril)( |$)/;
const RE_FRUTO_SECO = /^(miolo )?(amendoa|amendoim|caju|avela|noz|pistacio|passa|uva passa|sultana|castanha)( |$)/;
const RE_TRANSFORMADO = /(^|\s)(desidratad\w*|liofilizad\w*|granulad\w*|moid\w+|sec[oa]s?|confitad\w*|cristalizad\w*|(em |de )?calda|(em )?conserva|em lata|em po|(em )?vinagr\w+|em oleo|em azeite)(\s|$)/;
const RE_ANIMAL = /(^| )(para|p) (animais|caes|cao|cachorros?|gatos?)( |$)|(^| )(biscoitos?|petiscos?|snacks?|comida|racao) (de|do|da) (caes|cao|cachorros?|gatos?)( |$)|^(mini )?sticks? denta(l|is)( |$)|^(racao|racoes)( |$)/;
// Seção PET da lista (dono, 2026-12-24). Só na apresentação: a classificação continua a dizer 'outros', que é o que catálogo e preços usam.
export const ehPet = (nome) => { const n = normAlfa(nome); return RE_ANIMAL.test(n) || /^(sacos? higienicos?|saquinhos?)$/.test(n); };
// Higiene (do corpo) e limpeza (da casa) são seções separadas na lista (dono, 2026-12-24); para o resto continua tudo 'higiene'.
// Quem não estiver na tabela da limpeza é higiene. Tabela de juízo humano. Revisão: dono, 2026-12-24.
const RE_LIMPEZA = /\b(detergentes?|sabao|amaciante|amaciador|lixivia|agua sanitaria|limpa|limpador|limpeza|lava tudo|abrilhantador|autobrilhante|desinfetantes?|esfrega\w+|esponjas?|gel sanitario|abrasivo|wc|sacos?|papel (de )?(aluminio|vegetal|para assar|para forno|toalha|cozinha)|toalhas? de papel|rolos?|guardanapos?|pelicula|filme|panos?|mopas?|esfregona|vassouras?|baldes?|luvas|tira manchas|ambientador|inset?icida|loica|louca)\b/;
const RE_DO_CORPO = /\b(facial|rosto|pele|cabelo|corpo|banho|dentes|oculos|bebe|intim[ao])\b/;
// Temperos e especiarias têm seção própria na lista (dono, 2026-12-24); azeite, vinagre e molhos ficam na mercearia. Revisão: dono, 2026-12-24.
const RE_TEMPERO = /^(sal|flor de sal|pimentas?|mistura de pimentas?|cominhos?|(alhos?|cebolas?) (desidratad[oa]s?|granulad[oa]s?|em po)|massa de (alho|pimentao)|noz moscada|paprica|pimentao (doce|fumado|picante)|colorau|canela|curcuma|acafrao|oregaos?|oregano|louro|folhas? de louro|tomilho|alecrim|curry|caril|gengibre (em po|moido)|cravinhos?|cravo|temperos?|especiarias?|ervas (de provence|finas|aromaticas)|malaguetas?|piri ?piri)\b/;
// Merenda (dono, 2026-12-24): o que vai na lancheira. Revisão: dono, 2026-12-24.
const RE_MERENDA = /^(leites? (da |de |para )?(a )?merenda|leites? (achocolatado|com (chocolate|cacau|aroma a chocolate))|achocolatados?(?! (em )?po)|(sumo|suco)s?( 100)?( de)? laranja)\b/;
export const grupoNaLista = (nome, grupo = grupoDeNome(nome)) => {
  if (ehPet(nome)) return 'pet';
  const n = normAlfa(nome);
  if (RE_MERENDA.test(n)) return 'merenda';
  if ((!grupo || grupo === 'mercearia' || grupo === 'outros') && RE_TEMPERO.test(n)) return 'especiarias';
  return grupo === 'higiene' && (RE_MAQ_LOICA.test(n) || (RE_LIMPEZA.test(n) && !RE_DO_CORPO.test(n))) ? 'limpeza' : grupo;
};
const RE_MAQ_LOICA = /^(pastilhas?|capsulas?|sal) (para )?(a )?maquina (de |da )?(lavar )?(a )?(loica|louca)/; // não são doces nem café
export function grupoPorTipo(nome) {
  const n = norm(nome);
  if (!n) return null;
  if (RE_ANIMAL.test(normAlfa(nome))) return GRUPO_OUTROS;
  if (ehHigiene(n) || RE_MAQ_LOICA.test(normAlfa(nome))) return 'higiene';
  if (/(^|[^a-z])(ultra)?congelad[oa]s?([^a-z]|$)/.test(n)) return 'congelados';
  const toks = tokensTipo(nome);
  for (let i = Math.min(MAX_PALAVRAS_TIPO, toks.length); i > 0; i--) {
    const g = _tipos.get(toks.slice(0, i).join(' '));
    if (!g) continue;
    const t = toks.join(' ');
    if (g === 'carne' && /^(bife|lombo|lombinho|hamburguer|espetada|almondega)( |$)/.test(t) && RE_PEIXE.test(t)) return conservaReroteia('peixe', n);
    if (g === 'frutas' && RE_TRANSFORMADO.test(n)) return 'mercearia';                       // figo seco, gengibre moído, ananás em calda
    if (g === 'mercearia' && RE_FRUTO_SECO.test(t) && /choco|caramel/.test(n)) return 'doces'; // amêndoa com chocolate
    return conservaReroteia(g, n);
  }
  return null;
}

// o nosso vocabulário é o dos talões: um nome em PT-BR que ele não conhece ("Xampu") tenta-se na forma PT ("Champô")
export function grupoDeNome(nome) {
  const g = grupoDoNomePt(nome), pt = paraTalao(nome);
  return g !== GRUPO_OUTROS || pt === String(nome || '') ? g : grupoDoNomePt(pt);
}
function grupoDoNomePt(nome) {
  const n = norm(nome);
  if (!n) return GRUPO_OUTROS;
  const tipo = grupoPorTipo(nome);
  if (tipo) return tipo;
  const fresco = frescoPelaCabeca(n);
  if (fresco) return fresco;
  const cabeca = n.split(/\s(?:de|do|da|dos|das|com|em|para|e)\s/)[0].trim();
  if (cabeca && cabeca !== n) {
    const g = grupoDeTexto(cabeca);
    // cabeça "Atuns" dá peixe, mas o nome completo tem "em lata" → conserva (mercearia), não fresco.
    if (g !== GRUPO_OUTROS) return conservaReroteia(g, n);
  }
  return grupoDeTexto(n);
}

// SUBSTANTIVO-CABEÇA do nome (regra GERAL de comparabilidade p/ alternativas): a 1.ª palavra
// significativa do segmento antes do 1.º conector, singularizada. "Tortilhas de Trigo"→tortilha;
// "Pão Ralado com Alho"→pao; "Azeite Virgem Extra"→azeite. Agrupa alternativas sem curar família
// a família: cabeças diferentes = produtos diferentes (tortilha ≠ pão ralado ≠ azeite).
// grafias equivalentes da MESMA cabeça (PT/PT-BR/ES) → uma só forma canónica, p/ não fragmentar
// a comparabilidade ("tortilla"≡"tortilha"). Extensível; só pares que são o MESMO produto.
const CABECA_SINON = {
  tortilla: 'tortilha', espaguete: 'esparguete', macarrao: 'massa',
  yogur: 'iogurte', yogurt: 'iogurte', iogurt: 'iogurte',
  galleta: 'bolacha', biscoito: 'bolacha', aceite: 'azeite', leche: 'leite', queso: 'queijo', pan: 'pao',
};
export function cabecaNome(nome) {
  const n = norm(nome || '');
  if (!n) return null;
  const ante = n.split(/\s(?:de|do|da|dos|das|com|sem|para|em|e|ao|aos|à|tipo|sabor|estilo)\s/)[0].trim();
  const palavras = (ante || n).split(/\s+/).filter((w) => w.length >= 3);
  if (!palavras.length) return null;
  const c = singularizar(palavras[0]);
  return CABECA_SINON[c] || c;
}

// Uma "marca" que é na verdade um TIPO/genérico (Leite, Iogurte, Bolacha, Água…) é DADO ERRADO
// (campo marca mal preenchido na fonte — caso real: OFF com marca='Sauerkraut'). grupoDeNome cai
// num grupo ESPECÍFICO para tipos e em GRUPO_OUTROS para marcas reais (Nestlé, Allseasons,
// Ovomaltine → outros). NÃO apanha genéricos ESTRANGEIROS fora do vocabulário PT/ES (ex.:
// 'Sauerkraut' → outros) — esses precisam da blocklist por rácio do corpus (nome≫marca).
export function marcaEhTipo(marca) {
  const m = norm(marca);
  // só PALAVRA ÚNICA: marcas multi-palavra são marcas ("Pingo Doce" cairia em 'doces' por "doce").
  if (!m || m.includes(' ')) return false;
  const g = grupoDeNome(m);
  return !!(g && g !== GRUPO_OUTROS);
}

// Ordem dos sinais INVERTIDA (decisão do dono, 2026-06-13): NOME antes dos
// food_groups do OFF — coerente com o resolvedor único (o nosso vocabulário e o
// catálogo valem mais que o crowdsourcing do OFF). A ordem antiga (OFF primeiro)
// acumulava exceções-remendo (bebidas-vs-lácteos, bebidas-vs-mercearia) e
// contaminava o ouro: "Patê de Alho" era padaria porque o OFF dizia 'bread';
// "Muesli" era padaria por 'breakfast-cereals' quando a loja diz mercearia.
export function grupoDe({ foodGroups = null, categoria = null, nome = null } = {}) {
  // congelados: a categoria de loja "Congelados" é um sinal FÍSICO inequívoco
  // (batata palitos congelada organiza-se nos congelados) — vence até o nome.
  if (grupoDeTexto(categoria) === 'congelados') return 'congelados';
  // o TIPO do produto manda sobre o corredor onde uma loja o arruma (e sobre o que foi comprado)
  const tipo = grupoPorTipo(nome);
  if (tipo) return tipo;
  const porNome = grupoDeNome(nome);
  if (porNome !== GRUPO_OUTROS) return porNome;
  for (const fg of Array.isArray(foodGroups) ? foodGroups : []) {
    const g = FOOD_GROUPS[String(fg).replace(/^en:/, '')];
    if (g) return g;
  }
  return grupoDeTexto(categoria);
}

// ── TIPO-CONSUMIDOR da lista de compras (PARTILHADO front/back, 2026-06-13) ───
// A lista agrupa pelo "o que a coisa É" (Massa, Pão, Cereais, Conservas + Mercearia
// residual) — lente DISTINTA do grupo-de-loja acima (decisão do dono, 2026-06-12).
// Vivia duplicado no frontend (App.jsx) com vocabulário paralelo ao GRUPOS — a
// revisão técnica achou 3+ cópias (front + back + réplicas inline em testes e2e).
// Agora a DEFINIÇÃO vive aqui e o frontend importa (módulo puro, ver cabeçalho).
export const TIPOS_NOME = [ // regexes sobre norm() (minúsculas, SEM acentos)
  // NOTA: "pasta" sozinho NÃO classifica (ambíguo: pasta de dentes/amendoim/folhada).
  // A massa real vem pelo formato (penne, cannelloni…) ou por "massa"/marca. No
  // DISPLAY, porém, "pasta" é genérico a cortar no tipo massa (ver GEN_RE).
  ['massa', /(^|[^a-z])(massas?|penne|pennette|esparguete|espaguete|macarrao|fusilli|talharim|tagliatel|fettuccin|farfalle|rigaton|lasanha|noodles|gnocchi|nhoque|cuscuz|raviol|tortelin|fideos?|cotovelos?|cotovelinhos?|conchigli|capellini|vermicell|aletria|linguine|pappardel|paccheri|bucatini|cannellon|canelone|orecchiet|ditalini|estrellas)/],
  ['cereais', /(^|[^a-z])(cereais?|muesli|granola|aveia|flocos|cornflake|chocapic|estrelitas)/],
  // família do TOMATE em conserva (dono, 2026-06-13: polpas/passatas/pelati são
  // uma família culinária própria, não "mercearia" nem "conservas" genéricas).
  // 'polpa' SÓ com 'de tomate' (polpa de fruta é outra coisa).
  ['tomate', /(^|[^a-z])(polpa de tomate|passatas?|pelati|tomate pelado|concentrado de tomate|tomate triturado)/],
  ['conservas', /(^|[^a-z])(conserva|enlatad|em lata|pelad[oa])/], // marcador explícito (atum "fresco" fica peixe)
  ['pao', /(^|[^a-z])(pao|paes|tosta|wrap|broa|baguet|croissant|brioche)/],
  // Café, Chá e Infusão (dono, 2026-06-13 — a folha do Auchan virou secção da
  // lista). 'cha' exige fronteira e NÃO seguido de gelado/frio (esses são
  // bebidas prontas); 'chave/salsicha' não casam (fronteira + ).
  ['cafe_cha', /(^|[^a-z])(chas?\b(?! gelad| fri)|teas?\b|cafes?\b|infus|descafeinado|tisana|rooibos|camomila|cidreira|earl grey)/],
];
export function tipoConsumidor(grupo, nome, marca) {
  const s = norm(nome);
  for (const [id, re] of TIPOS_NOME) if (re.test(s)) return id;
  // a MARCA é fabricante de massa ("Pasta Berruto", "Pasta Zara") → massa. Apanha
  // nomes errados/estranhos sem categoria (ex.: "Concchiglioni" com cc duplo).
  if (marca && /(^|[^a-z])(pasta|massa)([^a-z]|$)/.test(norm(marca))) return 'massa';
  if (['frutas', 'carne', 'peixe', 'lacticinios', 'bebidas', 'doces', 'congelados', 'higiene'].includes(grupo)) return grupo;
  if (grupo === 'padaria') return 'pao';        // padaria sem massa/cereais ≈ pão
  if (grupo === 'mercearia') return 'mercearia'; // residual dos secos (arroz, farinha, azeite, sal…)
  return 'outros';
}
// genéricos a CORTAR do nome no display, POR TIPO (lógica do dono: a palavra
// ignorada está associada à categoria — "pasta" corta-se em Massa, fica em
// "Pasta de Dentes"). CONECTORES protegem nomes compostos ("Pão de Forma").
export const GEN_RE = { massa: /^(massas?|pasta)$/, pao: /^(pao|paes)$/, cereais: /^cereais?$/, conservas: /^conservas?$/ };
export const CONECTORES = new Set(['de', 'do', 'da', 'dos', 'das', 'com', 'para', 'e', 'em', 'sem', 'ao']);

// ── SECÇÃO da LISTA/DESPENSA: conjunto FECHADO de 13 (decisão do dono, 2026-06-13)
// O ecrã da lista e da despensa agrupa por estas — pequenas e práticas (percurso da
// loja), em vez da folha do catálogo (que fragmentava). Mapeia o `grupo` (lente de
// loja, já calculado) → secção, com 3 cortes por NOME dentro de carne/mercearia.
// Queijo → 'laticinios' (decisão provisória) já vem de graça (grupoDe põe 'queijo'
// em lacticínios). IDs neutros (a UI traduz as labels) — locale-ready.
export const SECCOES_LISTA = ['frutas', 'carne', 'peixe', 'charcutaria', 'padaria', 'laticinios',
  'congelados', 'mercearia', 'condimentos', 'bebidas', 'doces', 'cafe_cha', 'higiene', 'outros'];
const SECCAO_DE_GRUPO = { frutas: 'frutas', carne: 'carne', peixe: 'peixe', lacticinios: 'laticinios',
  padaria: 'padaria', congelados: 'congelados', bebidas: 'bebidas', doces: 'doces', higiene: 'higiene', limpeza: 'higiene', mercearia: 'mercearia', especiarias: 'condimentos', merenda: 'laticinios' };
const RE_CHARCUTARIA = /(^|[^a-z])(fiambre|presunto|chouric|salsich|salame|salami|pate|mortadela|chistorra|bacon|enchido|fuet|morcela|farinheira|alheira|salpicao|chorizo|salchich|embutido|charcutaria|jamon|lomo)/;
const RE_CONDIMENTOS = /(^|[^a-z])(azeite|olive oil|\boleos?\b|\boil\b|molho|sauce|ketchup|maionese|mayon|mostarda|mustard|vinagre|vinegar|\bsal\b|tempero|especiaria|condimento|caldo|pesto|aderezo|alino|sofrito|\bpimenta\b|oregao|oregano|canela|cominho|curcum|paprica|paprika|colorau|\blouro\b|acafra|\bcravo\b|noz.?moscada|\bcaril\b|\bcurry\b|shoyu|tabasco|piri.?piri|worcest|harissa|chimichurri|sazonad)/;
const RE_CAFE_CHA = /(^|[^a-z])(chas?\b(?! gelad| fri)|teas?\b|cafes?\b|infus|descafeinado|tisana|rooibos|camomila|cidreira|earl grey)/;

// Secção da lista de UM item, a partir do grupo (loja) + nome. Determinístico.
export function seccaoLista(grupo, nome) {
  const s = norm(nome);
  if (grupo === 'carne' && RE_CHARCUTARIA.test(s)) return 'charcutaria';
  // café/chá e condimentos são TIPOS de produto fortes pelo NOME → refinam a mercearia E o catch-all
  // 'outros'/vazio (um "Pimenta"/"Ketchup" mal-resolvido cai em 'outros' e merece a secção certa).
  if (grupo === 'mercearia' || grupo === 'outros' || !grupo) {
    if (RE_CAFE_CHA.test(s)) return 'cafe_cha';
    if (RE_CONDIMENTOS.test(s)) return 'condimentos'; // azeite/molho/sal/especiarias → Molhos, Azeites e Condimentos
    if (grupo === 'mercearia') return 'mercearia';    // resto da mercearia: arroz, massa, conservas, farinha…
  }
  return SECCAO_DE_GRUPO[grupo] || 'outros';           // 'outros' não-condimento fica 'outros' (não vira mercearia)
}
