import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { lerProdutoAldi, diaLocal, lerTamanhoAldi, departamentoAldi, ramoAldi, precosAldi, fichaAldi } from '../src/normaliza/aldiNord.js';

const cfg = JSON.parse(readFileSync(new URL('../scripts/fontes_aldi.json', import.meta.url), 'utf8')).departamentos;
const img = (c) => [{ type: 'primary', url: `https://x/dam/products/${c}/1.png` }];
const mimosa = {
  objectID: '6170000', name: 'Leite Meio-gordo ', brandName: 'MIMOSA®', salesUnit: '1 l unidade - 1 l', assets: img('04_dairy/04-50_milk'),
  currentPrice: { priceValue: 1, basePrice: [{ basePriceValue: 1, basePriceScale: 'l' }], validFrom: 1758495600, validUntil: 0 },
  promotionPrices: [{ priceValue: 0.89, basePrice: [{ basePriceValue: 0.89, basePriceScale: 'l' }], validFrom: 1797811200, validUntil: 1798415999, validFromLocalDate: '2026-12-21', validUntilLocalDate: '2026-12-27' }],
};

test('preço normal (sem fim) e promoção futura ficam separados, com datas', () => {
  assert.deepEqual(precosAldi(mimosa).map((x) => [x.tipo, x.preco, x.valido_de, x.valido_ate]), [
    ['normal', 1, '2025-09-22', null], ['promocao', 0.89, '2026-12-21', '2026-12-27'],
  ]);
});

test('o preço atual repetido na lista de promoções conta uma vez; preço riscado é o normal', () => {
  const x = { priceValue: 0.69, strikePrice: { strikePriceValue: 0.89 }, validFrom: 1797206400, validUntil: 1797811199 };
  const r = precosAldi({ currentPrice: x, promotionPrices: [{ ...x, validFromLocalDate: '2026-12-14', validUntilLocalDate: '2026-12-20' }] });
  assert.equal(r.length, 1);
  assert.equal(r[0].preco_normal, 0.89);
  assert.equal(r[0].valido_ate, '2026-12-20');
});

test('dia local: a meia-noite de Lisboa no verão não recua um dia', () => {
  assert.equal(diaLocal(1757890800), '2025-09-15');
  assert.equal(diaLocal(0), null);
});

test('tamanho: embalagem, packs, contados; a peso e intervalos ficam sem tamanho', () => {
  const t = (s) => { const r = lerTamanhoAldi(s); return r && `${r.formato_valor}${r.unidade_base}`; };
  assert.equal(t('165 g unidade - 165 g'), '0.165kg');
  assert.equal(t('1.6 l pack - 1.6 l'), '1.6L');
  assert.equal(t('1,5 kg unidad'), '1.5kg');
  assert.equal(t('pack de 2 x 75 g'), '0.15kg');
  assert.equal(t('pack de 10 unidades'), '10un');
  assert.equal(t('10 cápsulas'), '10un');
  for (const s of ['kg - 1000 g', 'Kg - 1000 g', 'precio kg (a granel)', '1,2-1,5 kg embalagem - 1000 g', 'unidade', 'Vaso', 'conjunto de 3', '1 par']) assert.equal(t(s), null, s);
});

test('departamento: os dois formatos de caminho; plantas, roupa e brinquedos de animais fora', () => {
  assert.equal(departamentoAldi({ assets: img('16/16_85') }), '16-85');
  const ramo = (c) => ramoAldi({ assets: img(c) }, cfg);
  assert.equal(ramo('06_fresh-meat-fish/06-62_fresh-meat'), 'food');
  assert.equal(ramo('04/04_51'), 'food');
  assert.equal(ramo('16_household/16-06_detergents'), 'non_food');
  assert.equal(ramo('14_health/14-09_baby-products'), 'food');
  for (const c of ['08_fruits/08-27_plants', '13_fashion/13-16_x', '16_household/16-39_pet-care', '15_home/15-29_decorations', '17_x/17-32_toys']) assert.equal(ramo(c), null, c);
  assert.equal(ramoAldi({ assets: [], currentPrice: { basePrice: [{ basePriceScale: 'l' }] } }, cfg), 'indefinido');
  assert.equal(ramoAldi({ assets: [] }, cfg), null);
});

test('página → ficha: nome e marca limpos; página vazia → null', () => {
  const html = `<script id="__NEXT_DATA__" type="application/json">${JSON.stringify({ props: { apiData: JSON.stringify([{ res: mimosa }]) } })}</script>`;
  const f = fichaAldi(lerProdutoAldi(html), cfg);
  assert.deepEqual([f.sku_fonte, f.nome, f.marca, f.formato, f.product_type], ['6170000', 'Leite Meio-gordo', 'MIMOSA', '1L', 'food']);
  assert.equal(lerProdutoAldi('<html></html>'), null);
  const peso = fichaAldi({ ...mimosa, name: 'Costela de Porco', salesUnit: 'kg - 1000 g' }, cfg);
  assert.deepEqual([peso.formato, peso.unidade_base], [null, 'kg']);
});
