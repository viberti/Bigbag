// Preço por unidade de produtos em caixa (cápsulas, ovos, sacos) e regras do €/base.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { extrairFormato, precoPorBase, vendidoEmCaixa, comparaPorUnidade } from '../src/normaliza/formato.js';
import { calcularPpb } from '../src/normaliza/ppb.js';
import { decidirUnidadeBase } from '../src/normaliza/matcher.js';
import { conteudoDoCatalogo } from '../src/normaliza/conteudo.js';

const linha = (o) => calcularPpb({ quantidade: 1, precos_com_iva: 1, unidade_base: 'un', formato_valor: 1, nome_canonico: '', ...o }).ppb;

test('cápsulas são sempre por unidade, mesmo que a IA diga kg', () => {
  assert.equal(decidirUnidadeBase({ nome_canonico: 'Café em Cápsulas', unidade_base: 'kg' }, extrairFormato('CAPS 100% ARAB.10UN')), 'un');
  assert.equal(vendidoEmCaixa('NICOLA CAPS CAFE ALUM'), true);
  assert.equal(vendidoEmCaixa('Amaciador Microcápsulas'), false);
});
test('caixa sem contagem não finge que é uma unidade; com ficha, conta', () => {
  const b = { nome_canonico: 'Café em Cápsulas', descricao_original: 'NICOLA CAPSULAS CAFE BOCAGE', preco_liquido: 5.99 };
  assert.equal(linha(b), null);
  assert.equal(linha({ ...b, conteudo_valor: 30, conteudo_unidade: 'un' }), 0.1997);
  assert.equal(linha({ nome_canonico: 'Ovos', descricao_original: 'OVOS', quantidade: 24, preco_liquido: 4.8 }), 0.2);
});
test('contagens impressas de formas estranhas', () => {
  for (const [d, n] of [['CAPS.NIC.DESCAF.1OUN', 10], ['OVOS DO SOLO M 30 UNI.', 30], ['OVO L EMB DZ ZEZEROVO', 12], ['OVOS GLASS DUNA GEMA 18', 18], ['X 45 Unidades', 45]])
    assert.deepEqual([extrairFormato(d).unidade_base, extrairFormato(d).formato_valor], ['un', n], d);
  assert.equal(extrairFormato('PEDRAS LIMAO 025 LT').formato_valor, 0.25);
  assert.equal(extrairFormato('BATATA 0,250 KG').formato_valor, 0.25);
  assert.equal(extrairFormato('CENOURA UNIVERSAL 2').formato_valor, 1);
});
test('saco do lixo compara-se por saco, não por litro de capacidade', () => {
  const f = extrairFormato('SACOS LIXO CONTINENTE 100L 10UN');
  assert.equal(precoPorBase({ preco_liquido: 1.49 }, f, 'un'), 0.149);
  assert.equal(decidirUnidadeBase({ nome_canonico: 'Saco Lixo', unidade_base: 'L' }, f), 'un');
});
test('ovo como ingrediente e ovo/sabonete líquidos são a peso/volume', () => {
  for (const n of ['Esparguete com Ovo', 'ESPARGUETE C/OVO 250G', 'Ovo Líquido', 'CLARA OVO PASTEURIZADA 1KG', 'CROISSANT CREME OVO', 'Sabonete Líquido'])
    assert.equal(comparaPorUnidade(n), false, n);
  for (const n of ['Ovos Classe M', 'OVO L EMB DZ', 'Sabonete de Jasmim']) assert.equal(comparaPorUnidade(n), true, n);
});
test('conteúdo vindo do catálogo: "1un" é omissão; desacordo não decide', () => {
  assert.equal(conteudoDoCatalogo([{ formato: '1un', nome: 'Cápsulas Bocage' }, { formato: '30un', nome: 'Bocage 30un' }]).valor, 30);
  assert.equal(conteudoDoCatalogo([{ formato: '1un', nome: 'Cápsulas' }]), null);
  assert.equal(conteudoDoCatalogo([{ formato: '30un', nome: '' }, { formato: '10un', nome: '' }]), null);
});
