// Tamanho da embalagem que o talão NÃO imprime, por loja + descrição impressa.
// TABELA DE JUÍZO HUMANO — revista em 2026-12-22 por Claude, a pedido do dono. Rever: 2027-06.
// Só entra o que tem fonte: OFF (tamanho dominante das marcas da loja no Open Food Facts, com €/base
// plausível), CAT (catálogo da loja, mesmo produto e preço), IRMÃO (a mesma embalagem, com código de
// barras, noutra compra), CONTA (€/un igual ao das outras caixas da mesma época), NOME (está no nome,
// cortado) ou PADRÃO (a embalagem é sempre essa). O resto fica SEM €/base e pergunta-se em casa.
// A faixa de preço da embalagem protege: tamanho novo com o mesmo nome muda o preço → não se inventa.
// valor null = "não se sabe": impede que a linha herde o tamanho do produto de outra loja.
const T = {
  Lidl: [
    // descrição, valor, unidade, preço mín., preço máx., fonte
    ['METADES DE NOZ', 0.2, 'kg', 1.4, 3.6, 'OFF'],
    ['AMENDOAS', 0.2, 'kg', 1.3, 3.2, 'OFF'],
    ['AMENDOAS COM PELE', 0.5, 'kg', 3.4, 7.5, 'CAT'],
    ['AMEIXAS SECAS SEM CAROCO', 0.5, 'kg', 2.8, 6, 'OFF'],
    ['F. DESIDRATADOS ALPERCES', 0.2, 'kg', 1, 2.4, 'IRMÃO'],
    ['PREM. MUESLI FRU./NOZ/SEM.', 0.75, 'kg', 2.2, 4.8, 'IRMÃO'],
    ['CHOCOLATE PRETO C/ AVELAS', 0.1, 'kg', 0.7, 2, 'IRMÃO'],
    ['IOGURTE GREGO NATURAL', 1, 'kg', 1.6, 3, 'OFF'],
    ['IOGURTE GREGO NATURAL LIGHT', 1, 'kg', 1.6, 3, 'OFF'],
    ['IOGURTE GREGO', 1, 'kg', 1.8, 3, 'OFF'],
    ['IOGURTE GREGO XXL', 1, 'kg', 1.8, 3, 'OFF'],
    ['RUCULA SELVAGEM', 0.1, 'kg', 0.6, 1.4, 'CONTA'],
    ['MOZZARELLA LIGHT', 0.125, 'kg', 0.6, 1.4, 'OFF'],
    ['QUEIJO MOZZARELLA RALADO 40', 0.2, 'kg', 1.4, 2.6, 'IRMÃO'],
    ['QUEIJO SCAMORZA BRANCO', 0.3, 'kg', 1.9, 3.8, 'OFF'],
    ['QUEIJO SCAMORZA BRAN', 0.3, 'kg', 1.9, 3.8, 'OFF'],
    ['QUEIJO FETA DOP', 0.2, 'kg', 1.7, 3.4, 'OFF'],
    ['MANTEIGA DOS ACORES', 0.25, 'kg', 1.3, 3.2, 'CAT'],
    ['MANTEIGA ACORES', 0.25, 'kg', 1.3, 3.2, 'CAT'],
    ['NATAS PARA CULINARIA', 0.2, 'L', 0.4, 1.1, 'OFF'],
    ['MISTURA DE PICKLES', 0.21, 'kg', 0.8, 1.7, 'OFF'],
    ['FARINHA DE TRIGO', 1, 'kg', 0.4, 1.2, 'OFF'],
    ['ARROZ AGULHA', 1, 'kg', 0.8, 1.9, 'CAT'],
    ['ARROZ AGULHA EMBALAGEM FAM.', 2, 'kg', 1.6, 3.4, 'OFF'],
    ['ACUCAR BRANCO', 1, 'kg', 0.7, 2, 'PADRÃO'],
    ['SAL FINO', 1, 'kg', 0.15, 0.6, 'PADRÃO'],
    ['OLEO DE GIRASSOL', 1, 'L', 1.1, 3.2, 'PADRÃO'],
    ['MAIZENA AMIDO DE MILHO', 0.4, 'kg', 1.9, 3.6, 'CAT'],
    ['LA MOLISANA FUSILLI', 0.5, 'kg', 1, 2.3, 'PADRÃO'],
    ['LA MOLISANA MACCHERONI', 0.5, 'kg', 1, 2.3, 'PADRÃO'],
    ['LEITE MAGRO', 1, 'L', 0.5, 1.3, 'PADRÃO'],
    ['LEITE MEIO GORDO', 1, 'L', 0.5, 1.3, 'PADRÃO'],
    ['LEITE MEIO GORDO UHT', 1, 'L', 0.5, 1.3, 'PADRÃO'],
    ['AGROS LEITE MEIO GORDO', 1, 'L', 0.6, 1.4, 'PADRÃO'],
    ['AGROS LEITE CHOCOLATE 4X200', 0.8, 'L', 1.1, 2.8, 'NOME'],
    ['CERVEJA PERLENBACHER', 0.5, 'L', 0.5, 1.2, 'OFF'],
    ['STEAM BREW CERVEJA ART. IPA', 0.5, 'L', 0.7, 1.5, 'IRMÃO'],
    ['CERVEJA STEAM BREW ALE', 0.5, 'L', 0.7, 1.5, 'IRMÃO'],
    ['STEAM BREW CRAFT STOUT', 0.5, 'L', 0.7, 1.5, 'IRMÃO'],
    ['HERDADE MOURAS VT ALENTEJO', 0.75, 'L', 1.8, 6, 'PADRÃO'],
    ['MONTE VELHO VINHO TINTO', 0.75, 'L', 2.5, 7, 'PADRÃO'],
    ['MONTEGAIO VTINTO ALENTWINES', 0.75, 'L', 2.5, 7, 'PADRÃO'],
    ['PAPA FIGOS V. TINTO DOURO', 0.75, 'L', 5, 12, 'PADRÃO'],
    ['VALLADO V. TINTO DOURO DOC', 0.75, 'L', 5, 13, 'PADRÃO'],
    ['CABRIZ TINTO DAO DOC', 0.75, 'L', 3, 9, 'PADRÃO'],
    ['PANETTONE CLASSICO', 1, 'kg', 3.5, 9, 'CAT'],
    ['NICOLA CAPSULAS CAFE BOCAGE', 10, 'un', 1.4, 3.2, 'CONTA'],
    // caixas de ovos: 12, 18 e 24 têm descrições diferentes; o €/ovo coincide em cada época
    ['OVOS 12L GALINHAS NO SOLO', 12, 'un', 1.6, 4, 'NOME'],
    ['OVOS M GALINHA CRIADA SOLO', 12, 'un', 1.5, 2.7, 'CONTA'],
    ['OVOS M GALINHA CRIADAS SOLO', 18, 'un', 2.8, 4.2, 'CONTA'],
    ['OVOSM GALINHAS CRIADAS SOLO', 24, 'un', 3.8, 7.5, 'CONTA'],
    ['OVOS L DE GALINHAS CRI SOLO', 18, 'un', 3, 5.2, 'CONTA'],
    ['OVOS L GALINHAS SOLO', 24, 'un', 4.3, 8, 'CONTA'],
    ['OVOS M/L GALINH CRIAD SOLO', 24, 'un', 4, 7.8, 'CONTA'],
    // herdavam um tamanho que não é seguro ser o do Lidl
    ['FEIJAO PRETO COZIDO', null],
    ['ESPARGUETE XXL', null],
    ['LA MOLISANA ESPARGUETE', null],
    ['PERA', null],
  ],
  Mercadona: [
    ['FEIJÃO PRETO', null], // o cru e o cozido saem com o mesmo nome (ver PELO_PRECO)
    ['MANTEIGA AÇORES', 0.25, 'kg', 1.3, 3.2, 'OFF'],
    ['FARINHA TRIGO T55', 1, 'kg', 0.35, 1.1, 'PADRÃO'],
    ['FARINHA T65', 1, 'kg', 0.5, 1.3, 'PADRÃO'],
    ['AÇÚCAR BRANCO', 1, 'kg', 0.5, 1.6, 'PADRÃO'],
  ],
  Continente: [
    ['SUMO 100% CNT EQ LARANJA 6*', 1.2, 'L', 1.6, 3.4, 'IRMÃO'],
    ['SUMO 100% CONTINENTE LARANJA 20', 0.2, 'L', 0.25, 0.7, 'NOME'],
    ['NESTUM ZERO ESPELTA E AVEIA 250', 0.25, 'kg', 2, 4.5, 'NOME'],
  ],
  'Pingo Doce': [
    ['IG GREGO LIGEI 1KGPD', 1, 'kg', 1.6, 3.4, 'NOME'],
    ['QJ EDAM FATIA 200GPD', 0.2, 'kg', 1, 2.4, 'NOME'],
    ['TAGLIATELLE RANA 250', 0.25, 'kg', 1.2, 3.2, 'NOME'],
    ['QJ BARR PD LIGHT 200', 0.2, 'kg', 0.9, 2.2, 'NOME'],
  ],
  Aldi: [
    ['OVOS SOLO CLASSE L 18U', 18, 'un', 2.6, 5.5, 'NOME'],
  ],
};

// A loja imprime o MESMO nome em dois produtos e só o preço os separa: loja, descrição, preço mín. e máx. da embalagem → o nome que se procura.
// Feijão preto do Mercadona: no talão de 2026-07-31 vêm os dois, a 1,90 (cru, 1 kg) e a 0,85 (cozido). Revisão: 2027-01-02, dono; rever 2027-06.
const PELO_PRECO = [['Mercadona', 'FEIJAO PRETO', 0.5, 1.3, 'FEIJAO PRETO COZIDO']];
export const nomePeloPreco = ({ cadeia, descricao, precoEmbalagem: p }) => PELO_PRECO.find(([c, d, min, max]) => c === cadeia && d === chave(descricao) && p >= min && p <= max)?.[4] || null;
export const temNomePeloPreco = (cadeia) => PELO_PRECO.some(([c]) => c === cadeia);

const chave = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/\s+/g, ' ').trim();
const MAPA = new Map(Object.entries(T).flatMap(([loja, ls]) => ls.map(([d, valor, unidade, min, max, fonte]) =>
  [`${loja}|${chave(d)}`, { valor, unidade, min, max, fonte }])));

export const TODOS = [...MAPA.values()];

// → undefined (a tabela nada diz) | null (não se sabe: não herdar) | número, na unidade pedida.
export function tamanhoDaLoja({ cadeia, descricao, precoEmbalagem, unidade }) {
  const e = MAPA.get(`${cadeia}|${chave(descricao)}`);
  if (!e || (e.valor != null && e.unidade !== unidade)) return undefined;
  if (e.valor == null || !(precoEmbalagem >= e.min && precoEmbalagem <= e.max)) return null;
  return e.valor;
}
