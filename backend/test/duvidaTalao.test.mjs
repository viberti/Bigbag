import { test } from 'node:test';
import assert from 'node:assert/strict';
import { duvidaTalao, diaCorrigido } from '../src/normaliza/duvidaTalao.js';

const lin = (quantidade, preco_unitario, valor) => ({ descricao_original: 'X', quantidade, preco_unitario, valor });
const base = { data: '2026-06-22', total: 27.91, total_reconciliado: 27.91, discrepancia: 0 };
const lida = { data_compra: '2026-06-22T08:47:32', total_impresso: 27.91, itens: [lin(1, null, 3), lin(2, 0.59, 1.18)] };

test('soma que não fecha diz quanto falta ou sobra', () => {
  assert.deepEqual(duvidaTalao({ ...base, total_reconciliado: 27.28, discrepancia: -0.63 }, lida).soma, { itens: 27.28, total: 27.91, falta: 0.63 });
  assert.equal(duvidaTalao({ ...base, discrepancia: 0.3 }, lida).soma.falta, -0.3);
  assert.equal(duvidaTalao(base, lida).soma, null);
});
test('data e total: só há dúvida quando se guardou outra coisa que não a lida', () => {
  const ok = duvidaTalao(base, lida);
  assert.equal(ok.data, false); assert.equal(ok.total, false);
  assert.equal(duvidaTalao(base, { ...lida, data_compra: null }).data, true);
  assert.equal(duvidaTalao(base, { ...lida, data_compra: '2023-06-22' }).data, true);
  assert.equal(duvidaTalao(base, { ...lida, total_impresso: null }).total, true);
});
test('linhas: aponta a que não bate com a quantidade; sem correspondência certa não aponta nenhuma', () => {
  const l = { ...lida, itens: [lin(1, null, 3), lin(2, 0.59, 0.59)] };
  assert.deepEqual(duvidaTalao(base, l, [{ id: 10 }, { id: 11 }]).linhas, [11]);
  assert.deepEqual(duvidaTalao(base, l, [{ id: 10 }]).linhas, []);
  assert.deepEqual(duvidaTalao(base, null, [{ id: 10 }]).linhas, []);
});
test('dia corrigido à mão: real, não futuro', () => {
  assert.equal(diaCorrigido('2026-12-20', '2026-12-22'), '2026-12-20');
  for (const v of ['2026-12-23', '2026-02-31', '1999-01-01', '20/12/2026', null, {}]) assert.equal(diaCorrigido(v, '2026-12-22'), null);
});
