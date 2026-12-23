// Que desenho leva cada item da lista no Início (dono, 2026-12-22: quadros com desenho e nome). Puro.
// O nome decide: a palavra conhecida que vem PRIMEIRO ganha ("Iogurte de morango" é iogurte). As palavras FRACAS
// (corte, embalagem) só contam se não houver outra ("Bife de Frango" é frango). Sem nenhuma → o desenho do corredor.
// Vocabulário de juízo: rever quando a lista trouxer nomes novos (última revisão 2026-12-22, dono: Gustavo).
import { grupoDeNome, normAlfa } from '../../../backend/src/normaliza/categoria.js';

const FORTES = [
  // compostos cuja 1.ª palavra enganava
  ['potequeijo', '(queijo )?(creme )?(cottage|ricota|requeij(ao|oes)|mascarpone|quark)|queijo creme'], // o que vem em pote e se come de colher (dono, 2026-12-23: o cottage não é uma fatia de queijo)
  ['bolasqueijo', '(queijo )?(mini )?(mucarelas?|mozz?arell?as?|muss?arelas?) (d[ei] bufala|bufala|fresca|em bola)|(queijo )?mini (mucarelas?|mozz?arell?as?|muss?arelas?)|(queijo )?burratas?'], // a muçarela que vem em bolas, na água (dono, 2026-12-23)
  ['fritas', 'batatas? (frita|palha|chips)|fritas'], ['garrafa', 'leite de coco|agua de coco'], ['leite', 'creme (fraiche|azedo)|leite condensado|creme de leite|natas?|bebida (de|vegetal)|leite em po'],
  ['conserva', '(polpa|molho|concentrado|extrato|passata|pasta) de tomate|passata|tomate pelad|pelati|milho doce|palmito|ervilhas?|conservas?|pickles|picles'],
  ['amendoim', '(manteiga|pasta|creme) de amendoim|amendoi(m|ns)'], ['cenoura', 'cenouras?'], ['escova', '(mini )?stick dental|escovas? interdenta\\w+|(pasta|escova|creme|gel|fio) (de |dental|dentifric)dentes?|escovas? de dentes?|(pasta|gel) dent\\w*|fio dent\\w*|dentifric\\w*|colutorio|enxaguante'],
  ['papel', 'papel higienic\\w*|papel( de)? cozinha|rolos? (de )?(papel|cozinha)|toalhas? de papel|papel absorvente'], ['lenco', 'guardanapos?|lencos?|toalhitas?|papel'],
  ['lixo', 'sacos? (do |de |p |para )?lixo'], ['sacola', 'sacos?|saquinhos?|sacolas?'], ['osso', 'racao|(comida|biscoitos?|snacks?) (para|de|do) (caes|cao|cachorros?|gatos?)'],
  ['frasco', 'xampus?|locao|serum|cotonetes?|discos de algodao|shampoo|champo|amaciador|condicionador|(gel|espuma) (de )?(banho|barbear)|sabonete liquido'], ['creme', 'creme solar|leite de protecao solar|roll on|creme (de )?(barbear|hidratante|maos|corporal)|(filtro|protetor|protector) solar|hidratante|desodorizante|desodorante'],
  ['detergente', '(capsulas?|pastilhas?|sal) (de |da |para )?maquina|(creme|gel) de limpeza|gel sanitario|percarbonato|detergentes?|lava (roupa|louca|loica|tudo)\\w*|sabao|amaciante|abrilhantador|lixivia|agua sanitaria|desinfetante|tira nodoas|limpa \\w+|vinagre( de)? limpeza'], ['spray', 'sprays?|ambientador|inseticida|insecticida|multiusos?'],
  ['esponja', 'luvas|esponjas?|esfreg\\w+|panos?|paninhos?'], ['vassoura', 'vassouras?|rodo|esfregona'], ['sabonete', 'sabonetes?'], ['fralda', 'fraldas?'], ['lampada', 'velas?|lampadas?'], ['pilha', 'pilhas?|baterias?'],
  ['remedio', 'ligaduras?|curativos?|comprimidos?|paracetamol|ibuprofeno|vitaminas?|remedios?|suplementos?'], ['flor', 'flores|flor|plantas?'],
  ['lapis', 'cadernos?|lapis|apara lapis|borrachas?|pinceis|fita corretora'], ['martelo', 'ferramentas?|brocas?|chaves|canivete'],
  // frutas e legumes
  ['banana', 'bananas?'], ['maca', 'macas?'], ['pera', 'peras?|figos?'], ['pessego', 'caquis?|anonas?|pitayas?|pessegos?|nectarinas?|damascos?|alperces?|ameixas?'], ['laranja', 'laranjas?|tangerinas?|clementinas?|toranjas?'],
  ['limao', 'limao|limoes|limas?'], ['uva', 'sultanas?|uvas?|mirtilos?|amoras?|framboesas?|passas'], ['morango', 'morangos?|frutos vermelhos'], ['cereja', 'cerejas?|ginjas?'], ['melancia', 'melancias?'], ['melao', 'melao|meloes|meloas?'],
  ['abacaxi', 'abacaxis?|ananas'], ['manga', 'mangas?|papaias?|mamao|maracujas?'], ['kiwi', 'kiwis?'], ['abacate', 'abacates?|guacamole'], ['coco', 'cocos?'], ['azeitona', 'azeitonas?|tamaras?'],
  ['tomate', 'tomates?'], ['batata', 'batatas?|mandioca|inhame'], ['cebola', 'cebolas?|chalotas?|cebolinhas?'], ['alho', 'alhos?|gengibre'], ['pepino', 'pepinos?|abobrinhas?|curgetes?|courgettes?'], ['berinjela', 'berinjelas?|beringelas?'],
  ['pimentao', 'pimentao|pimentoes|pimentos?'], ['abobora', 'aboboras?'], ['milho', 'milho|pipocas?'], ['brocolis', 'brocol\\w+|brocul\\w+|couve ?flor'], ['cogumelo', 'cogumelos?|champignons?'],
  ['folha', 'alfaces?|couves?|espinafres?|rucula|repolhos?|agriao|agrioes|acelgas?|coentros?|salsa|manjericao|hortela|alho frances|alho poro|aipo|ervas?|tomilho|oregaos?|louro|alecrim'], ['salada', 'saladas?|legumes|verduras|vegetais|hortalicas'],
  // padaria e doces
  ['paoforma', 'pa(o|es) (de )?(forma|integral|brioche)|torradas?|tostas?'], ['hamburguer', 'pa(o|es) (de |para )?hamburg\\w+|hamburg\\w+'], ['baguete', 'baguetes?|baguettes?|cacete'], ['croissant', 'croissants?|folhados?'], ['pao', 'crepes?|panquecas?|tacos?|pao|paes|broas?|wraps?|tortilhas?|tortillas?'],
  ['pizza', 'pinsas?|pizzas?'], ['bolo', 'bolos?|tartes?|tortas?|panetones?|panettones?|muffins?|sobremesas?|pudi(m|ns)|gelatinas?'], ['biscoito', 'biscoitos?|bolachas?|cookies?|crackers?'], ['chocolate', 'pain au chocolat|brownies?|bombon|milka|torrao|chocolates?|cacau|nesquik|bombo(m|ns)|nutella'],
  ['sorvete', 'magnum|sorvetes?|gelados?|picoles?'], ['bala', 'balas?|gomas|rebucados?|pastilhas'], ['mel', 'mel'], ['pote', 'geleias?|compotas?|doce (extra )?de|marmeladas?|goiabadas?|maioneses?|pestos?|humm?us|tahin\\w*|creme de avelas?|especiarias'],
  // laticínios e ovos
  ['iogurte', 'sobremesas? lacteas?|iogurtes?|skyr|skier|skir|oikos|yogurte?s?'], ['garrafaleite', 'kefir|milk ?shake|shakes?'], ['queijo', 'mucarelas?|queijos?|mozz?arell?as?|muss?arelas?|requeij\\w+|ricota|parmesao|cheddar|gouda|cottage|emmental|gorgonzola|feta|brie|mascarpone|burrata'],
  ['manteiga', 'manteigas?|margarinas?|banha'], ['ovos', 'ovos?|eggs?|claras?|gemas?'], ['leite', 'leites?'],
  // carne e peixe
  ['camarao', 'camar\\w+|gambas?|marisco|lulas?|polvo|mexilh\\w+|ameijoas?'], ['peixe', 'biqueir\\w+|filetes? de (peixe|panga)|peixes?|salmao|bacalhau|atum|sardinhas?|cavalas?|pescada|dourada|robalo|tilapia|trutas?|anchovas?|sushi|delicias do mar'],
  ['frango', 'frangos?|galinhas?|perus?|patos?|sobrecoxas?|nuggets'], ['bacon', 'bacon|toucinho|pancetta'], ['salsicha', 'pepperoni|paio|salsichas?|linguicas?|chouricos?|chorizos?|alheiras?|salames?|salpicao'], ['presunto', 'presuntos?|fiambres?|mortadela|pernil'],
  // mercearia e bebidas
  ['sal', 'sal|pimenta (preta|branca|do reino|moida)|temperos?|caldos?|colorau|cominhos?|canela|curry|noz moscada|curcuma|acafrao|paprica|sesamo|chia|linhaca'], ['pimenta', 'pimentas?|piri ?piri|malaguetas?'],
  ['massa', 'tortell\\w+|raviolis?|maccheroni|cappelletti|massas?|esparguetes?|espaguetes?|macarrao|penne|fusilli|spaghetti|lasanhas?|talharim|tagliatell\\w+|cannelloni|cotovelos|conchigl\w+|concchigl\w+|aletria|nhoques?|gnocch\\w+|noodles?|pasta'], ['arroz', 'arroz|risott?os?|rice|cuscuz|couscous'],
  ['feijao', 'feij\\w+|grao de bico|lentilhas?|favas?|tremocos?'], ['trigo', 'mistura para panquecas|flakes|tapioca|farinhas?|aveia|farelos?|cerea(l|is)|granolas?|muesli|musli|quinoa|flocos|trigo|amido|maizena|corn ?flakes|centeio|fermentos?'],
  ['noz', 'nozes|noz|amendoas?|castanhas?|cajus?|avelas?|pistach\\w+|frutos secos|pinhoes'], ['natural', 'tofu|seitan|tempeh|soja'], ['sopa', 'sopas?|cremes? de legumes'], ['garrafa', 'azeites?|oleos?|vinagres?|ketchup|mostardas?|molhos?|shoyu'],
  ['cafe', 'cafes?|descafeinado|cappuccino'], ['cha', 'chas?|infuso\\w+|infusao|camomila|tea'], ['suco', 'sucos?|sumos?|nectar(es)?|limonada|ice ?tea'], ['lata', 'cola zero|refrigerantes?|refris?|coca ?colas?|pepsi|guarana|fanta|sprite|energetico'],
  ['agua', 'aguas?|gelo'], ['cerveja', 'cervejas?'], ['vinho', 'aperitivo bianco|brandy|vinhos?|espumantes?|champanhe|licor(es)?|whisky|vodka|gin|rum|cachaca'], ['sacola', 'acucar(es)?'], ['sanduiche', 'sanduiches?|sandes'], ['laranja', 'frutas?'],
];
const FRACAS = [['bife', 'leitao|vitelao|pastrami|barriga|carnes?|bifes?|vaca|bovin\\w+|novilho|vitela|lomb\\w+|picanha|maminha|fraldinha|alcatra|porco|entrecosto|costel\\w+|cordeiro|borrego|picada|moida|vazia'], ['frango', 'peitos?|coxas?|asas?'], ['conserva', 'latas?'], ['garrafa', 'garrafas?']];
const DO_GRUPO = { frutas: 'salada', carne: 'carne', peixe: 'peixe', laticinios: 'leite', lacticinios: 'leite', padaria: 'pao', mercearia: 'pote', bebidas: 'garrafa', doces: 'biscoito', congelados: 'conserva', higiene: 'frasco' };
const compila = (l) => l.map(([k, r]) => [k, new RegExp(`(?:^| )(?:${r})(?= |$)`)]);
const F = compila(FORTES); const W = compila(FRACAS);
function primeira(regras, n) {
  let melhor = null;
  for (const [k, r] of regras) {
    const m = r.exec(n);
    if (m && (!melhor || m.index < melhor.i || (m.index === melhor.i && m[0].length > melhor.t))) melhor = { k, i: m.index, t: m[0].length };
  }
  return melhor?.k;
}
export function iconeDaLista(nome, grupo) {
  const n = normAlfa(nome).replace(/\s+/g, ' ').trim();
  return primeira(F, n) || primeira(W, n) || DO_GRUPO[grupo && grupo !== 'outros' ? grupo : grupoDeNome(nome)] || 'sacola';
}

// Cor do quadro = seção do mercado (dono, 2026-12-22). Letras e desenho são brancos: contraste ≥ 4,5 (há teste).
export const COR_SECAO = { frutas: '#3f7a3f', carne: '#b03636', peixe: '#1d6f8a', padaria: '#a3541f', lacticinios: '#3567b0', congelados: '#5a55b0',
  mercearia: '#84660f', bebidas: '#87409a', doces: '#b83a78', higiene: '#0f766b', outros: '#626b5a' };
export const corDaSecao = (grupo) => COR_SECAO[grupo === 'laticinios' ? 'lacticinios' : grupo] || COR_SECAO.outros;
