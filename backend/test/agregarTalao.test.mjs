import { test } from 'node:test';
import assert from 'node:assert/strict';
import { agregarItensTalao as junta } from '../../frontend/src/produtoDisplay.js';
import { pesoDaLinha } from '../src/normaliza/formato.js';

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

test('peso comprado: soma as linhas; falta numa, não mostra', () => {
  assert.equal(junta([frango(5.1, { peso_kg: 0.8 }), frango(4.51, { peso_kg: 0.705 })])[0].peso_kg, 1.505);
  assert.equal(junta([frango(5.1, { peso_kg: 0.8 }), frango(4.51)])[0].peso_kg, null);
});
test('peso da linha: só quando a conta impressa bate com o pago', () => {
  const p = (linha_peso, preco, mais) => pesoDaLinha({ linha_peso, preco, unidade: 'kg', ...mais });
  assert.equal(p('1,185 kg x 1,19 EUR/kg', 1.41), 1.185);
  assert.equal(p('0,440 X 1,99', 0.88), 0.44);
  assert.equal(p('B kg x1,056 1,19 EUR/kg', 1.26), 1.056);
  assert.equal(p('1 kg x 1,19 EUR/kg', '1.00', { desconto: '0.19' }), 1);
  assert.equal(p('0,669 kg', 4.41), 0.669);
  assert.equal(p('1,185 kg x 1,19 EUR/kg', 3.5), null);
  assert.equal(p('15 kg x 0,15 EUR/kg', 2.25, { unidade: 'un' }), null);
  assert.equal(p(null, 1), null);
});
