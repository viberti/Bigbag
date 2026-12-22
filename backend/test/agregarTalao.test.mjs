import { test } from 'node:test';
import assert from 'node:assert/strict';
import { agregarItensTalao as junta } from '../../frontend/src/produtoDisplay.js';

const frango = (preco, mais = {}) => ({ sku_id: 1, produto: 'Peito de Frango', quantidade: 1, preco, ...mais });

test('o mesmo produto com pesos diferentes vira um item, com a soma certa', () => {
  const [a, ...resto] = junta([frango(5.1), { sku_id: 2, produto: 'Fraldinha', quantidade: 1, preco: 12.59 }, frango(4.51, { desconto_direto: 0.5 })]);
  assert.equal(resto.length, 1);
  assert.deepEqual([a.quantidade, a.preco, a.desconto_direto, a.unit, a.valores], [2, 9.61, 0.5, null, [5.1, 4.51]]);
});
test('preços iguais mantêm o preço de cada um; pack de 6 conta 6', () => {
  const [a] = junta([frango(2, { pecas: 6, preco: 6 }), frango(1)]);
  assert.deepEqual([a.quantidade, a.preco, a.unit], [7, 7, 100]);
});
test('não junta: produtos diferentes, códigos de barras diferentes, devoluções, sem produto conhecido', () => {
  assert.equal(junta([frango(1), frango(2, { sku_id: 9 })]).length, 2);
  assert.equal(junta([frango(1, { ean: '1' }), frango(2, { ean: '2' })]).length, 2);
  assert.equal(junta([frango(5), frango(-5)]).length, 2);
  assert.equal(junta([frango(1, { sku_id: null }), frango(2, { sku_id: null })]).length, 2);
});
test('leitura por conferir: fica uma linha por linha do papel', () => {
  assert.equal(junta([frango(5.1), frango(4.51)], { separar: true }).length, 2);
  assert.equal(junta([frango(5), frango(5)], { separar: true }).length, 1);
});
test('uma linha identificada identifica o conjunto', () => assert.equal(junta([frango(1), frango(2, { ean: '560' })])[0].ean, '560'));
