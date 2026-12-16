import { test } from 'node:test';
import assert from 'node:assert/strict';
import { extrairFormato, precoPorBase } from '../src/normaliza/formato.js';
import { expandirAbreviaturas, separarCadeia } from '../src/normaliza/abreviaturas.js';

test('formato simples em gramas → kg', () => {
  const f = extrairFormato('BOL DIGESTIVE AVEIA CNT 425GR');
  assert.equal(f.unidade_base, 'kg');
  assert.equal(f.formato_valor, 0.425);
  assert.equal(precoPorBase({ preco_liquido: 1.39 }, f), 3.2706); // 1,39 / 0,425
});

test('manteiga 250g → €/kg', () => {
  const f = extrairFormato('MANTEIGA C/ SAL CONTINENTE 250G');
  assert.equal(f.formato_valor, 0.25);
  assert.equal(precoPorBase({ preco_liquido: 1.99 }, f), 7.96);
});

test('multipack 4X115G → 0,46 kg', () => {
  const f = extrairFormato('IOG MYTHOS CNT COCO 4X115G');
  assert.equal(f.unidade_base, 'kg');
  assert.equal(f.formato_valor, 0.46);
});

test('item a peso com €/kg impresso usa o valor da fatura', () => {
  const f = extrairFormato('LOMBINHOS DE FRANGO 0,540 kg x 6,19 EUR/kg');
  assert.equal(f.unidade_base, 'kg');
  assert.equal(f.quantidadeKg, 0.54);
  assert.equal(precoPorBase({ preco_liquido: 3.34, quantidade: 1 }, f), 6.19);
});

test('item a peso com símbolo € e sem "x" (Mercadona): "2,426 kg 1,20 €/kg"', () => {
  const f = extrairFormato('BANANA 2,426 kg 1,20 €/kg');
  assert.equal(f.unidade_base, 'kg');
  assert.equal(f.quantidadeKg, 2.426);
  assert.equal(f.precoKg, 1.2);
  assert.equal(precoPorBase({ preco_liquido: 2.91, quantidade: 1 }, f), 1.2);
});

test('€/kg impresso mas mal-formado (Lidl): "BANANA B kg x1,056 1,19 EUR/kgEUR"', () => {
  const f = extrairFormato('BANANA B kg x1,056 1,19 EUR/kgEUR');
  assert.equal(f.unidade_base, 'kg');
  assert.equal(f.precoKg, 1.19);
  // alvo kg (unidade autoritativa do SKU) → usa o €/kg impresso
  assert.equal(precoPorBase({ preco_liquido: 1.26, quantidade: 1 }, f, 'kg'), 1.19);
});

test('multipack com "*" (Continente): "LEITE M/GORDO CNT 6*1L"', () => {
  const f = extrairFormato('(A) LEITE M/GORDO CNT 6*1L');
  assert.equal(f.unidade_base, 'L');
  assert.equal(f.formato_valor, 6); // 6 × 1L
  assert.equal(precoPorBase({ preco_liquido: 5.16, quantidade: 1 }, f, 'L'), 0.86);
});

test('multipack "*" em ml: "LEITE UHT 3*200ML"', () => {
  const f = extrairFormato('LEITE UHT M/GORDO CNT 3*200ML');
  assert.equal(f.unidade_base, 'L');
  assert.equal(f.formato_valor, 0.6); // 3 × 200ml = 0,6L
  assert.equal(precoPorBase({ preco_liquido: 0.94, quantidade: 1 }, f, 'L'), 1.5667);
});

test('€/L impresso: "SUMO LARANJA 1,29 €/L"', () => {
  const f = extrairFormato('SUMO LARANJA 1,29 €/L');
  assert.equal(f.unidade_base, 'L');
  assert.equal(precoPorBase({ preco_liquido: 2.58, quantidade: 1 }, f, 'L'), 1.29);
});

test('"2K" no arroz = 2 kg → €/kg', () => {
  const f = extrairFormato('ARO ARROZ LONGO COMUM 2K');
  assert.equal(f.unidade_base, 'kg');
  assert.equal(f.formato_valor, 2);
  assert.equal(precoPorBase({ preco_liquido: 2.5 }, f), 1.25); // 2,50 / 2 kg
});

test('"1,5K" → 1,5 kg; "1LT" → 1 L; não confunde "330 ML"', () => {
  assert.equal(extrairFormato('FEIJAO PRETO 1,5K').formato_valor, 1.5);
  assert.equal(extrairFormato('LEITE UHT 1LT').unidade_base, 'L');
  const ml = extrairFormato('AGUA 330 ML');
  assert.equal(ml.unidade_base, 'L');
  assert.equal(ml.formato_valor, 0.33);
});

test('peso sem unidades "1,170 X 1,29" → kg × €/kg', () => {
  const f = extrairFormato('BANANA 1,170 X 1,29');
  assert.equal(f.unidade_base, 'kg');
  assert.equal(f.quantidadeKg, 1.17);
  assert.equal(f.precoKg, 1.29);
});

test('multipack "4X115G" NÃO é confundido com peso sem unidades', () => {
  const f = extrairFormato('IOG MYTHOS CNT COCO 4X115G');
  assert.equal(f.formato_valor, 0.46); // continua multipack → 0,46 kg
});

test('unidades: 16UN → €/unidade individual', () => {
  const f = extrairFormato('CREPES CONTINENTE SIMPLES 16UN');
  assert.equal(f.unidade_base, 'un');
  assert.equal(f.formato_valor, 16);
  assert.equal(precoPorBase({ preco_liquido: 3.99 }, f), 0.2494); // 3,99/16
});

test('sem formato → unidade, €/un = líquido', () => {
  const f = extrairFormato('NATAS PARA CULINARIA');
  assert.equal(f.unidade_base, 'un');
  assert.equal(precoPorBase({ preco_liquido: 0.79 }, f), 0.79);
});

test('volume em litros', () => {
  const f = extrairFormato('AZEITE VR SELECÇÃO PT 0,75L');
  assert.equal(f.unidade_base, 'L');
  assert.equal(f.formato_valor, 0.75);
  assert.equal(precoPorBase({ preco_liquido: 5.39 }, f), 7.1867);
});

test('expandir abreviaturas e separar cadeia', () => {
  assert.equal(expandirAbreviaturas('BOL DIGESTIVE AVEIA'), 'Bolacha DIGESTIVE AVEIA');
  assert.equal(expandirAbreviaturas('QJ MOZZARELLA'), 'Queijo MOZZARELLA');
  assert.equal(expandirAbreviaturas('MANTEIGA C/ SAL'), 'MANTEIGA com SAL');
  const sep = separarCadeia('MANTEIGA C/ SAL CONTINENTE 250G');
  assert.equal(sep.cadeiaToken, 'CONTINENTE');
  assert.ok(!/CONTINENTE/.test(sep.semCadeia));
});

test('precoPorBase com alvo do SKU: café 250g + alvo kg → €/kg', () => {
  const f = extrairFormato('CAFE LOTE CAFET M GROS CNT 250G');
  assert.equal(f.unidade_base, 'kg');
  assert.equal(precoPorBase({ preco_liquido: 2.91 }, f, 'kg'), 11.64); // 2,91 / 0,25
});

test('precoPorBase com alvo kg mas SEM peso na descrição → null (honesto)', () => {
  const f = extrairFormato('CAFE NOIDO ENCORPADO'); // sem peso
  assert.equal(precoPorBase({ preco_liquido: 2.95 }, f, 'kg'), null);
});

test('precoPorBase com alvo un + contagem do pacote (18UN) → €/unidade', () => {
  const f = extrairFormato('OVOS SOLO CLASSE M/L CNT 18UN');
  assert.equal(precoPorBase({ preco_liquido: 4.79, quantidade: 1 }, f, 'un'), 0.2661); // 4,79 / 18
});

test('precoPorBase sem alvo = comportamento antigo (usa a unidade do formato)', () => {
  const f = extrairFormato('BOL DIGESTIVE AVEIA CNT 425GR');
  assert.equal(precoPorBase({ preco_liquido: 1.39 }, f), precoPorBase({ preco_liquido: 1.39 }, f, 'kg'));
});

test('precoPorBase: pacote com peso na descrição E quantidade fracionária (peso) → não duplica', () => {
  const f = extrairFormato('MARMELADA CONTINENTE 500G'); // kg, 0.5
  // q=0,5 é o peso mal gravado, não 0,5 embalagens → conta 1 embalagem
  assert.equal(precoPorBase({ preco_liquido: 2.37, quantidade: 0.5 }, f, 'kg'), 4.74); // 2,37 / 0,5
});

test('precoPorBase: produce a balcão com peso na quantidade (sem peso na descrição) → €/kg', () => {
  const f = extrairFormato('ALPERCE'); // sem peso → un
  assert.equal(precoPorBase({ preco_liquido: 2.05, quantidade: 0.514 }, f, 'kg'), 3.9883); // 2,05 / 0,514
});

test('MLEITE é meia de leite (café da loja), não leite de embalagem', async () => {
  const { grupoDeNome } = await import('../src/normaliza/categoria.js');
  assert.match(expandirAbreviaturas('MLEITE DESC C/LEI MG'), /^Meia de Leite/);
  assert.doesNotMatch(expandirAbreviaturas('LEITE M/GORDO CNT 6*1L'), /Meia/);
  assert.equal(grupoDeNome('Meia de Leite Descafeinado'), 'bebidas');
  assert.equal(grupoDeNome('Leite Meio Gordo'), 'lacticinios');
});

test('abreviaturas que davam nomes trocados (revisão de 2026-12-16)', () => {
  const e = expandirAbreviaturas;
  assert.match(e('CAFE MOIDO INTENSO CNT INT 10'), /Intensidade 10/);
  assert.doesNotMatch(e('BETERRABA INT COZIDA'), /Intensidade/);
  assert.match(e('P RALADO ALHO SALSA'), /^Pão Ralado ALHO/);
  assert.match(e('REQUEIJÃO OV CAB PD 200G'), /Ovelha e Cabra/);
  assert.match(e('GUARD CNT 2F COCKTAIL 100UN'), /^Guardanapos/);
  assert.match(e('SP AMAC PEN FÁCIL JB'), /Amaciador de Cabelo/);
  assert.match(e('NOV. BIFE PA'), /^Novilho BIFE/);
  assert.match(e('VT COUTADA VELHA PREMIUM REG.AL'), /^Vinho Tinto COUTADA/);
});
