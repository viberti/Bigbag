import test from 'node:test';
import assert from 'node:assert/strict';
const guardado = new Map();
globalThis.localStorage = { getItem: (k) => guardado.get(k) ?? null, setItem: (k, v) => guardado.set(k, String(v)), removeItem: (k) => guardado.delete(k) };
const { lerMontar, gravarMontar, esquecerMontar } = await import('../../frontend/src/v2/montarGuardado.js');

test('os quadros ficam no telefone: cada resposta guarda a sua parte', () => {
  assert.deepEqual(lerMontar(), { habituais: [], sugestoes: [] });
  gravarMontar({ sugestoes: [{ nome: 'Leite', quantidade: 6 }] });
  gravarMontar({ habituais: [{ produto: 'Leite', vezes: 9 }] });
  assert.deepEqual(lerMontar(), { habituais: [{ produto: 'Leite', vezes: 9 }], sugestoes: [{ nome: 'Leite', quantidade: 6 }] });
});
test('uma resposta vazia não apaga os quadros conhecidos; sair da conta apaga', () => {
  gravarMontar({ habituais: [] });
  assert.equal(lerMontar().habituais.length, 1);
  gravarMontar({ sugestoes: [] });
  assert.equal(lerMontar().sugestoes.length, 0);
  esquecerMontar();
  assert.deepEqual(lerMontar(), { habituais: [], sugestoes: [] });
});
test('conteúdo estragado ou sem armazenamento não rebenta', () => {
  guardado.set('bb_v2_montar', '{"habituais":5');
  assert.deepEqual(lerMontar(), { habituais: [], sugestoes: [] });
  guardado.set('bb_v2_montar', 'null');
  assert.deepEqual(lerMontar(), { habituais: [], sugestoes: [] });
});
