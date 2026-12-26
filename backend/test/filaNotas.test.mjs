// Quando repetir a leitura de um talão, e a fila "um de cada vez" (naVez.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { esperaDepois, ESPERAS_MIN } from '../src/ingest/filaNotas.js';
import { naVez } from '../src/naVez.js';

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
