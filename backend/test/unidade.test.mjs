// Decisão de unidade_base: formato determinístico vs. LLM, com guarda de
// categorias contadas (ovos, sabonete). Lógica pura — corre sem BD/LLM.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { decidirUnidadeBase } from '../src/normaliza/matcher.js';

test('petisco de cachorro é por pacote, ração é por kg', () => {
  for (const n of ['DENTAL STICKS CAES MEDIOS', 'Mini Stick Dental', 'Snacks Dentários para Cães Adultos', 'Biscoito para Cão 180G']) assert.equal(decidirUnidadeBase({ nome_canonico: n, unidade_base: 'kg' }, extrairFormato(n), n), 'un', n);
  for (const n of ['Ração para Cães 3KG', 'Fio Dentário 50G']) assert.equal(decidirUnidadeBase({ nome_canonico: n, unidade_base: 'kg' }, extrairFormato(n), n), 'kg', n);
});
import { extrairFormato } from '../src/normaliza/formato.js';

test('peso explícito ganha ao LLM: DIOSPIRO 350G → kg (não un)', () => {
  const c = { nome_canonico: 'Diospiro', categoria: 'Frutas', unidade_base: 'un' };
  assert.equal(decidirUnidadeBase(c, extrairFormato('DIOSPIRO MOLE 350 G')), 'kg');
});

test('multipack 4X125G é 500 g no total → kg', () => {
  const c = { nome_canonico: 'Iogurte Grego', categoria: 'Laticínios', unidade_base: 'un' };
  const fmt = extrairFormato('IOGURTE GREGO 4X125G');
  assert.equal(fmt.unidade_base, 'kg');
  assert.equal(fmt.formato_valor, 0.5);
  assert.equal(decidirUnidadeBase(c, fmt), 'kg');
});

test('volume explícito → L: CHAMPO 400ML', () => {
  const c = { nome_canonico: 'Champô', categoria: 'Higiene', unidade_base: 'un' };
  assert.equal(decidirUnidadeBase(c, extrairFormato('CHAMPO 400ML')), 'L');
});

test('guarda de contados: OVOS com calibre 53-63G → fica un', () => {
  const c = { nome_canonico: 'Ovos de Galinha M', categoria: 'Ovos', unidade_base: 'un' };
  const fmt = extrairFormato('OVOS M CLASSE 53-63G');
  assert.equal(fmt.unidade_base, 'kg'); // o parser apanha um peso...
  assert.equal(decidirUnidadeBase(c, fmt), 'un'); // ...mas a guarda mantém un
});

test('guarda de contados: SABONETE 90G → fica un', () => {
  const c = { nome_canonico: 'Sabonete Aloe', categoria: 'Higiene', unidade_base: 'un' };
  assert.equal(decidirUnidadeBase(c, extrairFormato('SABONETE 90G')), 'un');
});

test('sem peso/volume no formato → usa unidade do LLM', () => {
  const c = { nome_canonico: 'Escova de Dentes', categoria: 'Higiene', unidade_base: 'un' };
  assert.equal(decidirUnidadeBase(c, extrairFormato('ESCOVA DENTES MEDIA')), 'un');
});

test('peça cortada sem peso na nota → kg (MAMÃO PARTIDO), apesar do LLM dizer un', () => {
  const c = { nome_canonico: 'Mamão', categoria: 'Frutas e Legumes', unidade_base: 'un' };
  // sem formato de peso, mas "PARTIDO" indica peça a peso → kg (ppb fica null honesto)
  assert.equal(decidirUnidadeBase(c, extrairFormato('MAMÃO PARTIDO'), 'MAMÃO PARTIDO'), 'kg');
  assert.equal(decidirUnidadeBase(c, extrairFormato('MELANCIA PARTIDA'), 'MELANCIA PARTIDA'), 'kg');
});
test('sem sinal de peça cortada → mantém un do LLM (alface vendida à unidade)', () => {
  const c = { nome_canonico: 'Alface', categoria: 'Frutas e Legumes', unidade_base: 'un' };
  assert.equal(decidirUnidadeBase(c, extrairFormato('ALFACE'), 'ALFACE'), 'un');
});

test('fallback un quando não há formato nem LLM', () => {
  assert.equal(decidirUnidadeBase({}, extrairFormato('PRODUTO QUALQUER')), 'un');
});

test('linha pesada na balança é sempre €/kg, mesmo que a IA diga litro', () => {
  const c = { nome_canonico: 'Ameixa', unidade_base: 'L' };
  assert.equal(decidirUnidadeBase(c, extrairFormato('AMEIXA'), 'AMEIXA', true), 'kg');
  assert.equal(decidirUnidadeBase(c, extrairFormato('AMEIXA'), 'AMEIXA'), 'L');
});
