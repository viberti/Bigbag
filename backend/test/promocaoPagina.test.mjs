import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dataCurta, promoPingoDoce, promoContinente, promosDaCategoria, categoriasContinente } from '../src/normaliza/promocaoPagina.js';

const HOJE = '2026-12-16';
const pd = (ate, p, a) => `<span class="product-promo-end">Promoção até ${ate}</span><span class="sales"> <span class="value" content="${p}"></span> € </span>${a ? `<span class="strike-through list"> <span class="value" content="${a}">` : ''}`;
const ct = (p, a, selo = 'superprice') => `<div class="x-badge-value-wrapper--${selo}">${a ? `<span class="strike-through pwc-tile--price-dashed"> <span class="value pwc-tile--price-value" content="${p}"> ${a}&euro; </span>` : ''}<span class="pwc-tile--price-primary">`;
const val = (d) => `{"price":"1","priceValidUntil":"${d}"}`;

test('data curta: o ano é o mais próximo de hoje', () => {
  assert.equal(dataCurta('Promoção até 27/12', HOJE), '2026-12-27');
  assert.equal(dataCurta('até 3/1', HOJE), '2027-01-03');
  assert.equal(dataCurta('até 30/12', '2027-01-02'), '2026-12-30');
  assert.equal(dataCurta('', HOJE), null);
});
test('Pingo Doce: preço anterior e data de fim', () => {
  const r = promoPingoDoce(pd('27/12', '5.99', '6.29'), HOJE);
  assert.equal(r.valido_ate, '2026-12-27');
  assert.equal(Number((5.99 * r.fator).toFixed(2)), 6.29);
  assert.equal(promoPingoDoce(pd('27/12', '5.99'), HOJE), null);
  assert.equal(promoPingoDoce(pd('10/12', '5.99', '6.29'), HOJE), null);
  assert.equal(promoPingoDoce('<span class="sales">', HOJE), null);
});
test('Continente: só com fim próximo, e nunca o preço recomendado', () => {
  assert.equal(promoContinente(val('2026-12-21') + ct('1.49', '1,69'), HOJE).valido_ate, '2026-12-21');
  assert.equal(promoContinente(val('2027-12-28') + ct('13.99', '17,59'), HOJE), null);
  assert.equal(promoContinente(val('2026-12-21') + ct('1.49', '1,69', 'pvpr'), HOJE), null);
  assert.equal(promoContinente(val('2026-12-21') + ct('1.49', null), HOJE), null);
});
test('categoria do Continente: só os produtos com preço riscado', () => {
  const tile = (u, x) => `data-product-tile-impression='{}'><a href="https://www.continente.pt/produto/${u}?a=1">${x}`;
  assert.deepEqual(promosDaCategoria(tile('a-1.html', ct('1.49', '1,69')) + tile('b-2.html', ct('2', null))), [{ url: 'https://www.continente.pt/produto/a-1.html', preco: 1.49 }]);
  assert.deepEqual(categoriasContinente('<a href="https://www.continente.pt/supermercado/talho/"><a href="https://www.continente.pt/supermercado/talho/ver-todos/"><a href="https://www.continente.pt/natal/">'), ['https://www.continente.pt/supermercado/talho/']);
});
