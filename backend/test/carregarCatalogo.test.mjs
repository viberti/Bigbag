// Carregamento do catálogo: em lotes, uma só vez por processo, e recupera de uma falha.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lotesCatalogo, umaVez, indexarTokens } from '../src/normaliza/resolverProduto.js';

const poolFalso = (n, lote) => {
  const linhas = Array.from({ length: n }, (_, i) => ({ id: (i + 1) * 3, nome: `p${i}` }));
  return { query: async (_sql, [ult]) => [linhas.filter((l) => l.id > ult).slice(0, lote)] };
};

test('lotes: todas as linhas, sem repetir nem saltar (incl. múltiplo exato e vazio)', async () => {
  for (const n of [0, 1, 5, 10, 11]) {
    const ids = [];
    for await (const r of lotesCatalogo(poolFalso(n, 5), 'nome', 5)) ids.push(...r.map((x) => x.id));
    assert.deepEqual(ids, Array.from({ length: n }, (_, i) => (i + 1) * 3));
  }
});

test('umaVez: pedidos em simultâneo partilham o carregamento; depois de falhar, tenta de novo', async () => {
  let n = 0;
  const f = umaVez(async () => { n++; await null; if (n === 1) throw new Error('bd'); return n; });
  const r = await Promise.allSettled([f(), f()]);
  assert.deepEqual(r.map((x) => x.status), ['rejected', 'rejected']);
  assert.equal(n, 1);
  assert.deepEqual(await Promise.all([f(), f()]), [2, 2]);
});

test('índice construído por lotes = índice de uma vez', () => {
  const l = [{ t: ['a', 'b'] }, { t: ['b'] }, { t: ['a', 'c', 'a'] }];
  const idx = indexarTokens(l.slice(0, 2));
  assert.deepEqual(indexarTokens(l, idx, 2), indexarTokens(l));
});
