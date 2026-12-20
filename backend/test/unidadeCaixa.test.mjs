// Preço por unidade de produtos em caixa (cápsulas, ovos, sacos) e regras do €/base.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { extrairFormato, precoPorBase, vendidoEmCaixa, comparaPorUnidade, pecasSoltas, pecasDaLinha } from '../src/normaliza/formato.js';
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

test('contagens e packs que o talão escreve à sua maneira (auditoria de preços 2026-12-16)', () => {
  const casos = [
    ['LT UHT MG 1LT*6 MIMOSA', 'L', 6], ['SUMO 200ML X4', 'L', 0.8], ['FIAMB PER EXT FF 120+30G IZIDO', 'kg', 0.15],
    ['CAFE NICOLA DESCAFEINADO 10 CAP', 'un', 10], ['ROLO COZINHA CONTINENTE 4R 2F', 'un', 4], ['PAP HIG 3F SCOT 9R', 'un', 9],
    ['PAPEL HIG. CNT 3F DECORADO 12R', 'un', 12], ['ROLO COZ CNT COMPACTO 2=4 2F', 'un', 4], ['PAP.HIG.AMOOS 3FOL. PACK 18-36', 'un', 18],
    ['WRAPS CLASSIC 6X25 CM', 'un', 6], ['CERV.C/ALC.CARLSBERG LATA 33', 'L', 0.33],
    // não confundir
    ['ARROZ 0,597 kg x 6,59', 'kg', 0.597], ['TOALHA 30X40 CM', 'un', 1], ['VELA 9R', 'un', 1], ['PAO 12-18', 'un', 1],
    ['CAPA CHUVA 2', 'un', 1], ['LATA 33 GR', 'kg', 0.033],
  ];
  for (const [d, u, v] of casos) assert.deepEqual([extrairFormato(d).unidade_base, extrairFormato(d).formato_valor], [u, v], d);
});
test('papel higiénico sem nº de rolos não finge que o pacote é um rolo', () => {
  assert.equal(linha({ nome_canonico: 'Papel Higiénico 4 Folhas', descricao_original: 'PAPEL HIGIÉNICO 4 FO', preco_liquido: 3.25 }), null);
  assert.equal(vendidoEmCaixa('Papel Higiénico Húmido'), false);
  assert.equal(vendidoEmCaixa('Papel Vegetal'), false);
});
test('pack de leite/água = N unidades soltas; minis e garrafões não', () => {
  for (const [d, n] of [['LEITE M/GORDO CNT 6*1L (R)', 6], ['LT UHT MG 1LT*6 MIMOSA', 6], ['LT UHT MG 1LT 6 AGROS', 6], ['AGUA LUSO 6X1,5L', 6],
    ['LEITE UHT 3*200ML', 1], ['S100% LARAN PD6X20CL', 1], ['LEITE MEIO GORDO', 1], ['LIXIVIA 2L', 1], ['MARTINI BIANCO 1 LT', 1], ['CERV.CORONITA 6 X 21CL', 1]])
    assert.equal(pecasSoltas(d), n, d);
});
test('leite sem "6x" no nome: as 6 garrafas vêm do €/L já deduzido', () => {
  const l = { descricao: 'LEITE MEIO GORDO', pago: 5.16, ppb: 0.86, inferido: 1, unidade: 'L', formato: 1 };
  assert.equal(pecasDaLinha(l), 6);
  assert.equal(pecasDaLinha({ ...l, inferido: 0 }), 1);
  assert.equal(pecasDaLinha({ ...l, pago: 0.86 }), 1);
  assert.equal(pecasDaLinha({ ...l, unidade: 'kg', formato: 0.2, pago: 6.49, ppb: 8.1125 }), 1);
});

test('pacote com o nome cortado ("LARANJA 6*"): o tamanho de uma peça não dá o €/L', () => {
  const o = { unidade_base: 'L', preco_liquido: 2.49, conteudo_valor: 0.5, conteudo_unidade: 'L' };
  assert.equal(linha({ ...o, descricao_original: 'SUMO 100% CNT EQ LARANJA 6*' }), null);
  assert.equal(linha({ ...o, descricao_original: 'SUMO 100% LARANJA' }), 4.98);
});
