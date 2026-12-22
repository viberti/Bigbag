import test from 'node:test';
import assert from 'node:assert/strict';
import { talaoDoSite } from '../src/ingest/lidlSite.js';
import { distribuirDesconto, separarCupao } from '../src/ingest/reconcile.js';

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

test('cupom que paga quase a compra toda é desconto da compra: os produtos ficam com o preço de prateleira', () => {
  const d = talaoDoSite({ ...base, total: 0.42, linhas: ['LEITE 10,00 B', 'Desconto Lidl Plus -9,80', 'ARROZ 5,00 B', 'Desconto Lidl Plus -4,90',
    'MILHO 1,00 A', 'Desconto Lidl Plus -0,98', 'BANANA 5,00 B', 'Desconto Lidl Plus -4,90'] });
  const r = distribuirDesconto(d.itens, { descontoGlobal: 0, totalImpresso: d.total_impresso });
  assert.deepEqual(r.itens.map((i) => i.preco_liquido), [10, 5, 1, 5]);
  assert.equal(r.descontoGlobal, 20.58);
  assert.ok(r.extracaoBate);
});

test('talões de 2021-2024: IVA zero (D), "x24" sem espaço, ATCUD ainda sem código', () => {
  const d = talaoDoSite({ ...base, atcud: '0', total: 20.05, linhas: ['LEITE TESTE 0,78 x24 18,72 D', 'PAO TESTE 0,78 D', 'SACO REUTILIZAVEL 0,55 A'] });
  assert.deepEqual(d.itens.map((i) => [i.quantidade, i.taxa_iva, i.is_non_product]), [[24, 0, false], [1, 0, false], [1, 0.23, true]]);
  assert.equal(d.atcud, null);
});

test('linha que levou uns cêntimos a menos do cupão não vira promoção do produto', () => {
  const ls = [[9.84, 5.21], [5.99, 3.13], [4.99, 2.64], [4.69, 2.48], [3.79, 2.01], [3.19, 1.69], [2.99, 1.58]];
  const r = separarCupao(ls.map(([valor, desconto]) => ({ valor, desconto })));
  assert.deepEqual(r.proprios, [0, 0, 0, 0, 0, 0, 0]);
  assert.equal(r.cupao, 18.74);
});
