// OS PRODUTOS QUE SE PÕEM NUMA LISTA DE MERCADO, em PT-BR (dono, 2027-01-02: "deixar apenas produtos"). Serve às sugestões ao escrever
// (sugestoesCasa.js), de duas maneiras:
//   1. o que a casa nunca comprou ainda se sugere a partir daqui ("quiabo", "pilhas");
//   2. o que veio de um talão ou de um código de barras só se sugere se COMEÇAR por uma destas palavras: é isso que deixa de fora
//      nomes estrangeiros, marcas soltas e compras que não são de mercado.
// Antes as sugestões genéricas eram a primeira palavra de cada nome do catálogo das lojas, que também vendem livros e brinquedos.
// O que a casa ESCREVE não depende desta tabela. Falta um produto? Acrescentar aqui.
// Tabela de juízo humano. Revisão: 2027-01-02, dono.
import { singularizar, normAlfa } from './categoria.js';

const TABELA = `
abacate, abacaxi, abóbora, abobrinha, acelga, agrião, aipo, alcachofra, alecrim, alface, alho, alho-poró, ameixa, amora, anona, aspargos, banana, batata, batata doce,
berinjela, beterraba, brócolis, cebola, cebolinha, cenoura, cenoura ralada, cereja, chuchu, clementina, coentro, cogumelo, couve, couve-flor, couve de bruxelas, caqui, damasco, endívia,
ervilha, espinafre, figo, framboesa, fruta, gengibre, goiaba, hortelã, inhame, jiló, kiwi, laranja, legumes, lichia, lima, limão, louro, maçã, mamão, mandioca, manga, manjericão, maracujá,
melancia, melão, meloa, milho, mirtilo, morango, nabo, nectarina, papaia, pepino, pera, pêssego, pimentão, pitaya, quiabo, rabanete, repolho, repolho roxo, romã, rúcula, salada, salsa,
salsão, tangerina, tomate, tomate cherry, tomilho, toranja, uva, vagem, verduras

carne, carne moída, carne de porco, carne seca, acém, alcatra, almôndegas, asa de frango, bacon, banha, bife, bife de frango, bife de peru, bifana, bifinho, cordeiro, costela, costeleta, contrafilé, coxa de frango,
coxinha de frango, cupim, chouriço, filé mignon, fraldinha, frango, frango assado, fígado, hambúrguer, joelho de porco, leitão, linguiça, lombinho, lombo de porco, maminha, moelas de frango, mortadela,
paio, pastrami, pato, peito de frango, peito de peru, peito de pato, pepperoni, perna de frango, perna de peru, perna de pato, pernil, peru, picanha, presunto, presunto cru, rojões, salame, salpicão, salsicha, sobrecoxa de frango,
toucinho, vitela, vitelão, alheira, morcela, farinheira, torresmo, patê, foie gras, nuggets

anchovas, atum, bacalhau, bife de atum, camarão, caranguejo, cavala, corvina, dourada, linguado, lula, mexilhão, palitos de caranguejo, panga, peixe, pescada, polvo, robalo, salmão, salmão defumado, sardinha,
tilápia, truta, amêijoas, biqueirões, mariscos

achocolatado, bebida de aveia, bebida de soja, bebida de amêndoa, bebida láctea, brie, burrata, camembert, cheddar, clara de ovo, coalhada, cottage, creme azedo, creme de leite, creme de leite fresco, creme fraiche, edam, emmental, feta, flamengo,
gorgonzola, gouda, grana padano, havarti, iogurte, iogurte grego, iogurte líquido, kefir, leite, leite condensado, leite de coco, leite em pó, leite sem lactose, leite com proteína, manchego, manteiga, manteiga sem sal, margarina, mascarpone, mussarela,
mussarela de búfala, mussarela ralada, mussarela para pizza, ovos, parmesão, pecorino, provolone, quark, queijo, queijo branco, queijo creme, queijo de cabra, queijo de ovelha, queijo fresco, queijo minas, queijo ralado, ricota, roquefort, scamorza,
skyr, stracciatella, tofu, requeijão, queijo gouda, queijo mussarela, queijo emmental, queijo cottage, queijo parmesão, queijo brie, queijo gorgonzola

baguete, biscoito, biscoito de aveia, bolacha, bolacha maria, bolo, brioche, broa de milho, brownie, cookies, cracker, cream cracker, crepes, croissant, croissant de chocolate, croutons, donuts, empada, farinha de rosca, focaccia, folhado, massa folhada,
massa quebrada, massa de pizza, muffin, pain au chocolat, panettone, pandoro, palmiers, pastel de nata, pão, pão de alho, pão de centeio, pão de deus, pão de forma, pão de forma integral, pão de hambúrguer, pão de cachorro-quente, pão de queijo,
pão francês, pão integral, pão sírio, pinsa, queijadinha, rosquinha, sanduíche, strudel, torrada, torta, tortilhas, trança folhada, waffles, wraps

açafrão, açúcar, açúcar mascavo, adoçante, aletria, amendoim, amêndoa, amido de milho, arroz, arroz integral, arroz para risoto, arroz para sushi, arroz thai, aveia, avelã, azeite, azeite em spray, azeitona, bagas de goji, batata palha, batata frita, bicarbonato de sódio,
cacau em pó, caju, caldo de carne, caldo de galinha, caldo de legumes, canela, canjica, capelete, castanha, castanha de caju, castanha do brasil, cereais, cereais integrais, cereais frosties, chia, coco ralado, coco, colorau, cominho, conchiglie, cravo, cuscuz, curry, cúrcuma,
couscous, ervas finas, ervas de provence, espaguete, extrato de tomate, concentrado de tomate, farelo de aveia, farinha, farinha de trigo, farinha de milho, farinha de aveia, farinha de coco, farinha de amêndoa, farinha de mandioca, farofa, fécula de batata, feijão, feijão em lata, feijão branco, feijão preto,
feijão-fradinho, fermento, fermento de padeiro, fermento em pó, figo seco, damasco seco, ameixa desidratada, fruta seca, fubá, fusilli, gnocchi, granola, grão de bico, húmus, ketchup, lasanha, lentilha, linhaça, louro em folha, macarrão, maionese, malagueta, manga desidratada, massa, massa de alho, massa fresca, milho de pipoca,
mistura para panquecas, molho de alho, molho de soja, molho de tomate, molho inglês, molho pesto, molho picante, molho para salada, mostarda, muesli, nhoque, noz, noz-moscada, óleo, óleo de coco, orégano, paccheri, palmito, páprica, passata, pasta de amendoim, penne, picles, pimenta, pimenta do reino, pimenta branca, pinhão,
pipoca, pistache, polenta, polpa de tomate, polvilho, purê de batata, quinoa, ravióli, risoto, sal, sal grosso, semente de abóbora, semente de chia, semente de girassol, gergelim, shoyu, sopa, sultanas, tagliatelle, tahine, tâmara, tapioca, tempero, tomate pelado, tomate seco, tortellini, tortelloni, tremoço, trigo sarraceno, trigo,
udon, uva passa, vinagre, vinagre balsâmico, vinagre de maçã, vinagre de sidra, levedura, pimentões assados, ervilha congelada, legumes congelados, mix de legumes, frutas vermelhas, mix de frutas vermelhas, macedônia, batata frita congelada, batata palito

alfajor, bala, balas de goma, barra de cereais, barra de chocolate, barra de proteína, barrita, bombom, caramelo, chiclete, chocolate, chocolate amargo, chocolate branco, chocolate em pó, chocolate para culinária, creme de avelã, doce de leite, drágeas, gelatina, geleia, geleia de morango, goiabada, granulado de chocolate,
marmelada, marshmallow, mel, merenda de chocolate, mousse, petit gateau, pudim, sobremesa, sorvete, picolé, torrão, trufas, xarope de bordo, aperitivo, macarrons, merengue

água, água com gás, água de coco, água das pedras, bebida isotônica, bebida vegetal, café, café em cápsulas, café em grão, café solúvel, café descafeinado, café descafeinado em cápsulas, cerveja, cerveja sem álcool, chá, chá preto, chá verde, chá de camomila, cidra, Coca-Cola, Coca-Cola zero, champanhe, energético, espumante, gelo, gim, guaraná,
infusão, licor, limonada, néctar, proteína em pó, refrigerante, rum, suco, suco de laranja, suco de maçã, suco de uva, tequila, vinho, vinho branco, vinho do porto, vinho rosé, vinho tinto, vodka, whisky, água tônica, conhaque, brandy, kombucha, filtro de café

absorvente, acetona, água micelar, algodão, aparelho de barbear, condicionador, cotonetes, creme de barbear, creme dental, creme facial, creme hidratante, creme para as mãos, curativos, desodorante, discos de algodão, enxaguante bucal, escova de cabelo, escova de dentes, escova interdental, espuma de barbear, fio dental, fraldas,
gel de banho, gel de barbear, gel para cabelo, hidratante, lâmina de barbear, laca, lenços de bolso, lenços de papel, lenços umedecidos, máscara para cabelo, papel higiênico, pasta de dentes, perfume, preservativo, protetor diário, protetor labial, protetor solar, sabonete, sabonete líquido, sérum, talco, tinta para cabelo, xampu, soro fisiológico, álcool em gel, batom,
manteiga de cacau, esmalte, pinça, tesoura, lixa de unha, depiladora, luvas de látex

abrilhantador, água sanitária, álcool, amaciante, amaciante de roupa, balde, creme de limpeza, desengordurante, desentupidor, desinfetante, detergente, detergente para louça, detergente para roupa, escova, esfregão, esponja, filme plástico, fósforos, gel sanitário, guardanapos, inseticida, isqueiro, lâmpada, lava tudo, limpa vidros, limpador de vidros, limpador multiuso,
limpa inox, limpa chão, lustra-móveis, luvas, luvas de limpeza, mopa, palha de aço, palitos de dente, pano, pano de chão, pano de prato, pano de microfibra, papel de alumínio, papel manteiga, papel para assar, papel toalha, pastilhas para louça, percarbonato, pilhas, prendedor de roupa, produto de limpeza, purificador de ar, rodo, sabão, sabão em pó,
sabão para roupa, saco de lixo, sacos de congelação, sal para máquina de louça, tira-manchas, vassoura, velas, vinagre de limpeza, carvão, acendalhas, lenha, copos descartáveis, pratos descartáveis, caderno, caneta, lápis, borracha, cola, fita adesiva, envelopes, xícara, terra para vasos, adubo

ração, ração para cachorro, ração para gato, areia para gatos, biscoito de cachorro, petisco para cachorro, petisco para gato, saquinho, papinha de bebê, leite infantil, pizza, pizza congelada, lasanha congelada, sushi, salgadinho, comida pronta, frutas
`;
const MIUDAS = new Set(['de', 'do', 'da', 'das', 'dos', 'em', 'com', 'sem', 'para', 'as', 'o', 'a', 'e', 'au']);
const titulo = (s) => s.split(' ').map((w, i) => (i && MIUDAS.has(w) ? w : w.charAt(0).toUpperCase() + w.slice(1))).join(' ');
export const PRODUTOS_LISTA = [...new Set(TABELA.split(/[,\n]/).map((s) => s.trim()).filter(Boolean))].map(titulo);

// a mesma coisa escrita de outro jeito dá a mesma chave: sem acentos, no singular, sem "de/para/com"
export const chaveProduto = (nome) => normAlfa(nome).split(' ').map(singularizar).filter((w, i) => !i || !MIUDAS.has(w)).join(' ');
const CHAVES = new Set(PRODUTOS_LISTA.map(chaveProduto));
export const estaNaTabela = (nome) => CHAVES.has(chaveProduto(nome));
const cabeca = (nome) => singularizar(normAlfa(nome).split(' ')[0] || '');
const CABECAS = new Set(PRODUTOS_LISTA.map(cabeca));
export const comecaPorProduto = (nome) => CABECAS.has(cabeca(nome));
