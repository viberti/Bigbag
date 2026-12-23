import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sugestoesDespensa, tipoComparavel, produtosParaComparar, codigoDeProduto } from '../src/normaliza/compradosCasa.js';

const L = (fatura_id, sku_id, nome, ean = null) => ({ fatura_id, sku_id, nome, ean, grupo: 'mercearia', loja: 'Lidl', data: '2026-12-20' });

test('códigos: os da balança não são de produto; os de 8 dígitos do Lidl são', () => {
  assert.equal(codigoDeProduto('2012345678900'), false);
  assert.equal(codigoDeProduto('20003166'), true);
  assert.equal(codigoDeProduto(null), false);
});

test('despensa com itens: só o talão mais recente, sem repetir nem sugerir o que já lá está', () => {
  const linhas = [L(9, 1, 'Arroz'), L(9, 1, 'Arroz'), L(9, 2, 'Atum'), L(9, 3, 'Mel', '20003166'), L(9, 4, 'Café'), L(8, 5, 'Sal')];
  const r = sugestoesDespensa(linhas, { skus: new Set([2]), eans: new Set(['20003166']) });
  assert.deepEqual(r.itens.map((x) => x.nome), ['Arroz', 'Café']);
  assert.equal(r.loja, 'Lidl');
});

test('despensa vazia: junta os últimos talões até ao máximo; sem compras não há sugestões', () => {
  const linhas = [L(9, 1, 'Arroz'), L(8, 2, 'Atum'), L(7, 3, 'Mel')];
  assert.deepEqual(sugestoesDespensa(linhas, { vazia: true, max: 2 }).itens.map((x) => x.nome), ['Arroz', 'Atum']);
  assert.deepEqual(sugestoesDespensa([]).itens, []);
});

test('tipo: a família tem de concordar com o corredor', () => {
  assert.equal(tipoComparavel('Iogurte Grego Natural', 'laticinios').id, 'iogurte');
  assert.equal(tipoComparavel('Linhaça Dourada Moída', 'mercearia'), null);
  assert.equal(tipoComparavel('Croissant Folhado com Chocolate', 'padaria').id, 'padaria');
  assert.equal(tipoComparavel('Pão de Forma de 12 Cereais e Sementes', 'padaria').id, 'padaria');
});

test('comparar: uma linha por código, só com nutrição, tipos com 2 ou mais, preço da compra mais recente que o tenha', () => {
  const l = (ean, nome, grupo, ppb, marca) => ({ ean, nome, sku_nome: nome, grupo, ppb, unidade: 'kg', marca, loja: 'Lidl' });
  const linhas = [l('20003166', 'Iogurte Grego', 'lacticinios', null, 'Milbona'), l('20003166', 'Iogurte Grego', 'lacticinios', '3.98', 'Milbona'),
    l('5601312508007', 'Iogurte Natural', 'lacticinios', '1.90'), l('4006381333931', 'Iogurte de Coco', 'lacticinios', '2'), l('96385074', 'Queijo Gouda', 'lacticinios', '8')];
  const r = produtosParaComparar(linhas, new Set(['20003166', '5601312508007', '96385074']));
  assert.equal(r.length, 1); // o queijo está sozinho; o de coco não tem nutrição
  assert.deepEqual(r[0].produtos.map((p) => [p.nome, p.preco_base]), [['Iogurte Grego', 3.98], ['Iogurte Natural', 1.9]]);
});
