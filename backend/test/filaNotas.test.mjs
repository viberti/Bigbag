// Quando repetir a leitura de um talão, e a fila "um de cada vez" (naVez.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { esperaDepois, ESPERAS_MIN, libertarInterrompidos } from '../src/ingest/filaNotas.js';
import { naVez, aMesmaVez } from '../src/naVez.js';

test('serviço de IA em baixo: espera cada vez mais; leitura má: 3 tentativas; semRetry: nenhuma', () => {
  const fora = new Error('OpenRouter 503: overloaded');
  assert.deepEqual(ESPERAS_MIN.map((_, i) => esperaDepois(fora, i + 1)), ESPERAS_MIN);
  assert.equal(esperaDepois(fora, ESPERAS_MIN.length + 1), null);
  assert.equal(esperaDepois(new Error('OpenRouter 402: credit'), 4), ESPERAS_MIN[3]);
  assert.equal(esperaDepois(Object.assign(new TypeError('fetch failed')), 1), 1);
  const ma = new Error('JSON inválido');
  assert.equal(esperaDepois(ma, 1), 1); assert.equal(esperaDepois(ma, 3), null);
  assert.equal(esperaDepois(new Error('OpenRouter 400: bad'), 3), null);
  assert.equal(esperaDepois(Object.assign(new Error('OpenRouter 503'), { semRetry: true }), 1), null);
});

test('naVez: um de cada vez, por ordem; um erro chega a quem pediu e não pára a fila', async () => {
  const passos = []; const p = (n, ms) => async () => { passos.push(`+${n}`); await new Promise((r) => setTimeout(r, ms)); passos.push(`-${n}`); return n; };
  const a = naVez('t', p('a', 15)), b = naVez('t', async () => { throw new Error('b'); }), c = naVez('t', p('c', 1));
  await assert.rejects(b, /b/);
  assert.deepEqual([await a, await c], ['a', 'c']); assert.deepEqual(passos, ['+a', '-a', '+c', '-c']);
});

test('aMesmaVez: pedidos ao mesmo tempo partilham o trabalho; depois de acabar (ou falhar) volta a fazer-se', async () => {
  let n = 0; const fn = async () => { n += 1; await new Promise((r) => setTimeout(r, 5)); return { n }; };
  const [a, b, c] = await Promise.all([aMesmaVez('x', fn), aMesmaVez('x', fn), aMesmaVez('y', fn)]);
  assert.equal(a, b); assert.notEqual(a, c); assert.equal(n, 2);
  assert.equal((await aMesmaVez('x', fn)).n, 3); // nada fica guardado
  const mau = () => { throw new Error('caiu'); };
  await assert.rejects(Promise.all([aMesmaVez('z', mau), aMesmaVez('z', mau)]), /caiu/);
  assert.equal(await aMesmaVez('z', () => 7), 7); // um erro não fica preso
});

test('libertarInterrompidos: só quem começou antes do arranque e não está à espera da IA', async () => {
  const pedidos = []; const pool = { query: async (sql, v) => { pedidos.push([sql, v]); return [{ affectedRows: 1 }]; } };
  assert.equal(await libertarInterrompidos(pool, { arranque: 1700000000 }), 1);
  const [sql, v] = pedidos[0];
  assert.match(sql, /erro IS NULL/); assert.match(sql, /lease_em < FROM_UNIXTIME\(\?\)/);
  assert.doesNotMatch(sql, /lease_em = NULL|tentativas/);
  assert.equal(v[1], 1700000000);
  await libertarInterrompidos(pool); // por omissão: a hora a que este processo começou
  assert.ok(Math.abs(pedidos[1][1][1] - (Date.now() / 1000 - process.uptime())) <= 1.5);
});
