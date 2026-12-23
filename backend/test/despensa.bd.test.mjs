// E2E da DESPENSA sem código de barras (migr. 107) e do Comparar, contra o backend VIVO (127.0.0.1:4200). Higiene: só apaga a linha
// que criou (um produto que não estava na despensa) e confirma no fim que a despensa ficou igual.
// Correr no servidor: sudo -u dev node --env-file=.env --test test/despensa.bd.test.mjs
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { getPool, closePool } from '../src/db.js';
import { assinarToken } from '../src/auth.js';

const BASE = process.env.TESTE_BASE || 'http://127.0.0.1:4200';
const pool = getPool();
const token = await assinarToken({ email: 'teste-despensa@bigbag.test', nome: 'Teste Despensa' });
async function api(caminho, metodo = 'GET', corpo) {
  const r = await fetch(`${BASE}/api/produto${caminho}`, { method: metodo, headers: { Authorization: `Bearer ${token}`, ...(corpo && { 'Content-Type': 'application/json' }) }, body: corpo && JSON.stringify(corpo) });
  return { status: r.status, dados: await r.json().catch(() => null) };
}
const foto = async () => (await pool.query('SELECT id, ean, sku_id FROM despensa ORDER BY id'))[0];
const antes = await foto();
const [[sku]] = await pool.query('SELECT s.id, s.nome_canonico AS nome FROM sku_normalizado s LEFT JOIN despensa d ON d.sku_id = s.id WHERE d.id IS NULL ORDER BY s.id LIMIT 1');

after(async () => {
  if (!antes.some((x) => x.sku_id === sku.id)) await pool.query('DELETE FROM despensa WHERE sku_id = ?', [sku.id]);
  assert.deepEqual(await foto(), antes, 'a despensa NÃO pode mudar com o teste');
  await closePool();
});

test('produto sem código: entra uma vez só, a v2 vê-o, a v1 não, e sai pelo id', async () => {
  const id = `s${sku.id}`;
  assert.equal((await api('/despensa', 'POST', { sku_id: sku.id })).dados.id, id);
  assert.equal((await api('/despensa', 'POST', { sku_id: sku.id })).status, 200);
  const v2 = (await api('/despensa?todos=1')).dados.produtos;
  assert.equal(v2.filter((x) => x.id === id).length, 1);
  assert.equal(v2.length, antes.length + 1);
  assert.equal(new Set(v2.map((x) => x.id)).size, v2.length, 'ids repetidos');
  assert.ok((await api('/despensa')).dados.produtos.every((x) => x.ean));
  assert.ok(!(await api('/despensa/sugestoes')).dados.itens.some((x) => x.sku_id === sku.id));
  assert.equal((await api(`/despensa/${id}`, 'DELETE')).status, 200);
  assert.deepEqual(await foto(), antes);
});

test('entradas inválidas são recusadas', async () => {
  assert.equal((await api('/despensa', 'POST', {})).status, 400);
  assert.equal((await api('/despensa', 'POST', { sku_id: 999999999 })).status, 404);
});

test('comparar: tipos com 2 produtos ou mais, todos com código', async () => {
  const { status, dados } = await api('/comparaveis');
  assert.equal(status, 200);
  assert.ok(dados.tipos.length > 0);
  for (const g of dados.tipos) { assert.ok(g.produtos.length >= 2); assert.ok(g.produtos.every((p) => /^\d{8,13}$/.test(p.ean) && p.nome)); }
});
