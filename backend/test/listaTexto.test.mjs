// Campo único da lista na v2: o que se escreve vira produtos (frontend/src/v2/listaTexto.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { lerProduto, lerTexto } from '../../frontend/src/v2/listaTexto.js';

test('vários produtos de uma vez, separados por vírgula', () => {
  assert.deepEqual(lerTexto('leite, pão ,, 6 iogurtes,'), [
    { nome: 'Leite', quantidade: 1 }, { nome: 'Pão', quantidade: 1 }, { nome: 'Iogurtes', quantidade: 6 }]);
  assert.deepEqual(lerTexto('  '), []);
});

test('número no princípio ou "x6" no fim é quantidade', () => {
  assert.deepEqual(lerProduto('6 leite'), { nome: 'leite', quantidade: 6 });
  assert.deepEqual(lerProduto('2x atum'), { nome: 'atum', quantidade: 2 });
  assert.deepEqual(lerProduto('leite x6'), { nome: 'leite', quantidade: 6 });
});

test('medida, percentagem e nomes com número ficam como foram escritos', () => {
  for (const n of ['2 kg batata', '2 kg de batata', '500 g fiambre', '1 litro de leite', '3 em 1 café', 'chocolate 70%', '7up', '0 leite', 'pão']) {
    assert.deepEqual(lerProduto(n), { nome: n, quantidade: 1 }, n);
  }
});

test('ovos: a lista conta dúzias', () => {
  assert.deepEqual(lerProduto('12 ovos'), { nome: 'ovos', quantidade: 1 });
  assert.deepEqual(lerProduto('24 ovos'), { nome: 'ovos', quantidade: 2 });
  assert.deepEqual(lerProduto('6 ovos'), { nome: '6 ovos', quantidade: 1 });
});
