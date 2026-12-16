import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { lerEmbalagemLidl, lerPrecoBaseLidl, precoPorBaseLidl, precosLidl, fichaLidl } from '../src/normaliza/lidlPesquisa.js';

const cfg = JSON.parse(readFileSync(new URL('../scripts/fontes_lidl.json', import.meta.url), 'utf8'));
const HOJE = '2026-12-16';
const dia = (s) => Date.parse(`${s}T00:00:00Z`) / 1000;
const prod = (o = {}) => ({
  itemId: 11006339, title: 'Empanada de Atum', fullTitle: 'Empanada de Atum', canonicalUrl: '/p/x/p11006339',
  keyfacts: { wonCategoryPrimary: 'Mundos de necessidade/Alimentos e quase alimentos/Padaria/Pastelaria salgada' },
  storeStartDate: dia('2026-12-14'), storeEndDate: dia('2026-12-20'),
  regionsPrices: { 1: { currentPrice: { price: 3.19, oldPrice: 3.59, basePrice: { text: '1 kg = 6,65' }, packaging: { text: 'Unid. 480 g' }, startDate: '2026-12-10T16:07:50Z', endDate: '2026-12-20T23:59:59Z' } } }, ...o,
});
const comPreco = (p, o) => prod({ regionsPrices: { 1: { currentPrice: p } }, ...o });

test('tamanho da embalagem', () => {
  const t = (s) => { const r = lerEmbalagemLidl(s); return r && [r.formato_valor, r.unidade_base]; };
  assert.deepEqual(t('Unid. 480 g'), [0.48, 'kg']);
  assert.deepEqual(t('Emb. 10x20 g'), [0.2, 'kg']);
  assert.deepEqual(t('Pack 6x330 ml'), [1.98, 'L']);
  assert.deepEqual(t('1,5kg'), [1.5, 'kg']);
  assert.deepEqual(t('Cada emb. 0,75 L'), [0.75, 'L']);
  assert.deepEqual(t('Emb. 40 unid.'), [40, 'un']);
  assert.deepEqual(t('Vendido ao kg'), [null, 'kg']);
  for (const s of ['Cada emb.', 'Unid.', 'Pack', 'Cada emb. Vaso: 12 cm', 'Cada emb. 6 Peças', 'Cada emb. 100 ml (cada); 2 Unid.', '', null]) assert.equal(t(s), null, s);
});

test('preço por base do site, em qualquer escala', () => {
  assert.deepEqual(lerPrecoBaseLidl('100 ml = 6,65'), [{ valor: 66.5, unidade_base: 'L' }]);
  assert.deepEqual(lerPrecoBaseLidl('1 kg = 1.33'), [{ valor: 1.33, unidade_base: 'kg' }]);
  assert.deepEqual(lerPrecoBaseLidl('1 unid. = 0,40'), [{ valor: 0.4, unidade_base: 'un' }]);
  assert.equal(lerPrecoBaseLidl('1 L = 5,32; 1 L c/ LP = 5,05').length, 2);
  const g = lerEmbalagemLidl('Emb. 750 ml');
  assert.equal(precoPorBaseLidl(3.79, g, '1 L = 5,32; 1 L c/ LP = 5,05'), 5.0533);
  assert.equal(precoPorBaseLidl(2, lerEmbalagemLidl('Emb. 200 g'), '1 kg = 20,00'), 20); // peso escorrido: manda o site
  assert.equal(precoPorBaseLidl(1.19, lerEmbalagemLidl('Vendido ao kg'), null), 1.19);
});

test('o início é o da loja, não o dia da publicação', () => {
  assert.deepEqual(precosLidl(prod({ storeStartDate: dia('2026-12-18') }), HOJE).map((x) => [x.tipo, x.preco, x.preco_normal, x.valido_de, x.valido_ate]),
    [['promocao', 3.19, 3.59, '2026-12-18', '2026-12-20']]);
});

test('fim em 2050 = preço normal sem data de fim; produto que já saiu da loja não tem preço', () => {
  const p = { price: 2.89, packaging: { text: '800g' }, startDate: '2026-12-10T16:00:00Z', endDate: '2050-12-12T23:59:59Z' };
  assert.deepEqual(precosLidl(comPreco(p, { storeEndDate: null }), HOJE).map((x) => [x.tipo, x.valido_ate]), [['normal', null]]);
  assert.deepEqual(precosLidl(comPreco(p, { storeEndDate: dia('2026-12-06') }), HOJE), []);
});

test('preço Lidl Plus leva condição e a ficha fica com o preço normal', () => {
  const d = prod({ regionsPrices: { 1: { currentLidlPlusPrice: { price: { price: 1.59, oldPrice: 1.89, packaging: { text: 'Emb. 2 kg' }, startDate: '2026-12-10T15:00:00Z', endDate: '2026-12-20T23:59:59Z' } } } } });
  const [x] = precosLidl(d, HOJE);
  assert.equal(x.condicao, 'Lidl Plus'); assert.equal(x.preco_normal, 1.89); assert.equal(x.preco_por_base, 0.795);
  assert.equal(fichaLidl(d, cfg).preco, 1.89);
});

test('preço "recomendado" não é preço praticado', () => {
  const d = comPreco({ price: 3.79, recommendedPrice: 5.99, discount: { deletedPrice: 5.99, fromRecommendedPrice: true }, packaging: { text: 'Emb. 750 ml' }, startDate: '2026-12-10T15:00:00Z', endDate: '2026-12-20T23:59:59Z' });
  assert.equal(precosLidl(d, HOJE)[0].preco_normal, null);
  assert.equal(fichaLidl(d, cfg).preco, null);
});

test('ficha: marca só se estiver no título; ramo pela categoria; folhas não são rolos', () => {
  assert.equal(fichaLidl(prod({ brand: { name: 'QUALITÉ SUISSE' } }), cfg).marca, null);
  assert.equal(fichaLidl(prod({ fullTitle: 'DELUXE Empanada de Atum', brand: { name: 'DELUXE' } }), cfg).marca, 'DELUXE');
  const f = fichaLidl(prod(), cfg);
  assert.deepEqual([f.product_type, f.niveis, f.formato, f.preco, f.preco_por_base], ['food', ['Padaria', 'Pastelaria salgada'], '0.48kg', 3.59, 7.4792]);
  const cat = (c) => fichaLidl(prod({ keyfacts: { wonCategoryPrimary: `Mundos de necessidade/${c}` } }), cfg).product_type;
  assert.equal(cat('Alimentos e quase alimentos/Artigos para animais de estimação/Ração para gatos'), 'non_food');
  assert.equal(cat('Vinho, cerveja e bebidas espirituosas/Vinho'), 'food');
  const rolo = comPreco({ price: 0.79, packaging: { text: 'Cada emb. 120 Unid.' } }, { title: 'Rolo Cozinha 2 Folhas' });
  assert.equal(fichaLidl(rolo, cfg).formato, null);
});
