import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { RESERVAS, comReserva, registrarModeloServido, modelosEmUso, avaliarModelos } from '../src/modelos.js';
import { familiaModelo } from '../src/ingest/verificarNomes.js';

test('todo o modelo em uso tem reserva, da mesma família', () => {
  for (const m of modelosEmUso()) {
    assert.ok(RESERVAS[m], `${m} sem reserva`);
    assert.equal(familiaModelo(RESERVAS[m]), familiaModelo(m));
  }
});

test('pedido leva titular + reserva; modelo desconhecido vai sozinho', () => {
  assert.deepEqual(comReserva('google/gemini-3.8-flash'), { models: ['google/gemini-3.8-flash', 'google/gemini-3.5-flash'] });
  assert.deepEqual(comReserva('x/y'), { model: 'x/y' });
});

test('custo fica no modelo que respondeu', () => {
  const p = 'google/gemini-3.8-flash';
  assert.equal(registrarModeloServido(p, 'google/gemini-3.8-flash-20260901'), p);
  assert.equal(registrarModeloServido(p, 'google/gemini-3.5-flash-20260101'), 'google/gemini-3.5-flash');
  assert.equal(registrarModeloServido(p, undefined), p);
});

test('aviso: retirado, a expirar; lista vazia não alarma', () => {
  const hoje = new Date('2026-12-15T00:00:00Z');
  const lista = [{ id: 'a/1' }, { id: 'a/2', expiration_date: '2027-01-28' }, { id: 'a/3', expiration_date: '2027-12-01' }];
  const av = avaliarModelos(['a/1', 'a/2', 'a/3', 'a/4'], lista, hoje);
  assert.deepEqual(av.map((x) => [x.modelo, x.motivo, x.dias]), [['a/2', 'expira', 44], ['a/4', 'retirado', undefined]]);
  assert.deepEqual(avaliarModelos(['a/1'], [], hoje), []);
});

test('nenhuma chamada directa ao OpenRouter sem reserva', () => {
  for (const f of ['perfil', 'produto', 'pesoImagem']) {
    const s = fs.readFileSync(new URL(`../src/ingest/${f}.js`, import.meta.url), 'utf8');
    assert.doesNotMatch(s, /\bmodel: config\.openrouter/);
  }
});
