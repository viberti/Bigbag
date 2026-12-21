import { test } from 'node:test';
import assert from 'node:assert/strict';
import { podeLigar } from '../src/normaliza/cadeiasIsoladas.js';

test('Lidl/Aldi/Mercadona: sem a marca impressa no talão, não se liga a outra loja', () => {
  assert.equal(podeLigar('Mercadona', 'PÃO INTEGRAL', { fonte: 'auchan', marca: 'C/ Massa Mãe e' }), false);
  assert.equal(podeLigar('Lidl', 'ARROZ PARA SUSHI', { fonte: 'auchan+continente', marca: 'Caçarola' }), false);
  assert.equal(podeLigar('Aldi', 'PERNA DE PATO', { fonte: 'continente', marca: null }), false);
});
test('com a marca impressa, liga-se', () => {
  assert.equal(podeLigar('Mercadona', 'COCA-COLA ZERO', { fonte: 'auchan+continente', marca: 'Coca-Cola' }), true);
  assert.equal(podeLigar('Lidl', 'NICOLA CAPSULAS CAFE BOCAGE', { fonte: 'auchan', marca: 'Nicola' }), true);
});
test('o catálogo da própria cadeia vale sempre; o de outra isolada não', () => {
  assert.equal(podeLigar('Lidl', 'GORGONZOLA DOP PICANTE', { fonte: 'lidl-fr', marca: 'Milbona' }), true);
  assert.equal(podeLigar('Mercadona', 'GORGONZOLA', { fonte: 'lidl-fr', marca: 'Milbona' }), false);
  assert.equal(podeLigar('Continente', 'GORGONZOLA', { fonte: 'lidl-fr', marca: 'Milbona' }), false);
  assert.equal(podeLigar('Pingo Doce', 'AZEITE GALLO', { fonte: 'mercadona+auchan', marca: 'Gallo' }), true);
  assert.equal(podeLigar('Pingo Doce', 'QUEIJO', { fonte: 'continente', marca: 'X' }), true);
});
