import test from 'node:test';
import assert from 'node:assert/strict';
import { ondeIr, precosPorLoja } from '../src/normaliza/ondeIr.js';
const L = ['Lidl', 'Aldi', 'Continente'];
const c = (loja, ppb, pu = ppb, unidade = 'kg', o = {}) => ({ loja, data: '2026-12-01', ppb, pu, unidade, pef: 0, ...o });
const it = (id, compras, o = {}) => ({ id, nome: `p${id}`, quantidade: 1, compras, promos: [], ...o });

test('compara por kg com o MESMO tamanho: a embalagem grande não fica cara', () => {
  const r = precosPorLoja(it(1, [c('Lidl', 2, 2), c('Aldi', 1.8, 9)]), new Set(L)); // Aldi: saco de 5 kg
  assert.ok(r.lojas.get('Aldi').custo < r.lojas.get('Lidl').custo);
});
test('preço muito diferente é outro produto: vende, mas não conta como barato', () => {
  const r = precosPorLoja(it(1, [c('Lidl', 4), c('Aldi', 20), c('Continente', 4.2)]), new Set(L));
  assert.equal(r.lojas.get('Aldi').compara, false);
  assert.equal(r.lojas.get('Aldi').custo, r.habitual);
});
test('linha sem peso no talão não serve de preço por kg', () => {
  const r = precosPorLoja(it(1, [c('Lidl', 0.9, 0.9, 'kg', { pef: 1 }), c('Aldi', 8)], { unidade: 'kg', qtd_medida: 2 }), new Set(L));
  assert.equal(r.lojas.get('Lidl').compara, false); assert.equal(r.lojas.get('Aldi').custo, 16);
});
test('promoção em vigor baixa o preço do mercado, e só conta na mesma unidade', () => {
  const x = it(1, [c('Lidl', 2), c('Aldi', 1.9)], { promos: [{ loja: 'Lidl', por_base: 1.5, unidade_base: 'kg' }, { loja: 'Aldi', por_base: 0.1, unidade_base: 'un' }] });
  const r = precosPorLoja(x, new Set(L));
  assert.equal(r.lojas.get('Lidl').custo, 1.5); assert.ok(r.lojas.get('Lidl').promo); assert.equal(r.lojas.get('Aldi').promo, undefined);
});
test('mais produtos ganha a um pouco mais barato; o que falta vale o preço habitual', () => {
  const r = ondeIr([1, 2, 3, 4, 5].map((i) => it(i, i <= 2 ? [c('Aldi', 1.9), c('Lidl', 2)] : [c('Lidl', 2)])), L);
  assert.equal(r.mercados[0].loja, 'Lidl'); assert.equal(r.mercados[0].tem, 5);
  const aldi = r.mercados.find((m) => m.loja === 'Aldi'); assert.equal(aldi.faltam, 3); assert.ok(aldi.total > 9);
  assert.equal(aldi.mais_barato, 2); assert.equal(r.dupla, null);
});
test('duas paragens só quando rende', () => {
  const r = ondeIr([1, 2, 3, 4].map((i) => it(i, i < 3 ? [c('Aldi', 6), c('Lidl', 10)] : [c('Aldi', 10), c('Lidl', 6)])), L);
  assert.deepEqual([...r.dupla.lojas].sort(), ['Aldi', 'Lidl']); assert.equal(r.dupla.poupa, 8);
});
test('poucos dados: sem conselho, e diz o que falta', () => {
  const r = ondeIr([it(1, [c('Lidl', 2)]), it(2, [])], L);
  assert.deepEqual(r.mercados, []); assert.deepEqual(r.sem_dados, ['p2']);
});
test('mercado que a casa já não visita fica de fora', () => {
  assert.equal(precosPorLoja(it(1, [c('Auchan', 1)]), new Set(L)), null);
});
test('comprado noutra unidade: vende lá, mas não compara', () => {
  const r = precosPorLoja(it(1, [c('Aldi', 3), c('Continente', 3.2), c('Lidl', 0.5, 0.5, 'un')]), new Set(L));
  assert.equal(r.lojas.get('Lidl').compara, false); assert.equal(r.lojas.get('Lidl').custo, r.habitual);
});
test('promoção de outra variedade, muito mais cara, não entra', () => {
  const r = precosPorLoja(it(1, [c('Aldi', 0.7)], { promos: [{ loja: 'Lidl', por_base: 1.55, unidade_base: 'kg' }] }), new Set(L));
  assert.equal(r.lojas.has('Lidl'), false);
});
test('quase iguais → empate', () => {
  const r = ondeIr([1, 2, 3].map((i) => it(i, [c('Aldi', 5), c('Lidl', 5.05)])), L);
  assert.equal(r.empate, 'Lidl');
});
