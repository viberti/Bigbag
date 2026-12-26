// Terceira rodada da revisão (2026-12-26): painel só a pedido e código aprovado ligado às compras.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { comMemoria } from '../src/dashboard.js';
import { cadeiaDaFonte, cadeiaDasCompras, linhasParaLigar } from '../src/normaliza/ligarCompras.js';

test('painel: calcula uma vez, mostra o guardado e refaz em fundo só quando é velho', async () => {
  let n = 0, t = 0;
  const p = comMemoria(async () => { n += 1; const v = n; await null; return { v }; }, { ttl: 10, agora: () => t });
  assert.deepEqual(await Promise.all([p(), p()]), [{ v: 1, cacheado: false }, { v: 1, cacheado: false }]);
  assert.deepEqual(await p(), { v: 1, cacheado: true });
  t = 11;
  assert.deepEqual(await p(), { v: 1, cacheado: true }); // velho: mostra já
  await new Promise((r) => setTimeout(r, 5));
  assert.equal(n, 2);
  assert.equal((await p()).v, 2);
  assert.deepEqual(await p({ forcar: true }), { v: 3, cacheado: false });
});

test('painel: um cálculo falhado não fica guardado', async () => {
  let n = 0;
  const p = comMemoria(async () => { if (++n === 1) throw new Error('bd'); return { v: n }; });
  await assert.rejects(p());
  assert.equal((await p()).v, 2);
});

test('servidor não recalcula o painel sozinho', () => {
  assert.doesNotMatch(fs.readFileSync(new URL('../src/server.js', import.meta.url), 'utf8'), /panoramaDashboard/);
});

const linha = (x) => ({ descr: 'IOG GREGO', cadeia: 'Continente', quantidade: 1, preco_liquido: 2, ...x });

test('cadeia: a da proposta se lá se comprou, senão a da compra mais recente', () => {
  assert.equal(cadeiaDaFonte('auto-continente'), 'Continente');
  assert.equal(cadeiaDaFonte('pd-verbatim·auchan'), 'Pingo Doce');
  const l = [linha({ cadeia: 'Aldi' }), linha({})];
  assert.equal(cadeiaDasCompras(l, 'continente'), 'Continente');
  assert.equal(cadeiaDasCompras(l, 'auchan'), 'Aldi');
  assert.equal(cadeiaDasCompras([], 'auchan'), null);
});

test('liga só as compras da mesma cadeia, sem código, com preço de uma embalagem', () => {
  const l = [linha({ id: 1 }), linha({ id: 2, cadeia: 'Lidl' }), linha({ id: 3, ean: '1' }), linha({ id: 4, ean_ficha: '2' }),
    linha({ id: 5, linha_peso: '0,5 kg x 4' }), linha({ id: 6, preco_liquido: 2.2 }), linha({ id: 7, preco_liquido: 6 }), linha({ id: 8, quantidade: 3, preco_liquido: 6 })];
  const ids = (o) => linhasParaLigar(l, { cadeia: 'Continente', ...o }).map((x) => x.id);
  assert.deepEqual(ids({ precosLoja: [2.1] }), [1, 6, 8]);
  assert.deepEqual(ids({}), [1, 6, 8]); // sem preço da loja: o habitual da casa
  assert.deepEqual(ids({ precosLoja: [40] }), []);
});
