import test from 'node:test';
import assert from 'node:assert/strict';
import { detalheDe, comDetalhe, mesmoDetalhe } from '../src/normaliza/detalheCompra.js';
import { semDetalheNaLista } from '../src/nomeGeral.js';
import { recentesPorPedido } from '../src/routes/lista.js';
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
test('na lista o pedido é um só; outro produto fica', () => {
  for (const [a, b] of [['Ovos Classe M/L', 'Ovos'], ['Papel Higiênico 4 Folhas', 'Papel Higiênico'], ['Papel Higiênico Decorado 3 Folhas', 'Papel Higiênico'], ['Guardanapo 2 Folhas', 'Guardanapos'],
    ['Chocolate Preto 85%', 'Chocolate'], ['Tablete de Chocolate Negro com Flor de Sal', 'Chocolate'], ['Chocolate Equador 70%', 'Chocolate'], ['Café Moído Intenso', 'Café'], ['Café do Brasil', 'Café']])
    assert.equal(semDetalheNaLista(a), b);
  for (const n of ['Café em Cápsulas', 'Café Descafeinado Moído', 'Café Solúvel Descafeinado', 'Chocolate Culinário 70%', 'Chocolate Fundir Negro', 'Ovo Líquido', 'Papel de Alumínio', 'Massa com Ovo', 'Ovos'])
    assert.equal(semDetalheNaLista(n), n);
});
test('preço: variantes do mesmo pedido partilham as 3 compras mais recentes; outro produto tem as suas', () => {
  const nomes = { 1: 'Ovos Classe M', 2: 'Ovos Classe M/L', 3: 'Azeite' };
  const l = (sku_id, data) => ({ sku_id, data });
  const r = recentesPorPedido([l(1, '2026-12-15'), l(1, '2026-12-02'), l(1, '2026-11-18'), l(2, '2026-06-22'), l(3, '2026-01-02')], (id) => nomes[id]);
  assert.deepEqual(r.map((x) => x.data), ['2026-12-15', '2026-12-02', '2026-11-18', '2026-01-02']);
});
