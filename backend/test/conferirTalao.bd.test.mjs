// E2E do "Confira este talão" contra o backend VIVO, com um talão de teste (2012) criado e apagado aqui.
// Correr no servidor: sudo -u dev node --env-file=.env --test test/conferirTalao.bd.test.mjs
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { getPool, closePool } from '../src/db.js';
import { assinarToken } from '../src/auth.js';

const pool = getPool();
const token = await assinarToken({ email: 'teste-conferir@bigbag.test', nome: 'Teste' });
const api = async (c, corpo) => {
  const r = await fetch(`http://127.0.0.1:4200${c}`, { method: corpo ? 'POST' : 'GET', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: corpo && JSON.stringify(corpo) });
  return { status: r.status, d: await r.json().catch(() => null) };
};
const [[antes]] = await pool.query('SELECT COUNT(*) n, SUM(needs_review) r FROM fatura');
const [[loja]] = await pool.query('SELECT loja_id id FROM fatura ORDER BY id DESC LIMIT 1');
const leitura = { data_compra: null, total_impresso: 5, itens: [{ quantidade: 2, preco_unitario: 1.5, valor: 1.5 }] };
const [f] = await pool.query(
  `INSERT INTO fatura (loja_id, data_compra, total_impresso, total_reconciliado, discrepancia, needs_review, extracao_json, metodo_extracao)
   VALUES (?, '2012-01-05', 5, 1.5, -3.5, 1, ?, 'vlm')`, [loja.id, JSON.stringify(leitura)]);
const id = f.insertId;
const [it] = await pool.query("INSERT INTO item (fatura_id, descricao_original, quantidade, preco_unitario, preco_liquido) VALUES (?, 'ZZ TESTE CONFERIR', 2, 1.5, 1.5)", [id]);

after(async () => {
  await pool.query('DELETE FROM item WHERE fatura_id = ?', [id]);
  await pool.query('DELETE FROM fatura WHERE id = ?', [id]);
  const [[depois]] = await pool.query('SELECT COUNT(*) n, SUM(needs_review) r FROM fatura');
  assert.deepEqual(depois, antes, 'os talões reais ficam como estavam');
  await closePool();
});

test('a lista marca o talão e o detalhe diz porquê', async () => {
  const n = (await api('/api/faturas')).d.notas.find((x) => x.id === id);
  assert.equal(Number(n.conferir), 1); assert.equal(Number(n.recente), 1);
  const { nota, itens } = (await api(`/api/faturas/${id}`)).d;
  assert.deepEqual(nota.duvida, { soma: { itens: 1.5, total: 5, falta: 3.5 }, total: false, data: true, linhas: [it.insertId], foto: null });
  assert.equal(itens.length, 1);
  assert.ok(!('extracao_json' in nota) && !('ficheiro_original' in nota));
});

test('confirmar: recusa dia impossível, corrige o dia, e só vale uma vez', async () => {
  assert.equal((await api(`/api/faturas/${id}/confirmar`, { data: '2999-01-01' })).status, 400);
  assert.equal((await api(`/api/faturas/${id}/confirmar`, { data: '2012-01-04' })).status, 200);
  const [[g]] = await pool.query("SELECT needs_review, data_compra, revisto_em, revisto_por FROM fatura WHERE id = ?", [id]);
  assert.equal(g.needs_review, 0); assert.equal(g.data_compra, '2012-01-04');
  assert.ok(g.revisto_em); assert.ok(g.revisto_por);
  assert.equal((await api(`/api/faturas/${id}/confirmar`, { data: '2012-01-01' })).status, 200);
  assert.equal((await pool.query('SELECT data_compra d FROM fatura WHERE id = ?', [id]))[0][0].d, '2012-01-04');
  assert.equal((await api(`/api/faturas/${id}`)).d.nota.duvida, undefined);
  assert.equal((await api('/api/faturas/999999999/confirmar', {})).status, 404);
});
