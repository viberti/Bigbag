// DETALHE DA COMPRA: o que muda o preço mas não se escreve na lista (dono, 2026-12-20).
// Na lista diz-se "ovos", "papel higiênico", "chocolate"; na compra guarda-se a classe do ovo, o nº de
// folhas do papel e a % de cacau, porque cada um tem o seu preço. Por isso são produtos SEPARADOS
// (sku_normalizado), e a lista junta-os de volta (formaLista, em nomeGeral.js).
// Tabelas de juízo humano. Revisão: dono, 2026-12-20.
import { ehPet } from './categoria.js';
const base = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9%]+/g, ' ').trim();

const OVO = /^(?:e )?ovos?m?\b/;
const OVO_OUTRO = /\b(liquid|pasteuriz|clara|gema liq|choc|kinder|codorniz|cozid|mole)/;
const PAPEL = /\b(pap(?:el)? hig|ph |rolos? (?:de )?coz|rl coz|guard(?:an|\b))/;
const ROLO_COZINHA = /\b(rolos?|rl) (?:de )?coz/; // a casa compra sempre de 2 folhas (dono): dizê-lo ou não é o mesmo produto
const FOLHAS = /(?:^|[^0-9])([2-6]) ?f(?:o|l|ls|ol|olha|olhas)?(?![a-z0-9])/;
const CHOCOLATE = /^(?:e )?(?:choc|tab)/;
// Ave do campo é outro produto, um pouco mais cara que a normal (dono, 2026-12-20). O talão pode nem dizer "frango" ("COXAS CAMPO").
const CORTE_AVE = /^(?:e )?(?:frangos?|perus?|peitos?|coxas?|pernas?|asas?|bifes?|bifinhos?|lombinhos?)\b/;
const NAO_AVE = /\b(?:porco|suin|bovin|vitel|novilh|vaca|borreg|cordeir|cabrit)/;

// → 'ovo:l/m' · 'folhas:4' · 'cacau:72' · 'ave:campo' · null (o texto não diz)
export function detalheDe(texto) {
  const s = base(texto);
  if (OVO.test(s) && !OVO_OUTRO.test(s)) {
    const c = new Set(s.split(' ').map((t) => (t === 'ovosm' ? 'm' : t)).filter((t) => t === 'm' || t === 'l' || t === 'xl'));
    return c.size ? `ovo:${[...c].sort().reverse().join('/')}` : null;
  }
  if (PAPEL.test(s)) { const m = FOLHAS.exec(s); return m && !(m[1] === '2' && ROLO_COZINHA.test(s)) ? `folhas:${m[1]}` : null; }
  if (CHOCOLATE.test(s)) { const m = /\b([5-9]\d|100) ?%/.exec(s); return m ? `cacau:${m[1]}` : null; }
  if (CORTE_AVE.test(s) && !NAO_AVE.test(s) && /\bcampo\b/.test(s)) return 'ave:campo';
  return null;
}

// O nome do produto tem de dizer o detalhe que o talão traz: "OVOS M SOLO 12UN" lido "Ovos" → "Ovos Classe M".
export function comDetalhe(nome, descricao) {
  const d = detalheDe(descricao);
  if (!nome || !d || detalheDe(nome)) return nome;
  const [tipo, v] = d.split(':');
  const novo = `${nome} ${tipo === 'ovo' ? `Classe ${v.toUpperCase()}` : tipo === 'folhas' ? `${v} Folhas` : tipo === 'ave' ? 'do Campo' : `${v}%`}`;
  return detalheDe(novo) === d ? novo : nome; // nome lido que não é ovo/papel/chocolate: não se mexe
}

// Um lado diz a classe/folhas/% e o outro não, ou dizem coisas diferentes → não é o mesmo produto.
export const mesmoDetalhe = (descricao, nomeProduto) => detalheDe(descricao) === detalheDe(nomeProduto);

// CAFÉ: na lista são pedidos diferentes o café, o café em cápsulas, o descafeinado e o solúvel (dono, 2026-12-20);
// combinam-se: as cápsulas descafeinadas e o solúvel descafeinado são pedidos próprios. Lê nomes de lista, de produto e de talão ("10 CAP NESP", "DESC").
// → 'cafe' · 'cafe+capsulas' · 'cafe+descafeinado' · 'cafe+descafeinado+capsulas' · 'cafe+soluvel' · 'cafe+soluvel+descafeinado' · null (não é café)
const CAFE = /^(?:e )?(?:cafes?|descaf\w*|(?:caps?|capsulas?) (?:de )?cafe)\b/;
export function tipoCafe(texto) {
  const s = base(texto);
  if (!CAFE.test(s)) return null;
  return `cafe${/\b(?:sol|soluvel|soluveis|instantaneo)\b/.test(s) ? '+soluvel' : ''}${/\bdesc(?:af\w*|al\w*)?\b/.test(s) ? '+descafeinado' : ''}${/\b(?:caps?|capsulas?|nesp\w*)\b/.test(s) ? '+capsulas' : ''}`;
}
export const mesmoCafe = (pedido, produto) => {
  const a = tipoCafe(pedido), b = tipoCafe(produto);
  return !a || !b || a === b;
};

// Padaria: o pacote de peças pequenas/industriais não é o da vitrine, vendido à unidade (dono, 2026-12-20:
// "não dá para comparar"). Só conta para quem pede o pequeno.
const PADARIA = /^(?:mini )?(?:croissants?|napolitanas?|brioches?|pao|paes)\b/;
const PEQUENO = /\b(?:minis?|pequenos?|pequenas?|industrializad[oa]s?)\b/;
const mesmoPorte = (pedido, produto) => {
  const a = base(pedido), b = base(produto);
  return !PADARIA.test(a) || !PADARIA.test(b) || !PEQUENO.test(b) || PEQUENO.test(a);
};

// Legumes: o saquinho já ralado custa várias vezes o legume inteiro ("Cenoura" saía a 4,95 €/kg; dono, 2026-12-20).
// Só conta para quem pede ralado. Queijo e coco ficam de fora: ralado é só outro formato do mesmo pedido.
const LEGUME = /^(?:cenouras?|beterrabas?|couves?|repolhos?|curgetes?|abobrinhas?|aboboras?)\b/;
const RALADO = /\b(?:ralad|ripad)[oa]s?\b/;
const mesmoCorte = (pedido, produto) => {
  const a = base(pedido), b = base(produto);
  return !LEGUME.test(a) || !RALADO.test(b) || RALADO.test(a);
};

// Aves: "Peito de peru" é o do talho, em bife; o fatiado de charcutaria pede-se como fatiado (dono, 2026-12-20).
const AVE = /^(?:peitos?|bifes?|bifinhos?|lombinhos?) (?:de |do )?(?:peito de )?(?:peru|frango)\b/;
const FIAMBRE = /\b(?:fatiad[oa]s?|fatias|fiambre|forno|fumad[oa]|braseado)\b/;
const mesmaAve = (pedido, produto) => {
  const a = base(pedido), b = base(produto);
  return !AVE.test(a) || !FIAMBRE.test(b) || FIAMBRE.test(a);
};
// Alho e cebola desidratados são tempero, não os frescos; o vinagre de limpeza não é o de cozinha (dono, 2026-12-24)
const SECO = /^(?:alho|cebola)s?\b.*\b(?:desidratad[oa]s?|granulad[oa]s?|po|flocos)\b/;
const DEFUMADO = /\bsalmao\b.*\b(?:de)?fumado\b/; // o defumado, em fatias, não é o salmão fresco
const PORO = /^alhos? (?:frances(?:es)?|poro)\b/; // alho-poró não é alho
const FARINHA_OUTRA = /\b(?:mandioca|tapioca)\b|^farinha de amendoas?\b|^farinha de linhaca\b|^linhaca\b.*\bmoida\b/; // "farinha" é a de trigo
const SPRAY = /^(?:azeite|oleo)\b.*\bspray\b/;
const CHOC_PO = /^(?:chocolate|cacau)\b.*\b(?:po|soluvel)\b|^cacau puro\b/; // o de fazer bebida e bolo não é a tablete (dono, 2026-12-24)
const INOX = /\binox\b/; // o creme de limpeza para inox é o "limpa inox"
const ACUCAR = /^acucar\b/; // "iogurte sem açúcar" não é açúcar
// a mesma 1.ª palavra, outro produto: leite de coco ou condensado não é leite; detergente de WC, de roupa ou de máquina não é o da louça (2026-12-24)
const LEITE_OUTRO = /^leites? (?:de (?!vaca\b)|condensado|evaporado|em po\b|creme\b)/;
const DETERGENTE_OUTRO = /^detergentes?\b.*\b(?:wc|sanita|sanitario|roupas?|maquina|casa de banho|banheiro|chao)\b/;
// o feijão preto cru e o cozido, em lata, são dois pedidos (dono, 2027-01-02)
export const FEIJAO_LATA = /^feijao (?:preto )?(?:(?:de|em) )?(?:cozido|lata|enlatado|frasco)\b/;
const mesmoTempero = (a, b) => { const [x, y] = [base(a), base(b)]; return FEIJAO_LATA.test(x) === FEIJAO_LATA.test(y) && (!/^leites?\b/.test(x) || LEITE_OUTRO.test(x) === LEITE_OUTRO.test(y)) && (!/^detergentes?\b/.test(x) || DETERGENTE_OUTRO.test(x) === DETERGENTE_OUTRO.test(y)) && SECO.test(x) === SECO.test(y) && DEFUMADO.test(x) === DEFUMADO.test(y) && PORO.test(x) === PORO.test(y) && FARINHA_OUTRA.test(x) === FARINHA_OUTRA.test(y) && SPRAY.test(x) === SPRAY.test(y) && INOX.test(x) === INOX.test(y) && CHOC_PO.test(x) === CHOC_PO.test(y) && (!ACUCAR.test(x) || ACUCAR.test(y)) && /^vinagre\b.*\blimpeza/.test(x) === /^vinagre\b.*\blimpeza/.test(y); };
// o que é para bicho só serve a quem pede para bicho: "biscoito" não é o biscoito do cachorro (dono, 2027-01-02)
export const mesmoPedido = (pedido, produto) => ehPet(pedido) === ehPet(produto) && mesmoTempero(pedido, produto) && mesmaAve(pedido, produto) && mesmoCafe(pedido, produto) && mesmoPorte(pedido, produto) && mesmoCorte(pedido, produto);
