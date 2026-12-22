import test from 'node:test';
import assert from 'node:assert/strict';
import { talaoDoSite } from '../src/ingest/lidlSite.js';

const base = { instante: '2026-01-05T10:20:44', numero: 'FS 000000001/000123', atcud: 'ABCDEFGH-000123' };
const linhas = ['            EUR', 'MACA TESTE            1,00 B', '  0,500 kg x 2,00   EUR/kg', '   Promoção Lidl Plus      -0,20', '   Promoção     -0,10',
  'IOGURTE TESTE 70%  0,65   x 3    1,95 B', '------------', 'PAO TESTE  2,00 A', '  DESCONTO 20%     -0,40', 'Saco de Papel 0,15 A', 'Sacos Prendas XXL 1,00 A'];

test('talão do site: peso, quantidade, vários descontos na mesma linha, etiqueta e saco', () => {
  const d = talaoDoSite({ ...base, total: 5.4, linhas });
  assert.equal(d.itens.length, 5);
  const [maca, iog, pao, saco, prendas] = d.itens;
  assert.equal(maca.linha_peso, '0,500 kg x 2,00 EUR/kg');
  assert.equal(maca.desconto_direto, 0.3);
  assert.deepEqual([iog.descricao_original, iog.quantidade, iog.preco_unitario, iog.valor], ['IOGURTE TESTE 70%', 3, 0.65, 1.95]);
  assert.deepEqual([pao.is_clearance, pao.desconto_direto, maca.is_clearance], [true, 0.4, false]);
  assert.deepEqual([saco.is_non_product, prendas.is_non_product], [true, false]);
});
test('talão do site: soma errada, linha estranha, anulação ou cabeçalho em falta → não grava', () => {
  assert.throws(() => talaoDoSite({ ...base, total: 9, linhas }), /não bate/);
  assert.throws(() => talaoDoSite({ ...base, total: 1, linhas: ['PAO 1,00 A', 'coisa nova'] }), /não reconhecida/);
  assert.throws(() => talaoDoSite({ ...base, total: 1, linhas: ['PAO 1,00 A', 'PAO -1,00 A'] }), /não reconhecida/);
  assert.throws(() => talaoDoSite({ ...base, numero: null, total: 1, linhas: ['PAO 1,00 A'] }), /cabeçalho/);
});

test('cupom que paga quase a compra toda é desconto da compra; os de 10% ficam nas linhas', () => {
  const t = (linhas, total) => talaoDoSite({ instante: '2024-01-02T10:00:00', numero: 'FS 1/2', total, linhas });
  const g = t(['LEITE 10,00 B', 'Desconto Lidl Plus -9,80', 'ARROZ 5,00 B', 'Desconto Lidl Plus -4,90', 'MILHO 1,00 A', 'Desconto Lidl Plus -0,98'], 0.32);
  assert.equal(g.desconto_global, 15.68);
  assert.deepEqual(g.itens.map((i) => i.desconto_direto), [0, 0, 0]);
  const p = t(['LEITE 10,00 B', 'Desconto Lidl Plus -1,00', 'ARROZ 5,00 B', 'Desconto Lidl Plus -0,50', 'MILHO 1,00 A', 'Desconto Lidl Plus -0,10'], 14.4);
  assert.equal(p.desconto_global, 0);
  assert.equal(p.itens[0].desconto_direto, 1);
});
