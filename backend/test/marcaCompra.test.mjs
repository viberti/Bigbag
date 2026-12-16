import { test } from 'node:test';
import assert from 'node:assert/strict';
import { agruparFormas, marcaFalsa, marcaIndiferente, marcaLimpa, tamanhoSimples } from '../src/marcaCompra.js';
const r = (ls, j) => agruparFormas(ls, j).map((g) => `${g.marca}:${g.linhas.length}`);

test('marcas diferentes são formas diferentes; sem marca separa-se pela loja (ketchup)', () => {
  assert.deepEqual(r([{ loja: 'Mercadona' }, { loja: 'Lidl', marca: 'Heinz', impressa: true }, { loja: 'Lidl', marca: 'HEINZ', impressa: true }, { loja: 'Aldi' }]), ['null:1', 'Heinz:2', 'null:1']);
});
test('marca só pelo código de barras junta as compras sem código da mesma loja; marca impressa não', () => {
  assert.deepEqual(r([{ loja: 'Lidl' }, { loja: 'Lidl', marca: 'Milbona' }]), ['Milbona:2']);
  assert.deepEqual(r([{ loja: 'Mercadona' }, { loja: 'Mercadona', marca: 'Heineken', impressa: true }]), ['null:1', 'Heineken:1']);
});
test('fresco: uma forma só', () => assert.deepEqual(r([{ loja: 'A', marca: 'X' }, { loja: 'B' }], true), ['null:2']));
test('marca que é o próprio produto ou só a loja não conta', () => {
  assert.equal(marcaLimpa('Queijo Minas Frescal', 'Queijo Minas Frescal'), null);
  assert.equal(marcaLimpa('Pinsa', 'Pinsa'), null);
  assert.equal(marcaLimpa('Mercadona', 'Fiambre'), null);
  assert.equal(marcaLimpa('Continente Equilíbrio', 'Skyr'), 'Continente');
  assert.equal(marcaLimpa('Heinz', 'Ketchup'), 'Heinz');
});
test('tamanho só quando é um número com unidade', () => {
  assert.equal(tamanhoSimples('250 g'), '250 g'); assert.equal(tamanhoSimples('500 g (2 x 250 g)'), null); assert.equal(tamanhoSimples(null), null);
});
test('leite simples: a marca não importa; achocolatado, proteína e coco sim', () => {
  for (const n of ['Leite Meio Gordo', 'Leite Meio-Gordo UHT', 'Leite Magro', 'Leite sem Lactose Magro']) assert.ok(marcaIndiferente(n), n);
  for (const n of ['Leite Achocolatado', 'Leite Magro com Proteínas', 'Leite de Coco', 'Leite Condensado', 'Ketchup']) assert.ok(!marcaIndiferente(n), n);
});

test('marcaFalsa: descritores e insígnias não são marca; marcas reais ficam', () => {
  for (const m of ['Para', 'Ultra', 'Nº1', 'N/A', 'H.', 'C/ Chocolate', 'Cuida-T+', 'Seleção', 'América do Sul', 'LS', 'Mercadona', 'Pão De Queijo', '', null])
    assert.equal(marcaFalsa(m), true, String(m));
  for (const m of ['Milka', 'Nivea', 'Magnum', 'Nutella', 'Coca-Cola', 'Finish', 'Pingo Doce', 'Continente', 'Aro', 'W5', 'Rio Maior', 'Go Active'])
    assert.equal(marcaFalsa(m), false, m);
});
