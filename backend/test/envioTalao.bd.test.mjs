// O mesmo envio de talão duas vezes = um job só. Não chama nenhum modelo: o job do teste já nasce terminado,
// e apaga-se no fim. Correr no servidor: sudo -u dev node --env-file=.env --test test/envioTalao.bd.test.mjs
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { getPool, closePool } from '../src/db.js';
import { assinarToken } from '../src/auth.js';
import { criarJob, jobDoEnvio } from '../src/ingest/filaNotas.js';

const pool = getPool(); const user = 'teste-envio@bigbag.test'; const envio = `zzteste-${randomUUID()}`;
const [r] = await pool.query("INSERT INTO fatura_job (usuario_id, ficheiro_original, mime, metodo, estado, envio) VALUES (?, '/nao/existe.jpg', 'image/jpeg', 'vlm', 'pronto', ?)", [user, envio]);
after(async () => { await pool.query('DELETE FROM fatura_job WHERE id = ?', [r.insertId]); await closePool(); });

test('reenvio pela rota devolve o job que já existe e não cria outro', async () => {
  const fd = new FormData(); fd.append('fatura', new File(['x'], 't.jpg', { type: 'image/jpeg' })); fd.append('envio', envio);
  const h = { Authorization: `Bearer ${await assinarToken({ email: user })}` };
  const resp = await fetch('http://127.0.0.1:4200/api/faturas', { method: 'POST', headers: h, body: fd });
  assert.equal(resp.status, 202);
  assert.equal((await resp.json()).job_id, r.insertId);
  const [[{ n }]] = await pool.query('SELECT COUNT(*) n FROM fatura_job WHERE usuario_id = ?', [user]);
  assert.equal(Number(n), 1);
});
test('a base de dados recusa o segundo, mesmo em simultâneo; outra pessoa não vê o job', async () => {
  await assert.rejects(criarJob(pool, { ficheiro: '/x', userId: user, envio }), { code: 'ER_DUP_ENTRY' });
  assert.equal(await jobDoEnvio(pool, 'outra@bigbag.test', envio), null);
});
