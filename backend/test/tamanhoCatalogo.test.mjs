import test from 'node:test';
import assert from 'node:assert/strict';
import { extrairFormato, formatoEscrito } from '../src/normaliza/formato.js';
import { lerPorBase, tamanhoNoNome, tamanhoCatalogo, zonaContinente, zonaAuchan } from '../src/normaliza/tamanhoCatalogo.js';

const f = (n) => { const x = tamanhoNoNome(n); return x && `${x.formato_valor}${x.unidade_base}`; };

test('sem tamanho escrito: o talão conta 1 unidade, o catálogo não inventa', () => {
  assert.deepEqual(extrairFormato('Vinho Tinto Monte Velho'), { unidade_base: 'un', formato_valor: 1 });
  assert.equal(formatoEscrito('Vinho Tinto Monte Velho'), null);
  assert.deepEqual(tamanhoCatalogo({ nome: 'Vinho Tinto Monte Velho', preco: 4.99 }), { formato: null, unidade_base: null, formato_valor: null, preco_por_base: null });
});

test('escritas dos nomes do Auchan', () => {
  assert.equal(f('Azeitona Verde Auchan Recheada C/Pimento 350(200)G'), '0.2kg');
  assert.equal(f('Atum em Óleo 750(650)g'), '0.65kg');
  assert.equal(f('Chá Salutem Infusão Naturventre 10 Saquetas'), '10un');
  assert.equal(f('Detergente Máquina Loiça 80PASTILHAS'), '80un');
  assert.equal(f('Magnésio 50cps'), '50un');
  assert.equal(f('Detergente Roupa Líquido 105d'), '105un');
  assert.equal(f('Pimento Verde Kg'), '1kg');
  assert.equal(f('Alface Frisada Un'), '1un');
  assert.equal(f('Vitamina D 1000 Mulher'), null);
  assert.equal(f('Televisor 3D Samsung'), null);
});

test('página do Continente', () => {
  const html = '<span class="ct-pdp--unit col-pdp--unit">\n emb. 50 gr\n</span><div class="pwc-tile--price-secondary ">\n59,80&euro;/kg\n</div>';
  assert.deepEqual(tamanhoCatalogo({ nome: 'Pinhão Continente', preco: 2.99, ...zonaContinente(html) }), { formato: '0.05kg', unidade_base: 'kg', formato_valor: 0.05, preco_por_base: 59.8 });
  const pag = (u, p) => zonaContinente(`<span class="ct-pdp--unit col-pdp--unit">${u}</span><span class="pwc-tile--price-primary">1<span class="decimalPrice">,19&euro;</span>${p}</span></div>`);
  assert.equal(tamanhoCatalogo({ nome: 'Banana', preco: 1.19, ...pag('Quant. M&iacute;nima = 600 gr (3 un)', '/kg') }).preco_por_base, 1.19);
  assert.equal(tamanhoCatalogo({ nome: 'Bijou', preco: 0.15, ...pag('Quant. M&iacute;nima = 6 un', '') }).preco_por_base, 0.15);
  assert.equal(tamanhoCatalogo({ nome: 'Rolo de Cozinha', preco: 1.09, ...pag('2 rolos = 4 rolos', '') }).formato, '4un');
  assert.equal(tamanhoCatalogo({ nome: 'Livro', preco: 12, embalagem: 'emb. 1 un' }).formato, '1un');
});

test('página do Auchan: €/kg publicado, contagem e produto ao quilo', () => {
  const z = (t) => zonaAuchan(`<span class="auc-measures--price-per-unit">${t}</span>`);
  assert.equal(tamanhoCatalogo({ nome: 'Azeitona 350(200)G', preco: 1.39, ...z('6.95 &euro;/Kg') }).preco_por_base, 6.95);
  assert.equal(tamanhoCatalogo({ nome: 'Queijo Fatias', preco: 2.49, ...z('12.45 &euro;/Kg') }).formato, '0.2kg');
  assert.equal(tamanhoCatalogo({ nome: 'Guardanapos', preco: 1.09, ...z('0.01 &euro;/un') }).formato, null); // arredondado demais
  const kg = zonaAuchan('<span class="auc-measures--avg-weight">Quant. M&iacute;nima = 300g (1 un)</span><span class="auc-measures--price-per-unit">1.05 &euro;/un</span><div data-unit-measure="KG">');
  assert.deepEqual(tamanhoCatalogo({ nome: 'Pimento Verde', preco: 3.49, ...kg }), { formato: '1kg', unidade_base: 'kg', formato_valor: 1, preco_por_base: 3.49 });
  assert.equal(lerPorBase('0,00 €/kg'), null);
});
