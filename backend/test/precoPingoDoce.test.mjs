import test from 'node:test';
import assert from 'node:assert/strict';
import { lerMedidaPD, lerPrecoPD } from '../src/normaliza/precoPingoDoce.js';

const pag = (medida, content, texto, lista) => `<h1 class="product-brand">X</h1><h1 class="product-unit-measure">${medida}</h1>
 <div class="prices"><span class="price-container"> <span class="sales">
 <span class="value" content="${content}"></span>
 ${texto} </span>${lista ? `<span class="strike-through list"> <span class="value" content="${lista}">` : ''}</div>`;

test('preço normal e em promoção (vale o preço de venda, não o riscado)', () => {
  assert.deepEqual(lerPrecoPD(pag('1 L | 0,9 €/L', '0.90', '0,90 &euro;', '1.00')),
    { preco: 0.9, preco_por_base: 0.9, unidade_base: 'L', formato_valor: 1, ao_quilo: false, formato: '1L' });
  assert.equal(lerPrecoPD(pag('0.5 Kg | 11,98 €/Kg', '5.99', '5,99 &euro;')).preco_por_base, 11.98);
});
test('vendido a peso: €/kg exato e preço da embalagem média', () => {
  const r = lerPrecoPD(pag('0.6 Kg', '4.99', '4,99 &euro;/Kg'));
  assert.equal(r.preco_por_base, 4.99); assert.equal(r.preco, 2.99); assert.equal(r.formato, '0.6kg'); assert.equal(r.ao_quilo, true);
});
test('indisponível (0,00 ou null) fica sem preço, com tamanho', () => {
  for (const r of [lerPrecoPD(pag('0.7 Kg', '0.00', '0,00 &euro;')), lerPrecoPD(pag('0.8 Kg', 'null', 'null/Kg'))]) {
    assert.equal(r.preco, null); assert.equal(r.preco_por_base, null); assert.equal(r.unidade_base, 'kg');
  }
});
test('packs, unidades e doses', () => {
  assert.deepEqual(lerMedidaPD('2 X1.75 L | 1,28 €/L'), { unidade_base: 'L', formato_valor: 3.5, declarado: 1.28 });
  assert.equal(lerPrecoPD(pag('96 Un | 0,01 €/Un', '1.29', '1,29 &euro;')).preco_por_base, 0.0134);
  assert.equal(lerPrecoPD(pag('40 Dos | 0,2 €/Dos', '7.99', '7,99 &euro;')).unidade_base, 'un');
});
test('página sem zona de preço → null', () => { assert.equal(lerPrecoPD('<html></html>'), null); });
