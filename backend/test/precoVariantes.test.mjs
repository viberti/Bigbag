import { test } from 'node:test';
import assert from 'node:assert/strict';
import { precosComparaveis as f } from '../src/precoVariantes.js';
const txt = (ls) => f(ls).map((x) => [x.preco, x.unidade, x.tamanho].join('|'));

test('embalados: todos ao preço da embalagem, tamanho quando o talão o diz (ketchup)', () => {
  assert.deepEqual(txt([{ ppb: null, pu: 1.05, unidade: 'L' }, { ppb: 13.5294, pu: 5.75, unidade: 'kg' }, { ppb: 1.6, pu: 1.6, unidade: 'un' }]),
    ['1.05||', '5.75||425 g', '1.6||']);
  assert.deepEqual(txt([{ ppb: 0.86, pu: 0.86, unidade: 'L' }, { ppb: 2, pu: 3, unidade: 'L' }]), ['0.86||1 L', '3||1,5 L']);
});
test('havendo um solto a peso, todos os que têm €/kg ficam em €/kg', () => {
  assert.deepEqual(txt([{ ppb: null, ppb_kg: 2.5, pu: 1.1, unidade: 'kg', solto: true }, { ppb: 5.96, pu: 1.49, unidade: 'kg' }, { ppb: null, pu: 1.2, unidade: 'kg' }, undefined]),
    ['2.5|kg|', '5.96|kg|', '1.2||', '||']);
});
test('€/base estimado não serve para dizer o tamanho; ovos à dúzia', () => {
  assert.deepEqual(txt([{ ppb: 4, pu: 2, unidade: 'kg', inf: 1 }, { ppb: 0.2, pu: 2.4, unidade: 'un', duzia: true }]), ['2||', '2.4|dúzia|']);
});
test('com desconto, o tamanho sai do valor pago (Heinz 605 ml: 4,99 pago a 3,99)', () => {
  assert.deepEqual(txt([{ ppb: 6.595, pu: 4.99, pago_peca: 3.99, unidade: 'L' }]), ['4.99||605 ml']);
});
