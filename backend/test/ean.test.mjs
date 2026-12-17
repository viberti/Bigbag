import { test } from 'node:test';
import assert from 'node:assert/strict';
import { eanValido } from '../src/ingest/produto.js';

test('EAN-13 válidos passam', () => {
  assert.equal(eanValido('4056489219781'), true); // molho de soja (no OFF)
  assert.equal(eanValido('5602384002813'), true); // queijo para barrar
});

test('EAN com dígito verificador errado é rejeitado', () => {
  assert.equal(eanValido('2056489219781'), false); // 1.º dígito mal lido (4→2)
  assert.equal(eanValido('5602384002814'), false); // último dígito alterado
});

test('comprimentos/entradas inválidas', () => {
  assert.equal(eanValido('123'), false);
  assert.equal(eanValido(''), false);
  assert.equal(eanValido(null), false);
  assert.equal(eanValido(undefined), false);
});

import { empresaAssertaMarca } from '../src/normaliza/ean.js';
test('marca pelo prefixo do EAN exige amostra mínima (caso goiabada Rainha→"Auchan")', () => {
  assert.equal(empresaAssertaMarca({ share: 1, n_produtos: 2 }), false);
  assert.equal(empresaAssertaMarca({ share: 1, n_produtos: 8 }), true);
  assert.equal(empresaAssertaMarca({ share: 0.5, n_produtos: 50 }), false);
  assert.equal(empresaAssertaMarca(null), false);
});
