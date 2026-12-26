// CARNE e FRUTA na lista são um pedido só (dono, 2026-12-23): "qualquer carne vira 'carne'; se tocar, escolho qual é; se não tocar, é só
// 'carne'". Em casa "carne" é bovina: frango, porco, peru e cordeiro continuam à parte. "Fruta" junta todas as frutas, menos a banana.
// QUEIJO também (dono, 2026-12-23): "muçarela pode continuar, parmesão também, os demais viram queijo". Sem escolha, "queijo" é o gouda.
// MASSA também (dono, 2026-12-24): espaguete, penne, fusilli, ravióli… num quadro só. Folhada, quebrada, de alho e o macarrão oriental, não.
// FRUTA SECA também (dono, 2026-12-24): damasco, figo, ameixa, tâmara, passas. Nozes, castanhas e amêndoas continuam cada uma por si.
// Os itens guardados não mudam ("Alcatra", "Maçã" têm o seu preço e o talão risca-os); é a tela que os mostra num quadro só. O item geral
// ("Carne", sem corte) fica sem preço: depende do que se escolher na loja. Puro: servidor e app.
// Tabelas de juízo humano. Revisão: dono, 2026-12-23. Ficam de fora de propósito: hambúrguer (a casa pede-o pelo nome), carne moída que
// não diz ser bovina (a do Continente é de porco), fruta seca, congelada ou em calda.
const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
const BOV = '(?:bovin[oa]s?|vaca|boi|novilh[oa]|vitel[oa]|vitelao|angus)';
const GERAL = { carne: new RegExp(`^carnes?(?: (?:de )?${BOV})?$`), fruta: /^frutas?(?: (?:fresca|da epoca|variada)s?)?$/, queijo: /^queijos?$/, massa: /^(?:massas?|macarr(?:ao|oes))$/, seca: /^frutas? (?:secas?|desidratadas?)$/ };

const NAO_CARNE = /\b(?:porco|porca|suin[oa]|leitao|frangos?|peru|pato|borrego|cordeiro|cabrito|coelho|cavalo|atum|salmao|peixe|mista|hamburguer(?:es)?|burger|almondegas?|salsichas?|croquetes?|soja|seitan|tofu|vegetal|vegetarian[oa]|vegan[oa]?|panad[oa]s?|recheio|caldo|molho|sopa|tempero|pao|pizza|seca|fumad[oa]s?|curad[oa]s?|cozid[oa]s?|enlatad[oa]s?|lata|bolognesa|racao|caes|caos|gatos?)\b/;
// a 1.ª palavra já diz que é carne de boi
const CORTE_BOI = /^(?:bifes?|bifinhos?|bovino|novilho|vitela|vitelao|alcatra|picanha|maminha|fraldinha|acem|vazia|contra ?file|file mignon|rosbife|entrecote|ossobuco|carne (?:de|para) (?:estufar|guisar|assar|cozer|panela))\b/;
// estas são de boi só se o nome o disser
const CORTE = /^(?:preparado de )?(?:carnes?|lombo|lombinhos?|medalh(?:ao|oes)|costel(?:a|eta)s?|entrecosto|pa|chambao|pojadouro|rabo|espetadas?|escalopes?|tiras|cubos|picad[oa]|peca)\b/;
const RE_BOV = new RegExp(`\\b${BOV}\\b`);

const FRUTAS = /^(?:macas?|peras?|laranjas?|tangerinas?|clementinas?|mandarinas?|toranjas?|lim(?:ao|oes)|limas?|uvas?|morangos?|mirtilos?|framboesas?|amoras?|groselhas?|pessegos?|paraguaios?|nectarinas?|ameixas?|cerejas?|alperces?|damascos?|kiwis?|mangas?|abacaxis?|ananas|mel(?:ao|oes)|meloas?|melancias?|papaias?|mamao|mamoes|maracujas?|figos?|romas?|diospiros?|caquis?|lichias?|physalis|goiabas?|pitaias?|pitayas?|nesperas?|marmelos?|anonas?|carambolas?|abacates?|frutos (?:vermelhos|do bosque)|salada de frutas?)\b/;
const NAO_FRUTA = /\b(?:sec[oa]s?|passas?|desidratad[oa]s?|liofilizad[oa]s?|congelad[oa]s?|calda|cristalizad[oa]s?|chips|snacks?|sumo|suco|nectar|polpa|pure|doce de|compota|geleia|iogurte|gelado|sorvete|cha|infusao|barras?|bolo|tarte|torta|gelatina|xarope|licor|vinagre|aroma|sabor|gas|pele de|cobertura|chocolate|lata|confitad[oa]s?|unhas|banana)\b/;

const QUEIJOS = /^(?:queij(?:os?|inhos?)|gouda|edam|emmental|flamengo|brie|camembert|cheddar|feta|roquefort|gorgonzola|provolone|pecorino|manchego|havarti|scamorza|gruyere)\b/;
// muçarela e parmesão (e o grana padano, que faz de parmesão) ficam pelo nome; cottage, ricota, burrata, mascarpone e requeijão não são "queijo" no pedido
const NAO_QUEIJO = /\b(?:mozz?arell?a|mu(?:c|ss)arela|parmesao|parmigiano|grana|cottage|ricott?a|burrata|mascarpone|stracciatella|requeijao|queijos? brancos?|sem lactose|vegan[oa]?|vegetal)\b/;

const SECAS = /^(?:tamaras?|passas?|(?:damascos?|alperces?|figos?|ameixas?|uvas?|macas?|mangas?|bananas?|peras?|pessegos?|arandos?|mirtilos?|abacaxis?|ananas|papaias?|kiwis?|cerejas?|morangos?)\b.*\b(?:sec[oa]s?|desidratad[oa]s?|passas?))\b/;
const NAO_SECA = /\b(?:barras?|barritas?|chocolate|cobertura|iogurte|bolachas?|cha|sumo|doce de|geleia|pasta)\b/;
const MASSAS = /^(?:massas? (?:frescas? |secas? )?(?:de |com )?(?=\S)(?:(?:recheadas?|ovos?|letras)\b)|(?:massas? (?:frescas? |secas? )?(?:de |com )?)?(?:spaghett\w+|esparguetes?|espaguetes?|penne|fusilli|tagliatell\w+|talharim|linguin[ei]|fett?uccin[ei]|bucatini|paccheri|rigaton[ei]|farfalle|lacos|eliche|helices|conchigli\w+|gemelli|cotovelos|aletria|macarrao|gnocc?hi|nhoques?|ravioli?s?|tortell\w+|cappelletti)\b)/;
const NAO_MASSA = /\b(?:molho|sopa|salada|chines\w*|instantane[oa]s?|bolognesa pronta)\b/;

// → 'carne' | 'fruta' | 'queijo' | 'massa' | 'seca' | null
export function grupoGeral(nome) {
  const n = norm(nome);
  if (GERAL.carne.test(n)) return 'carne';
  if (GERAL.fruta.test(n)) return 'fruta';
  if (GERAL.seca.test(n) || (SECAS.test(n) && !NAO_SECA.test(n))) return 'seca';
  if (GERAL.massa.test(n) || (MASSAS.test(n) && !NAO_MASSA.test(n))) return 'massa';
  if (QUEIJOS.test(n)) return NAO_QUEIJO.test(n) ? null : 'queijo';
  if (!NAO_CARNE.test(n) && (CORTE_BOI.test(n) || (CORTE.test(n) && RE_BOV.test(n)))) return 'carne';
  return FRUTAS.test(n) && !NAO_FRUTA.test(n) ? 'fruta' : null;
}
export const NOME_GERAL = { carne: 'Carne', fruta: 'Fruta', queijo: 'Queijo', massa: 'Massa', seca: 'Fruta Seca' };
const SECAO = { carne: 'carne', fruta: 'frutas', queijo: 'lacticinios', massa: 'mercearia', seca: 'mercearia', leitemerenda: 'merenda' };
// o item é o pedido geral, sem corte nem fruta escolhida? → 'carne' | 'fruta' | null
export const pedidoGeral = (nome) => { const n = norm(nome); return Object.keys(GERAL).find((g) => GERAL[g].test(n)) || null; };
export const secaoGeral = (g) => SECAO[g];
// "Carne" e "Fruta" não têm preço antes de se escolher; "Queijo" tem, o do gouda
// O leite da merenda (pacotinhos de 200 ml) é o mesmo produto do litro nas compras: sem isto levava o preço do litro (dono, 2026-12-24)
export const leiteDaMerenda = (nome) => /^leites? (?:da |de |para )?(?:a )?merenda$/.test(norm(nome));
export const geralSemPreco = (nome) => { if (leiteDaMerenda(nome)) return 'leitemerenda'; const g = pedidoGeral(nome); return g === 'queijo' ? null : g; };

// Os itens da lista como se veem: carne e fruta num quadro cada, no lugar do primeiro. `itens` = os verdadeiros; `escolhidos` = os que
// dizem qual é (o "Carne" sozinho não conta). Com um só, herda-lhe a quantidade.
export function juntarGerais(itens) {
  const out = [], por = new Map();
  for (const it of itens) {
    const g = grupoGeral(it.nome);
    if (!g) { out.push(it); continue; }
    if (!por.has(g)) { por.set(g, []); out.push({ geral: g }); }
    por.get(g).push(it);
  }
  return out.map((x) => {
    if (!x.geral) return x;
    const seus = por.get(x.geral), base = seus.length === 1 ? seus[0] : { quantidade: 1, estado: seus.some((i) => i.estado !== 'carrinho') ? 'ativo' : 'carrinho', adicionado_por: seus[0].adicionado_por };
    return { ...base, id: `g:${x.geral}`, geral: x.geral, nome: NOME_GERAL[x.geral], marca: null, grupo: SECAO[x.geral], itens: seus, escolhidos: seus.filter((i) => !pedidoGeral(i.nome)) };
  });
}
