// Que desenho leva cada item da lista no Início (dono, 2026-12-22: quadros com desenho e nome). Puro.
// O nome decide: a palavra conhecida que vem PRIMEIRO ganha ("Iogurte de morango" é iogurte). As palavras FRACAS
// (corte, embalagem) só contam se não houver outra ("Bife de Frango" é frango). Sem nenhuma → o desenho do corredor.
// Vocabulário de juízo: rever quando a lista trouxer nomes novos (última revisão 2026-12-23, dono: Gustavo).
import { comMemoria } from '../../../backend/src/normaliza/nomesBr.js';
import { grupoDeNome, normAlfa } from '../../../backend/src/normaliza/categoria.js';

const FORTES = [
  // cada produto de que a casa gosta tem o SEU desenho (dono, 2026-12-23: "idealmente não devem se repetir"). Ganham às regras gerais
  // de baixo quando apanham a mesma palavra; teste: desenhos distintos em iconesLista.test.mjs.
  ['toalha', '(papel (de )?|rolos? (de )?)(cozinha|toalha)|papel toalha|toalhas? de papel|rolo multiusos'], ['burrata', 'burratas?( de bufala)?'], ['fermento', 'fermentos?'], ['cotonete', 'cotonetes?'], ['filme', '(filme|pelicula) (plastic[oa]|aderente)'], ['aguasanitaria', 'agua sanitaria|lixivias?'], ['bifefrango', 'bifes? de frango'], ['paonozes', 'pao com nozes'], ['leiteproteina', 'leite com proteinas?'], ['iogurtegrego', '(iogurte )?oikos'], ['papelaluminio', '(papel|folha|rolo) (de )?aluminio'], ['papelassar', 'papel (de )?(vegetal|manteiga|para assar|para forno|forno)'], ['requeijao', 'queijos? brancos?|requeij(ao|oes)'], ['ricota', '(queijo )?ricota'], ['abobrinha', 'abobrinhas?|curgetes?|courgettes?'], ['paodeus', 'pa(o|es) de deus'], ['figoseco', 'figos? secos?'], ['goiabada', 'goiabadas?'], ['passata', 'passata( de tomate)?'],
  ['farinharosca', 'farinha de rosca|pao ralado'], ['salmaodef', 'salmao (defumado|fumado)'], ['truta', 'trutas?'], ['cebolaseca', 'cebolas? (desidratadas?|granuladas?|em po)'], ['massaalho', 'massa de alho'], ['aveiaflocos', 'aveia em flocos|flocos de aveia'], ['azeitespray', '(azeite|oleo)( \\w+)* spray'], ['tigre', 'cereais frosties|frosties|sucrilhos'], ['cereaisintegrais', 'cereais integra(l|is)'], ['inox', '(limpa|limpador|creme|limpeza)( \\w+)* inox'], ['piso', '(limpa|limpador|lava|detergente)( \\w+)* (pisos?|soalhos?|madeiras?|pavimentos?)|limpa chao'], ['leitemerenda', 'leites? (da |de |para )?merenda'], ['chocolatepo', '(chocolate|cacau)( magro| puro)? em po|chocolate soluvel|cacau puro'], ['farinhalinhaca', 'farinha de linhaca|linhaca moida'], ['farinhaamendoa', 'farinha de amendoas?'], ['musli', 'granola|muesli|musli'], ['maizena', 'maizena|amido de milho'], ['mandioca', '(farinha de )?mandioca'], ['aveiafarelo', 'farelos?( de aveia)?'], ['alhoseco', 'alhos? (desidratado|granulado|em po)'], ['pratomassa', 'massas?$'], ['tamara', 'frutas? secas?'], ['carne', 'pernil( de porco)?|cordeiro|borrego|cabrito'], ['pote', 'banha'], ['paoproteico', 'pao forma proteico'], ['penne', 'massa (penne|fusilli|paccheri|eliche)|massa cotovelos'], ['espaguete', 'massa (spaghetti|esparguete|espaguete|udon|bucatini)'], ['mucarela', 'queijo para sand\\w+'],
  ['paohamb', 'pa(o|es) (de |para )?hamburg\\w+'], ['paoleite', 'pa(o|es) (de )?(leite|hot dog|cachorro( quente)?|bicos? de pato)|bicos? de pato|pa(o|es) para cachorro( quente)?'], ['paoproteico', 'pao (de forma )?proteico'],
  ['paorustico', 'pa(o|es) (com nozes|rustico|alentejano|mafra|caseiro|da avo|saloio)'], ['tortilha', 'tortilhas?|tortillas?|wraps?|tacos?|taco shells?'], ['panqueca', 'crepes?|panquecas?|waffles?'],
  ['painchoc', 'pain au chocolat|napolitanas?( de chocolate)?|croissants? (folhado )?(de|com) chocolate'], ['caracol', 'caracol|caracois'], ['empada', 'empadas?|empadinhas?|empadao|quiches?|folhado misto'],
  ['panetone', '(mini )?(panetones?|panettones?|pandoros?|muffins?|cupcakes?)'], ['farinha', 'farinhas?|fermento|amido|tapioca|polvilho|maizena|fecula'], ['acucar', 'acucar'], ['muesli', 'muesli|granola'],
  ['cereais', 'cereais|special flakes|corn ?flakes|nestum|flocos com farelo'], ['moida', 'carnes? (moidas?|picadas?)|preparado de carne|almondegas?'],
  ['porco', '(lombinhos?|lombo|costel\\w+|entrecosto|barriga|pa|joelho|bifes?|bifanas?|rojoes|carne|secretos|plumas) (de |do )?porco|bifanas?|rojoes|leitao'],
  ['peito', 'peitos? (de )?frango|bifes? (de |do )?(peito de )?frango|frango empanado|nuggets?( de frango)?'], ['lombinhos', 'lombinhos? (de )?frango|lombinhos? (de )?peru'],
  ['peru', '(peitos?|pernas?|coxas?|bifes?) (de )?peru|peru'], ['iogurtegrego', 'iogurtes? gregos?'],
  ['skyrfruta', '(iogurtes? )?(skyr|liquido)?( de| com| gregos?( de| com)?)? ?(morangos?|mirtilos?|framboesas?|pessego|frutas?|abacaxi e coco|frutos vermelhos)(?= iogurte)|(iogurtes? )?skyr (de |com )?(morangos?|mirtilos?|framboesas?|pessego|frutas?|coco|abacaxi)|iogurtes? (de|com) (morangos?|frutas?|pedacos)'],
  ['skyr', '(iogurtes? )?skyr'], ['achocolatado', 'achocolatados?|leite (achocolatado|com chocolate|com cacau|com aroma a chocolate)'], ['natas', 'creme de leite( fresco)?|natas?( para)?( culinaria)?'],
  ['potecreme', 'creme (fraiche|azedo)|creme acido'], ['leitecoco', 'leite de coco|agua de coco'],
  ['mucarela', '(queijo )?(mucarelas?|mozz?arell?as?|muss?arelas?)( fatiada| light| ralada| magra| para pizza)?|queijo (para sanduiches?|fatiado|em fatias)'], ['parmesao', '(queijo )?(parmesao|parmigiano|grana padano|pecorino)'],
  ['bombom', 'bombo(m|ns)|bombon|trufas?|ferrero'], ['barra', 'barr(a|as|ita|itas) (de |com )?\\w+|barritas?'], ['alfajor', 'alfajor(es)?|bolachas? recheadas?'],
  ['bolacha', 'biscoitos? de aveia|bolachas? (digestive|maria|francesa)|digestive|bolachas?'], ['cracker', '(bolachas? )?cream crackers?|crackers?|(bolachas? )?marinheiras?|bolachas? de agua e sal'], ['azeite', 'azeites?'], ['oleo', 'oleos?'],
  ['ketchup', 'ketchup'], ['mostarda', 'mostardas?'], ['vinagre', 'vinagres?'], ['xampu', 'xampus?|shampoo|champo'], ['condicionador', 'condicionador|amaciador de cabelo|mascara capilar'],
  ['gelbanho', '(gel|espuma) (de )?banho'], ['protetor', 'creme solar|leite de protecao solar|(filtro|protetor|protector) solar'], ['desodorante', 'desodorizante|desodorante|roll on'],
  ['limpeza', '(creme|gel|limpador|limpa) (de )?(limpeza|cozinha|chao)|lava tudo|creme de limpeza'], ['sanitario', 'gel sanitario|detergente (wc|sanitario)|limpa sanitas?|bloco sanitario|tira nodoas wc'],
  ['borrifador', 'vinagre( de)? limpeza'], ['janela', 'limpa vidros?|limpador de vidros( multiusos)?'], ['pastilha', '((capsulas?|pastilhas?|sal|detergente em pastilhas) (de |da |para )?)(a )?(maquina|louca)( de lavar)?( louca)?'],
  ['brilho', 'abrilhantador'], ['roupa', 'detergente (para |de )?roupa|sabao( em po| liquido)?( para)?( maquina de lavar)? roupa|capsulas? (de |para )?roupa'], ['amaciante', 'amaciante|amaciador'],
  ['esfregao', 'esfregona|mopas?|rodo|recarga mopa'], ['luva', 'luvas'], ['pano', 'panos?|paninhos?'], ['caqui', 'caquis?|diospiros?'], ['beterraba', 'beterrabas?'], ['rabanete', 'rabanetes?|nabos?'],
  ['aspargo', 'aspargos?|espargos?'], ['legumes', 'mistura de (legumes|vegetais)|macedo[ei]?nia de (legumes|vegetais)|macedo[ei]?nia|legumes|mix para refogados?'], ['sementes', 'sementes?( de \\w+)?|chia|linhaca|quinoa'],
  ['canela', 'canela'], ['cominho', 'cominhos?'], ['nozmoscada', 'noz moscada'], ['pimenta', 'pimenta'], ['oregano', 'oregan?os?'], ['louro', 'louro|folhas? de louro'], ['curcuma', 'curcuma|acafrao da india'], ['potecreme', 'maioneses?'], ['tempero', 'temperos?|pimenta (preta|branca|do reino|em grao)|paprica|colorau|acafrao|curcuma|cominhos?|noz moscada|caril|curry|especiarias?'], ['marmelada', 'marmeladas?|goiabadas?'],
  ['doceleite', 'doce de leite'], ['erva', 'tomilho|manjericao|coentros?|salsa|hortela|alecrim|oregaos?|ervas?|cebolinhas?|louro|aipo|alho poro|alho frances'], ['espinafre', 'espinafres?'],
  ['couve', 'couves?( de bruxelas| coracao)?|repolhos?|acelgas?|alfaces?'], ['filete', '(filetes?|lombos?|postas?|medalhoes|bifes?) (de )?(salmao|atum)|salmao( defumado| fumado)?'],
  ['lataatum', 'atum( em \\w+| ao \\w+)?|sardinhas? (em|enlatada)|cavalas?( em)?|anchovas?|filetes? de (cavala|anchovas?|sardinha)|pate'], ['bacalhau', 'bacalhau'], ['avela', 'avelas?'], ['noz', 'nozes|noz|miolo de noz'],
  ['amendoa', '(miolo de )?amendoas?|pistac\\w+'], ['castanha', 'castanhas?( do para| do brasil)?'], ['caju', '(castanhas? de )?cajus?'], ['damascoseco', '(damascos?|alperces?) (secos?|desidratados?)'],
  ['damasco', 'damascos?|alperces?'], ['ameixaseca', 'ameixas? (secas?|desidratadas?)'], ['ameixa', 'ameixas?'], ['nectarina', 'nectarinas?'], ['figo', 'figos?'], ['mamao', 'mamao|papaias?'], ['guardanapo', 'guardanapos?'],
  ['lencos', 'lencos?( de bolso| de papel| umedecidos)?|toalhitas?'], ['salame', 'salame|pepperoni|chouricos?|paio|alheiras?|linguicas?'], ['mortadela', 'mortadelas?'],
  ['fiambre', 'presunto cozido|presunto$|fiambres?|peito de peru fatiado|pastrami'], ['feijaolata', 'feijao( preto)? (em lata|de lata|enlatado|cozido)( em lata)?'], ['grao', 'grao de bico'], ['lentilha', 'lentilhas?'], ['ervilha', 'ervilhas?|tremocos?|edamame|favas?'], ['batatadoce', 'batatas? doces?'],
  ['fritas', 'batatas? (palitos?|congeladas?)'], ['mirtilo', 'mirtilos?'], ['framboesa', 'framboesas?|amoras?'],
  ['capsula', '(cafe )?(descafeinado )?(em )?capsulas?( de cafe)?|cafe (descafeinado )?em capsulas?( descafeinado)?|cafe \\w+ capsulas?'], ['xicara', 'cafe (soluvel|instantaneo|descafeinado)( descafeinado| soluvel)?|cevada'],
  ['filtro', 'filtros?( de| para)? cafe'], ['infusao', 'infusa?o?(oes)?( de)?|camomila|cha (preto|earl grey|english)'], ['picles', 'pickles|picles|pepinos? agridoces?'],
  ['frascoconserva', 'palmitos?|alcachofras?( em oleo)?|pimento\\w* (assados|em conserva)|conservas?'], ['milho', 'milho( doce)?'], ['toranja', 'toranjas?'], ['clementina', 'clementinas?|tangerinas?|mandarinas?'],
  ['lima', 'limas?'], ['espumante', 'espumantes?|champanhe|prosecco|cava'], ['tamara', 'tamaras?'], ['gelo', 'gelo|cubos de gelo'], ['aguagas', 'agua com gas|agua gaseificada|agua tonica'], ['refrigerante', 'refrigerantes?'],
  ['clara', 'claras?( de ovo)?|ovo liquido'], ['espaguete', 'espaguetes?|esparguete|spaghetti|linguine|bucatini|udon|massa chinesa'], ['gnocchi', 'gnocchi|nhoques?'],
  ['ravioli', 'raviolis?|tortell\\w+|cappelletti|girasoli|massa recheada'], ['penne', 'penne|macarrao|macarrone|maccheroni|cotovelos|fusilli|paccheri|massa (cotovelos|lacos)'], ['cherry', 'tomates? (cherry|cereja)'],
  ['couveflor', 'couve ?flor'], ['pastadente', '(pasta|creme|gel) (de |dental|dentifric)dentes?|(pasta|gel) dent\\w*|dentifric\\w*'], ['fiodental', 'fio dent\\w*|fio (de )?dentes?|escovas? interdenta\\w+'],
  ['caderno', 'cadernos?|blocos? de notas'], ['cao', 'sacos? higienicos?( para caes)?|saquinhos?$'], ['tofu', 'tofu|seitan|tempeh'], ['pipoca', 'pipocas?'],
  // compostos cuja 1.ª palavra enganava
  ['potequeijo', '(queijo )?(creme )?(cottage|ricota|requeij(ao|oes)|mascarpone|quark)|queijo creme'], // o que vem em pote e se come de colher (dono, 2026-12-23: o cottage não é uma fatia de queijo)
  ['bolasqueijo', '(queijo )?(mini )?(mucarelas?|mozz?arell?as?|muss?arelas?) (d[ei] bufala|bufala|fresca|em bola)|(queijo )?mini (mucarelas?|mozz?arell?as?|muss?arelas?)|(queijo )?burratas?'], // a muçarela que vem em bolas, na água (dono, 2026-12-23)
  ['fritas', 'batatas? (frita|palha|chips)|fritas'], ['garrafa', 'leite de coco|agua de coco'], ['leite', 'creme (fraiche|azedo)|leite condensado|creme de leite|natas?|bebida (de|vegetal)|leite em po'],
  ['conserva', '(polpa|molho|concentrado|extrato|passata|pasta) de tomate|passata|tomate pelad|pelati|milho doce|palmito|ervilhas?|conservas?|pickles|picles'],
  ['amendoim', '(manteiga|pasta|creme) de amendoim|amendoi(m|ns)'], ['cenoura', 'cenouras?'], ['escova', 'escovas? interdenta\\w+|(pasta|escova|creme|gel|fio) (de |dental|dentifric)dentes?|escovas? de dentes?|(pasta|gel) dent\\w*|fio dent\\w*|dentifric\\w*|colutorio|enxaguante'],
  ['papel', 'papel higienic\\w*|papel( de)? cozinha|rolos? (de )?(papel|cozinha)|toalhas? de papel|papel absorvente'], ['lenco', 'guardanapos?|lencos?|toalhitas?|papel'],
  ['lixo', 'sacos? (do |de |p |para )?lixo'], ['sacola', 'sacos?|saquinhos?|sacolas?'], ['osso', 'racao|(comida|biscoitos?|petiscos?|snacks?)( dentarios?)? (para|de|do) (caes|cao|cachorros?|gatos?)|(mini )?(sticks?|snacks?) denta(l|is|rios?)'],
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
const DO_GRUPO = { frutas: 'salada', carne: 'carne', peixe: 'peixe', laticinios: 'leite', lacticinios: 'leite', padaria: 'pao', mercearia: 'pote', especiarias: 'tempero', merenda: 'leitemerenda', bebidas: 'garrafa', doces: 'biscoito', congelados: 'conserva', higiene: 'frasco', limpeza: 'frasco' };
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
const icone = comMemoria((chave) => {
  const [nome, grupo] = chave.split('\n');
  const n = normAlfa(nome).replace(/\s+/g, ' ').trim();
  return primeira(F, n) || primeira(W, n) || DO_GRUPO[grupo && grupo !== 'outros' ? grupo : grupoDeNome(nome)] || 'sacola';
});
export const iconeDaLista = (nome, grupo) => icone(`${String(nome || '').replace(/\n/g, ' ')}\n${grupo || ''}`); // com memória: a tela pede-os a cada toque

// Cor do quadro = seção do mercado (dono, 2026-12-22). Letras e desenho são brancos: contraste ≥ 4,5 (há teste).
export const COR_SECAO = { frutas: '#3f7a3f', carne: '#b03636', peixe: '#1d6f8a', padaria: '#a3541f', lacticinios: '#3567b0', congelados: '#5a55b0',
  mercearia: '#84660f', especiarias: '#646c00', merenda: '#a8481f', bebidas: '#87409a', doces: '#b83a78', higiene: '#46647e', limpeza: '#0f766b', pet: '#6b4f3a', outros: '#626b5a' };
export const corDaSecao = (grupo) => COR_SECAO[grupo === 'laticinios' ? 'lacticinios' : grupo] || COR_SECAO.outros;
