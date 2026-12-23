// As ROTAS da Despensa e do Comparar correm de ponta a ponta com uma BD de faz de conta: em 2026-12-23 foram publicadas sem os
// imports e davam erro 500, com todos os testes das regras a passar.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { getPool, closePool } from '../src/db.js';
import { produtoRouter } from '../src/routes/produto.js';

const linha = (sku_id, ean, sku_nome) => ({ sku_id, ean, sku_nome, grupo: 'lacticinios', unidade: 'kg', ppb: '3.98', fatura_id: 9, data: '2026-12-20', loja: 'Lidl' });
const linhas = [linha(1, '20003166', 'Iogurte Grego'), linha(2, '5601312508007', 'Iogurte Natural'), linha(3, null, 'Queijo Fresco')];
async function pedir(caminho, responder, metodo = 'get', req = {}) {
  const pool = getPool(), real = pool.query, sqls = [];
  pool.query = async (sql, p) => { sqls.push(sql); return [responder(sql, p) || []]; };
  const rota = produtoRouter.stack.find((c) => c.route?.path === caminho && c.route.methods[metodo]).route;
  const res = { codigo: 200, status(c) { this.codigo = c; return this; }, json(d) { this.dados = d; return this; } };
  try { await rota.stack.at(-1).handle({ query: {}, body: {}, params: {}, user: { id: 't' }, ...req }, res); } finally { pool.query = real; }
  return { ...res, sqls };
}
test.after(() => closePool());

test('GET /despensa/sugestoes: o último talão, sem o que já está na despensa', async () => {
  const r = await pedir('/despensa/sugestoes', (sql) => (/FROM despensa/.test(sql) ? [{ ean: null, sku_id: 1 }] : /AS sku_nome, s\.grupo/.test(sql) ? linhas : []));
  assert.equal(r.codigo, 200);
  assert.deepEqual(r.dados.itens.map((x) => x.sku_id), [2, 3]);
});
test('GET /comparaveis: agrupa por tipo o que tem nutrição', async () => {
  const r = await pedir('/comparaveis', (sql) => (/AS sku_nome, s\.grupo/.test(sql) ? linhas : /FROM base_local/.test(sql) ? [{ ean: '20003166' }, { ean: '5601312508007' }] : []));
  assert.equal(r.codigo, 200);
  assert.equal(r.dados.tipos[0].produtos.length, 2);
});
test('POST e DELETE de um produto sem código', async () => {
  const p = await pedir('/despensa', (sql) => (/FROM sku_normalizado/.test(sql) ? [{ nome: 'Queijo Fresco' }] : []), 'post', { body: { sku_id: 3 } });
  assert.equal(p.dados.id, 's3');
  const d = await pedir('/despensa/:ean', () => [], 'delete', { params: { ean: 's3' } });
  assert.ok(/WHERE sku_id = \?/.test(d.sqls[0]));
});
