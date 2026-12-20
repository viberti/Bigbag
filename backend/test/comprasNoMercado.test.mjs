import test from 'node:test';
import assert from 'node:assert/strict';
import { compraNoMercado, mesmoProduto } from '../src/normaliza/comprasNoMercado.js';

const c = (sku_id, fatura_id, data, x = {}) => ({ sku_id, fatura_id, data, ppb: 2, pu: 1, pef: 0, saldo: 0, unidade: 'kg', ...x });

test('o produto mais comprado lá, com o preço da última compra dele', () => {
  const r = compraNoMercado([c(1, 9, '2026-12-10', { pu: 5 }), c(2, 8, '2026-12-01', { pu: 3 }), c(2, 7, '2026-11-01', { pu: 2 })]);
  assert.equal(r.compra.sku_id, 2); assert.equal(r.vezes, 2); assert.equal(r.preco.pu, 3);
});
test('duas linhas no mesmo talão são uma ida', () => {
  const r = compraNoMercado([c(1, 9, '2026-12-10'), c(1, 9, '2026-12-10'), c(2, 8, '2026-12-01'), c(2, 7, '2026-11-01')]);
  assert.equal(r.compra.sku_id, 2);
});
test('a peso: só serve €/kg a sério; sem ele fica sem preço, mas continua a ser comprado lá', () => {
  const semPeso = c(1, 9, '2026-12-10', { pef: 1 });
  assert.equal(compraNoMercado([semPeso], { peso: true }).preco, null);
  assert.equal(compraNoMercado([semPeso, c(2, 3, '2026-10-01', { ppb: 6 })], { peso: true }).preco.ppb, 6);
});
test('"já comprado lá" só para o mesmo tipo de produto', () => {
  for (const [a, b] of [['Muçarela', 'Queijo Mozzarella Light'], ['Creme de leite', 'Natas Frescas para Bater'], ['Papel toalha', 'Rolo de Cozinha Compacto'], ['Uvas', 'Uva Branca sem Grainha'], ['Espaguete', 'Spaghetti Fresco'], ['Massa', 'Massa Fusilli']]) assert.ok(mesmoProduto(a, b), `${a} = ${b}`);
  for (const [a, b] of [['Pizza', 'Queijo Ralado para Pizza'], ['Massa', 'Massa de Alho'], ['Aveia', 'Bolacha Digestive de Aveia'], ['Aveia', 'Creme Barrar Aveia Cacau'], ['Tomate', 'Tomate Pelado']]) assert.ok(!mesmoProduto(a, b), `${a} ≠ ${b}`);
});
test('liquidação e compras antigas não contam; nada lá → null', () => {
  assert.equal(compraNoMercado([c(1, 1, '2026-12-01', { saldo: 1 }), c(1, 2, '2024-01-01')], { desde: '2025-12-20' }), null);
  assert.equal(compraNoMercado([]), null);
});
