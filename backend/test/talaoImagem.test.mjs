// Talão digital do Lidl lido da imagem, sem IA. As imagens são DESENHADAS aqui com as próprias letras do modelo e
// dados inventados (o repo é público: nunca um talão real), encolhidas e comprimidas como as verdadeiras.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import sharp from 'sharp';
import { abrirModelo, LARG, P, ALT } from '../src/ingest/letras.js';
import { lerTalaoImagem, resolverPalavra } from '../src/ingest/talaoImagem.js';
import { distribuirDesconto, validarLinhas } from '../src/ingest/reconcile.js';
import { preProcessarImagem } from '../src/ingest/imagem.js';

const letras = new Map(abrirModelo(JSON.parse(readFileSync(new URL('../src/ingest/letrasLidl.json', import.meta.url)))).map((m) => [m.c, m.m]));
const PASSO = 31;
async function desenhar(texto, { largura = 1080, qualidade = 80, manchar = null } = {}) {
  const ls = texto.split('\n'); const h = Math.max(ls.length * PASSO + 60, 2000); const px = Buffer.alloc(LARG * h, 255);
  ls.forEach((l, n) => [...l].forEach((c, i) => {
    if (c === ' ') return; const m = letras.get(c); assert.ok(m, `letra sem desenho: ${c}`);
    let min = 1, max = -1; for (const v of m) { min = Math.min(min, v); max = Math.max(max, v); }
    for (let y = 0; y < ALT; y++) for (let x = 0; x < P; x++) px[(30 + n * PASSO + y) * LARG + 8 + i * P + x] = Math.round(255 - 235 * Math.max(0, (m[y * P + x] - min) / (max - min)));
  }));
  if (manchar) { const [n, i] = manchar; for (let y = 8; y < 20; y++) for (let x = 4; x < 12; x++) px[(30 + n * PASSO + y) * LARG + 8 + i * P + x] = 120; }
  return sharp(px, { raw: { width: LARG, height: h, channels: 1 } }).resize({ width: largura }).jpeg({ quality: qualidade }).toBuffer();
}
const p = (nome, v) => `  ${nome.padEnd(37)}${v}`;
const T = [
  '       LIDL Cia - LISBOA', '      NIF:503340855  C.S. 498.880 EUR', '  FATURA SIMPLIFICADA', '  Original     Data de Venda:   2026-01-05',
  '  No : FS 000000126/000123', '  NIF...: 999999990', '                                         EUR',
  p('QUEIJO SCAMORZA BRANCO', ' 5,49 B'), '       Promoção Lidl Plus              -0,40', p('BANANA', ' 1,26 B'), '    1,136 kg x 1,11   EUR/kg',
  '  Promoção                           -0,10', '  IOGURTE SKYR NATURAL  0,65   x 3    1,95 B', p('CHOCOLATE EQUADOR 70%', ' 2,49 A'),
  '       DESCONTO 20%                    -0,50', p('QUEIJO GOUDA', ' 1,30 B'), '      2 x 0,65', p('Deposito 0.10', ' 0,10 F'), p('Saco de Papel', ' 0,15 A'),
  p('Total', '11,74'), p('DEPOSITO', ' 0,20'), p('MULTIBANCO', '11,54'), '    Taxa   Base Imp.    Val.Total   Val.IVA',
  '   A 23%      1,74           2,14       0,40', '   B  6%      8,96           9,50       0,54', '   F  0%      0,10           0,10       0,00',
  '  0420   000001/85            05.01.26   10:17', '',
].join('\n');
const ler = async (t, o) => { let porque = null; const d = await lerTalaoImagem(await desenhar(t, o), { aviso: (m) => { porque = m; } }); return { d, porque }; };

test('Lidl: lê a imagem inteira, no tamanho original e encolhida', async () => {
  for (const o of [{ largura: 1080 }, { largura: 1440, qualidade: 60 }, { largura: 420 }]) {
    const { d, porque } = await ler(T, o); assert.ok(d, `${o.largura}: ${porque}`);
    assert.deepEqual(d.itens.map((i) => i.descricao_original), ['QUEIJO SCAMORZA BRANCO', 'BANANA', 'IOGURTE SKYR NATURAL', 'CHOCOLATE EQUADOR 70%', 'QUEIJO GOUDA', 'Deposito 0.10', 'Saco de Papel', 'DEPOSITO']);
    assert.deepEqual(d.itens.map((i) => i.quantidade), [1, 1, 3, 1, 2, 1, 1, 1]);
    assert.deepEqual(d.itens.map((i) => i.is_non_product), [false, false, false, false, false, true, true, true]);
    assert.equal(d.itens[1].linha_peso, '1,136 kg x 1,11 EUR/kg'); assert.equal(d.itens[3].is_clearance, true);
    assert.equal(d.numero_fatura, 'FS 000000126/000123'); assert.equal(d.data_compra, '2026-01-05T10:17:00'); assert.equal(d.nif_comprador, '999999990'); assert.equal(d.total_impresso, 11.54);
    const r = distribuirDesconto(d.itens, { descontoGlobal: 0, totalImpresso: d.total_impresso, iva: 0 });
    assert.ok(r.extracaoBate); assert.equal(validarLinhas(d.itens).length, 0); assert.equal(r.itens[0].preco_liquido, 5.09);
  }
});

test('Lidl: à mínima dúvida vai para a IA', async () => {
  const L = T.split('\n'); const n = L.findIndex((l) => /GOUDA/.test(l));
  const casos = {
    'preço trocado': T.replace('5,49 B', '5,99 B'), 'falta um produto': T.replace(/.*GOUDA.*\n.*\n/, ''), 'peso não bate': T.replace('1,136', '1,236'),
    'taxa trocada': T.replace(' 2,49 A', ' 2,49 B'), 'linha desconhecida': T.replace(/( +)Deposito 0.10 .*/, '  VALE OFERTA                          -0,10'),
    'pagamento desconhecido': T.replace('MULTIBANCO', 'NUMERARIO '), 'datas diferentes': T.replace('05.01.26', '06.01.26'), 'cortado': L.slice(0, 12).join('\n'),
    'outra loja': T.replace('503340855', '500000000'), 'linha anulada': T.replace(' 1,26 B', '-1,26 B'),
  };
  for (const [nome, t] of Object.entries(casos)) assert.equal((await ler(t)).d, null, nome);
  // uma mancha em cima de uma letra do nome: as contas fecham na mesma, por isso ou o nome sai certo ou não sai nada
  for (const i of [2, 4, 7, 9]) { const { d } = await ler(T, { manchar: [n, i] }); assert.ok(!d || d.itens[4].descricao_original === 'QUEIJO GOUDA', `mancha na casa ${i}`); }
  assert.equal((await ler(T, { largura: 200 })).d, null, 'ilegível');
  assert.equal(await lerTalaoImagem(await sharp({ create: { width: 900, height: 1200, channels: 3, background: '#ddd' } }).jpeg().toBuffer()), null);
  assert.equal(await lerTalaoImagem(Buffer.from('não é imagem')), null);
});

test('letras gémeas decidem-se pela palavra; palavra mista não decide', () => {
  const l = (c, rival, folga = 0.05) => ({ c, rival, folga, s: 0.9 }); const ok = (t) => [...t].map((c) => l(c, '?', 0.5));
  const f = (x) => resolverPalavra(x).map((k) => k.c + (k.folga < 0.12 ? '?' : '')).join('');
  assert.equal(f([...ok('FL'), l('0', 'O'), ...ok('COS')]), 'FLOCOS'); assert.equal(f([...ok('1'), l('O', '0')]), '10');
  assert.equal(f([...ok('F'), l('í', 'i'), ...ok('o')]), 'Fio');
  assert.equal(f([...ok('Pe'), l('I', 'l'), ...ok('a')]), 'Pela'); assert.equal(f([...ok('7'), l('0', 'O'), ...ok('GR')]), '70?GR'); assert.equal(f([l('E', 'F'), ...ok('NA')]), 'E?NA');
});

test('para a IA, um talão comprido vai com a altura de sempre', async () => {
  const grande = await sharp({ create: { width: 1080, height: 9000, channels: 3, background: '#fff' } }).jpeg().toBuffer();
  const m = await sharp((await preProcessarImagem(grande)).buffer).metadata(); assert.deepEqual([m.width, m.height], [360, 3000]);
});
