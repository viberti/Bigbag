import test from 'node:test';
import assert from 'node:assert/strict';
import { detalheDe, comDetalhe, mesmoDetalhe, tipoCafe, mesmoPedido } from '../src/normaliza/detalheCompra.js';
import { pedeHabitual, semDetalheNaLista } from '../src/nomeGeral.js';
import { recentesPorPedido, skusDoNome } from '../src/routes/lista.js';
import { casaNomeLista } from '../src/ingest/reconciliarLista.js';
import { doMesmoTipo } from '../src/normaliza/referenciaCatalogo.js';
import { indiceDaCasa, candidatosDaCasa } from '../src/normaliza/produtosDaCasa.js';

test('lê a classe do ovo, as folhas do papel e a % de cacau', () => {
  for (const [d, r] of [['OVOSM GALINHAS CRIADAS SOLO', 'ovo:m'], ['OVO M SOLO PD 12UN', 'ovo:m'], ['OVOS SOLO CLASSE M/L CNT 18UN', 'ovo:m/l'],
    ['OVOS 18 M L GALINHAS SOLO', 'ovo:m/l'], ['OVO L EMB DZ', 'ovo:l'], ['OVOS FRESCOS', null], ['OVO LIQUIDO 1 L', null], ['MASSA C/OVO M', null],
    ['PAPEL HIGIENICO 4 FO', 'folhas:4'], ['PAP.HIG.MARCA 3FOL. PACK 18-36', 'folhas:3'], ['PAP HIG 4F REN 9R', 'folhas:4'], ['ROLO COZ CNT COMPACTO 2=4 2F', null], ['ROLO COZINHA 4R 3F', 'folhas:3'], ['GUARDANAPO 2F', 'folhas:2'],
    ['PAPEL VEGETAL 30F', null], ['ROLO COZINHA 4R', null], ['CHOC. PRET 70%, 125G', 'cacau:70'], ['E TABL.CULIN.70%PD200G', 'cacau:70'], ['LEITE C/CHOC 1%', null], ['CHOC LEITE 30%', null]])
    assert.equal(detalheDe(d), r, d);
});
test('o nome do produto ganha o detalhe que faltava, e só ele', () => {
  assert.equal(comDetalhe('Ovos', 'OVOS M SOLO 12UN'), 'Ovos Classe M');
  assert.equal(comDetalhe('Papel Higiênico', 'PAP HIG 4F 9R'), 'Papel Higiênico 4 Folhas');
  assert.equal(comDetalhe('Chocolate Preto', 'CHOC PRETO 85%'), 'Chocolate Preto 85%');
  assert.equal(comDetalhe('Ovos Classe M/L', 'OVOS M/L 18UN'), 'Ovos Classe M/L');
  for (const [n, d] of [['Ovos', 'OVOS FRESCOS'], ['Leite', 'LEITE M/GORDO']]) assert.equal(comDetalhe(n, d), n);
});
test('detalhe diferente ou em falta não é o mesmo produto', () => {
  assert.ok(mesmoDetalhe('OVOS M 12UN', 'Ovos Classe M') && mesmoDetalhe('OVOS FRESCOS', 'Ovos') && mesmoDetalhe('OVOS L M', 'Ovos Classe M/L'));
  assert.ok(!mesmoDetalhe('OVOS M 12UN', 'Ovos') && !mesmoDetalhe('OVOS FRESCOS', 'Ovos Classe M'));
  const i = indiceDaCasa([{ sku_id: 1, nome_canonico: 'Ovos Classe M' }, { sku_id: 2, nome_canonico: 'Ovos Classe L' }, { sku_id: 3, nome_canonico: 'Ovos' }]);
  assert.deepEqual(candidatosDaCasa(i, 'OVOS L CAMPO 6UN', 'Ovos Classe L').map((c) => c.id), [2]);
});
test('frango do campo não é o frango normal', () => {
  for (const [d, r] of [['PEITO CAMPO INT', 'ave:campo'], ['COXAS CAMPO', 'ave:campo'], ['COXAS DE FRANGO CAMPO XXL', 'ave:campo'], ['Peito de Frango do Campo', 'ave:campo'],
    ['PEITO FRANGO INTEIRO', null], ['LOMBINHOS PORCO CAMPO', null], ['PEITO PERU CAMPOFRIO', null], ['OVOS CAMPO', null]]) assert.equal(detalheDe(d), r, d);
  assert.equal(comDetalhe('Coxas de Frango', 'COXAS CAMPO'), 'Coxas de Frango do Campo');
  assert.ok(!mesmoDetalhe('COXAS CAMPO', 'Coxas de Frango') && !mesmoDetalhe('PEITO FRANGO INTEIRO', 'Peito de Frango do Campo'));
});
test('na lista o pedido é um só; outro produto fica', () => {
  for (const [a, b] of [['Ovos Classe M/L', 'Ovos'], ['Papel Higiênico 4 Folhas', 'Papel Higiênico'], ['Papel Higiênico Decorado 3 Folhas', 'Papel Higiênico'], ['Guardanapo 2 Folhas', 'Guardanapos'],
    ['Chocolate Preto 85%', 'Chocolate'], ['Tablete de Chocolate Negro com Flor de Sal', 'Chocolate'], ['Chocolate Equador 70%', 'Chocolate'], ['Café Moído Intenso', 'Café'], ['Café do Brasil', 'Café'], ['Café Descafeinado Moído', 'Café Descafeinado'], ['Café Colômbia em Cápsulas', 'Café em Cápsulas'],
    ['Requeijão de Ovelha', 'Requeijão'], ['Requeijão de Ovelha e Cabra', 'Requeijão'], ['Requeijão Serra da Estrela DOP', 'Requeijão'], ['Skyr Natural', 'Skyr'],
    ['Café Descafeinado Ristretto em Cápsulas', 'Café Descafeinado em Cápsulas']])
    assert.equal(semDetalheNaLista(a), b);
  for (const n of ['Café em Cápsulas', 'Café Descafeinado', 'Café Solúvel Descafeinado', 'Chocolate Culinário 70%', 'Chocolate Fundir Negro', 'Ovo Líquido', 'Papel de Alumínio', 'Massa com Ovo', 'Ovos', 'Requeijão Light', 'Queijo de Ovelha'])
    assert.equal(semDetalheNaLista(n), n);
  assert.deepEqual(['Requeijão', 'skyr', 'Requeijão de Cabra', 'Ovos'].map(pedeHabitual), [true, true, false, false]);
});
test('preço: variantes do mesmo pedido partilham as 3 compras mais recentes; outro produto tem as suas', () => {
  const nomes = { 1: 'Ovos Classe M', 2: 'Ovos Classe M/L', 3: 'Azeite' };
  const l = (sku_id, data) => ({ sku_id, data });
  const r = recentesPorPedido([l(1, '2026-12-15'), l(1, '2026-12-02'), l(1, '2026-11-18'), l(2, '2026-06-22'), l(3, '2026-01-02')], (id) => nomes[id]);
  assert.deepEqual(r.map((x) => x.data), ['2026-12-15', '2026-12-02', '2026-11-18', '2026-01-02']);
});
test('café, café em cápsulas, café descafeinado e café solúvel são pedidos diferentes: preço, baixa pelo talão e promoção', () => {
  for (const [d, r] of [['CAFE NICOLA BOCAGE 10 CAP NESP', 'cafe+capsulas'], ['CAFE MOIDO DESC. CNT INT 8', 'cafe+descafeinado'], ['CAFE NICOLA DESCALEINADO 10 CAP', 'cafe+descafeinado+capsulas'],
    ['Descafeinado', 'cafe+descafeinado'], ['Café Moído', 'cafe'], ['CAFE SOLUVEL DESCAF. CNT 100G', 'cafe+soluvel+descafeinado'], ['Café Solúvel', 'cafe+soluvel'], ['Filtro de Café', null], ['Cápsulas Máquina Loiça', null], ['Cafeteira', null]]) assert.equal(tipoCafe(d), r, d);
  const prod = ['Café Moído', 'Café em Cápsulas', 'Café Descafeinado Moído', 'Café Descafeinado em Cápsulas', 'Café Solúvel', 'Café Solúvel Descafeinado'];
  const skus = prod.map((nome_canonico, id) => ({ id, nome_canonico, grupo: 'mercearia' }));
  for (const [pedido, i] of [['Café', 0], ['Café em cápsulas', 1], ['Café descafeinado', 2], ['Café descafeinado em cápsulas', 3], ['Café solúvel', 4], ['Café solúvel descafeinado', 5]]) {
    assert.deepEqual(skusDoNome(pedido, skus).map((s) => s.id), [i], pedido);
    prod.forEach((p, j) => assert.equal(casaNomeLista(pedido, [p]), i === j, `${pedido}/${p}`));
  }
  assert.deepEqual(skusDoNome('Descafeinado', skus).map((s) => s.id), [2]);
  assert.ok(!casaNomeLista('Café', ['Café em Cápsulas', null, 'CAFE NICOLA BOCAGE 10 CAP NESP']));
  assert.equal(doMesmoTipo('Café', [{ nome: 'Café Descafeinado Moído' }, { nome: 'Café em Cápsulas' }]).length, 0);
});

test('padaria: o pacote pequeno só conta para quem o pede', () => {
  for (const [p, d, r] of [['croissant', 'Croissant Pequeno Industrializado', false], ['croissant', 'Mini Croissant de Manteiga', false],
    ['croissant', 'Croissant de Manteiga', true], ['croissant pequeno', 'Croissant Pequeno Industrializado', true], ['mini croissant', 'Mini Croissant de Manteiga', true],
    ['salsichas', 'Mini-Salsichas', true], ['café', 'Café em Cápsulas', false], ['café', 'Café Moído', true]]) assert.equal(mesmoPedido(p, d), r, `${p} / ${d}`);
});

test('produto de bicho só serve a pedido de bicho; "biscoito" são as bolachas (dono, 2027-01-02)', () => {
  const skus = ['Mini Stick Dental', 'Snacks Dentários para Cães Adultos', 'Bolacha Maria', 'Sacos Higiénicos para Cães', 'Ração para Gatos', 'Areia para Gatos'].map((nome_canonico, id) => ({ id, nome_canonico, grupo: null }));
  const acha = (p) => skusDoNome(p, skus).map((s) => s.id);
  assert.deepEqual(acha('Biscoito'), [2]);
  assert.deepEqual(acha('biscoitos'), [2]);
  assert.deepEqual(acha('Biscoito de Cachorro').includes(0), true);
  assert.deepEqual(acha('Biscoito de Cachorro').includes(2), false);
  assert.deepEqual(acha('Mini Stick Dental Compy').includes(2), false);
  assert.deepEqual(acha('Saquinho'), [3]);
  assert.deepEqual(acha('Ração'), [4]);
  assert.ok(!casaNomeLista('Biscoito', ['Mini Stick Dental', null, 'MINI STICK DENTAL COMPY'])); // o talão também não o risca
  assert.ok(casaNomeLista('Biscoito de Cachorro', ['Mini Stick Dental', null, null]));
  assert.ok(casaNomeLista('Biscoito', ['Bolacha Maria', null, null]));
  assert.ok(casaNomeLista('Saquinho', ['Sacos Higiénicos para Cães', null, null]));
});

test('peito de peru é o do talho; o fatiado só para quem pede fatiado', () => {
  assert.equal(doMesmoTipo('Peito de peru', [{ nome: 'Peito de Peru' }, { nome: 'Peito de Peru Fatiado' }, { nome: 'Peito de Peru ao Forno a Lenha' }]).length, 1);
  assert.equal(doMesmoTipo('Peito de peru fatiado', [{ nome: 'Peito de Peru Fatiado' }]).length, 1);
});
