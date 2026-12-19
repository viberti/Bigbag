import test from 'node:test';
import assert from 'node:assert/strict';
import { comprasRecentes } from '../../frontend/src/v2/comprasRecentes.js';

const hoje = new Date(2026, 11, 19, 23, 30);
const n = (loja, data, total) => ({ loja, data, total });

test('agrupa por loja, soma e ordena pelo gasto', () => {
  const r = comprasRecentes([n('Lidl', '2026-12-19', '10.50'), n('Aldi', '2026-12-17', 30), n('Lidl', '2026-12-14', 5)], hoje);
  assert.equal(r.compras, 3);
  assert.equal(r.total, 45.5);
  assert.deepEqual(r.lojas.map((l) => [l.nome, l.vezes]), [['Aldi', 1], ['Lidl', 2]]);
});

test('7 dias a contar com hoje: dia 13 entra, dia 12 não', () => {
  const r = comprasRecentes([n('A', '2026-12-13', 1), n('B', '2026-12-12', 2)], hoje);
  assert.deepEqual(r.lojas.map((l) => l.nome), ['A']);
});

test('atravessa o mês; sem data ou sem notas não rebenta', () => {
  assert.equal(comprasRecentes([n('A', '2026-12-30', 1)], new Date(2027, 0, 3)).compras, 1);
  assert.equal(comprasRecentes([n('A', null, 1)], hoje).compras, 0);
  assert.deepEqual(comprasRecentes(null, hoje), { total: 0, compras: 0, lojas: [] });
});
