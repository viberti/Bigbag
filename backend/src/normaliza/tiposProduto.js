// TIPO DE PRODUTO → SECÇÃO (dono, 2026-12-16): "classifica o produto em si, não o que foi comprado".
// "Creme dental" fica em higiene seja Sensodyne, de 180 g ou da marca da loja. Casa o INÍCIO do nome
// (o que a coisa é), no singular, sem acentos, sem "de/do/da", números nem "mini"; ganha a frase mais
// LONGA ("leite coco" vence "leite"). Vence a categoria da loja e o histórico de compras.
// Higiene e beleza já têm as suas frases em RE_HIGIENE (categoria.js); aqui só o que lá falta.
// Só entram TIPOS, nunca marcas nem artigos (exceto marca que virou nome do tipo: Nutella, Nestum).
// Tabela de juízo humano, feita a partir dos 807 produtos já comprados. Revisão: 2026-12-16, dono.
// Convenções: fruta seca, frutos secos, sementes e especiarias = mercearia · compotas/mel = doces ·
// pastelaria individual e salgados de balcão = padaria, bolos e tartes = doces · gelados = congelados ·
// "atum" sozinho é o de lata; fresco só quando o nome o diz ("bife de atum", "atum fresco").
export const TIPOS_PRODUTO = {
  frutas: `fruta, legume, vegetal, verdura, hortaliça, salada, alface, rúcula, agrião, espinafre, espinhafre, couve, brócolo,
    repolho, acelga, grelo, nabo, nabiça, rabanete, beterraba, cenoura, batata, batata doce, inhame, mandioca, aipo, funcho, abóbora,
    curgete, espiral curgete, pepino, pimento, pimentão, beringela, tomate, cebola, cebolinho, cebolinha, alho, alho francês, cogumelo,
    espargo, alcachofra, quiabo, chuchu, feijão verde, vagem, rebento, salsa, coentro, hortelã, manjericão, gengibre,
    mistura brócolo, mix fruta, mistura fruta, fruto vermelho, mix fruto vermelho, abacate, ananás, banana, laranja, tangerina, clementina,
    mandarina, toranja, limão, lima, maçã, pera, kiwi, manga, papaia, mamão, maracujá, morango, mirtilo, framboesa, amora, groselha, cereja,
    uva, ameixa, alperce, damasco, pêssego, nectarina, figo, romã, melão, meloa, melancia, dióspiro, caqui, pitaya, lichia, goiaba, nêspera,
    marmelo, coco`,
  carne: `carne, talho, bife, alcatra, picanha, maminha, fraldinha, hambúrguer, lombo, lombinho, bovino, novilho, vitela, vitelão, porco,
    rojão, rojões, pernil, entrecosto, costela, costeleta, febra, frango, peru, pato, borrego, cordeiro, cabrito, coelho, fígado, moela, peito,
    coxa, sobrecoxa, perna, asa, espetada, almôndega, escalope, preparado carne, bacon, presunto, fiambre, salsicha, linguiça, chouriço,
    alheira, morcela, farinheira, salame, salpicão, mortadela, pepperoni, pastrami, paio, foie gras, bloco foie, patê,
    filete frango, filete peru, filete porco, medalhão porco, medalhão vitela, medalhão novilho, medalhão peru`,
  peixe: `peixe, bacalhau, salmão, truta, dourada, robalo, sardinha, cavala, pescada, panga, carapau, polvo, lula, camarão, gamba,
    marisco, mexilhão, amêijoa, biqueirão, tilápia, linguado, solha, tamboril, corvina, filete, filé, posta, medalhão, atum fresco`,
  lacticinios: `leite, bebida láctea, iogurte, skyr, kefir, queijo, mozzarella, mozarela, burrata, ricota, ricotta, requeijão, cottage,
    parmesão, gorgonzola, gouda, manteiga, margarina, nata, creme leite, creme fresco, ovo, clara, gema, sobremesa láctea`,
  padaria: `pão, broa, baguete, croissant, brioche, papo seco, carcaça, tosta, wrap, tortilha, tortilla, focaccia, ciabatta, bagel,
    pain chocolat, pain au chocolat, enfarinhado, enfarinado, pãozinho, bolo caco, bolo bacalhau, pastel bacalhau, rissol, croquete, chamuça, napolitana, merenda, caracol, crepe, pinsa, empada, coxinha, folhado`,
  congelados: `gelo, cubo gelo, gelado, sorvete, magnum, douradinho, pizza, macedónia, macedoina, mistura legume, salteado, espinafre picado, espinafre porção,
    espinafre em porção, espinafre em porções, batata palito, batata cubo, batata airfryer, batata pré frita`,
  bebidas: `água, sumo, refrigerante, cola, coca cola, guaraná, limonada, lima limão, cerveja, vinho, espumante, champanhe, brandy,
    whisky, gin, vodka, rum, licor, sidra, sangria, vermute, martini, aperitivo bianco, néctar, ice tea, chá gelado, chá frio, bebida`,
  mercearia: `arroz, massa, esparguete, spaghetti, espaguete, macarrão, fusilli, penne, tagliatelle, tortelloni, tortellini, tortello,
    gran tortello, ravioli, raviolis, girasol, gnocchi, nhoque, noodle, lasanha, cuscuz, aletria, farinha, açúcar, adoçante, sal, pimenta,
    especiaria, tempero, canela, orégão, oregano, tomilho, alecrim, louro, noz moscada, pimentão doce, pimentão picante, pimentão em pó, páprica, colorau,
    curcuma, açafrão, caril, cominho, azeite, óleo, vinagre, molho, ketchup, maionese, mostarda, banha, polpa, passata, extrato tomate,
    concentrado tomate, tomate pelado, tomate triturado, tomate para pizza, tomate pizza, tomate frito, tomate pelati, feijão, grão, lentilha, azeitona, pickle, picle, palmito,
    malagueta, conserva, atum, anchova, filete anchova, patê atum, patê sardinha, milho, cereal, cereais, granola, muesli, aveia, floco, farelo, farel,
    special flake, nestum, cerelac, far milho, fermento, levedura, amido, maizena, mistura para panqueca, mistura para bolo, pão ralado, café,
    cápsula, filtro café, chá, infusão, descafeinado, sopa, creme couve, creme legume, creme abóbora, creme cenoura, creme espinafre, caldo, tofu, quinoa,
    semente, coentro grão, coentro em grão, tablete caldo, suplemento alimentar, chia, linhaça, sésamo, noz, miolo noz, miolo amêndoa, amêndoa, amendoim, caju, avelã, pistácio, castanha brasil, castanha caju,
    castanha pará, pinhão, fruto seco, sultana, passa, uva passa, tâmara, ameixa sem caroço, leite coco, leite condensado, leite evaporado,
    leite em pó, coco ralado, confit cebola, manteiga amendoim, pasta amendoim, carne soja, coração alcachofra`,
  doces: `chocolate, tablete, bombom, bombon, trufa, bolacha, biscoito, cookie, bolo, torta, tarte, pastel nata, pastéis nata, queque, muffin, donut,
    panettone, macarron, macaron, cantuccini, petit gateau, goma, gomo, rebuçado, caramelo, pastilha, chiclete, mel, compota, doce, geleia,
    marmelada, goiabada, cacau, granulado, drageia, torrão, snack, batata frita, batata palha, pipoca, cracker, miniatura, delícia maçã,
    mousse, sobremesa, creme barrar, arroz doce, creme para barrar, creme avelã, creme cacau, nutella, barra cereal, barrita, chips, ovo páscoa, ovo chocolate, salame chocolate, leite creme`,
  higiene: `desodorizante, desodorante, vinagre limpeza, vinagre para limpeza, tablete máquina, tablete loiça, abrasivo, graxa, rolo cozinha, papel toalha, toalha papel, película aderente, papel filme, pastilha máquina, pastilha loiça, cápsula máquina, cápsula detergente,
    lágrima hidratante, ligadura, escova dente, escova unha, escova cabelo, escovilhão, roll on, loção, sérum, sombra, mopa, recarga mopa, luva, creme solar,
    lima para unha, lima unha, utensílio manicure, limpa, pano, paninho, saco congelação, sabonete, detergente, amaciador, lixívia, guardanapo, papel higiénico`,
  outros: `cola branca, cola líquida, cola bastão, super cola, comida gato, comida cão, areia, vela, acendalha, borracha, aspirador, saco para prenda, saco prenda, saco pão, saco reutilizável, frasco, raticida, ferramenta, guarda sol,
    pilha, lâmpada, xícara, stick dental, ração, areia gato`,
};
