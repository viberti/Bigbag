// Reenvio automático das fotos de talão (frontend/src/v2/talaoEnvio.js) com servidor e Cache API de mentira.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
globalThis.navigator ??= { onLine: true }; // o Node 20 (o do servidor) não tem navigator

const guardadas = new Map(); const eventos = {};
const alvo = { addEventListener: (n, f) => { (eventos[n] ||= new Set()).add(f); }, removeEventListener: (n, f) => eventos[n]?.delete(f) };
globalThis.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
globalThis.caches = { open: async () => ({
  put: async (u, r) => { guardadas.set(u, r); }, match: async (u) => { if (lerFalha) throw new Error('leitura'); return guardadas.get(u)?.clone(); },
  delete: async (u) => guardadas.delete(u), keys: async () => [...guardadas.keys()].map((u) => ({ url: `http://x${u}` })) }) };
globalThis.window = { caches: globalThis.caches, ...alvo };
globalThis.document = { visibilityState: 'visible', ...alvo };
let rede, estado, perder, pedidos, jobs, lerFalha = false;
globalThis.fetch = async (_u, o) => {
  if (!rede) throw new Error('sem rede');
  const envio = o.body.get('envio'); pedidos.push(envio);
  if (estado !== 202) return new Response('{}', { status: estado });
  jobs.add(envio);
  if (perder) { perder = false; throw new Error('resposta perdida'); }
  return new Response(JSON.stringify({ job_id: 1 }), { status: 202 });
};
const E = await import('../../frontend/src/v2/talaoEnvio.js');
const foto = () => new File(['abc'], 'talao.jpg', { type: 'image/jpeg' });
const pausa = (ms = 30) => new Promise((r) => { setTimeout(r, ms); });
beforeEach(async () => { rede = true; estado = 202; perder = false; pedidos = []; jobs = new Set(); lerFalha = false; for (const t of await E.taloesPorEnviar()) await E.descartarTalao(t.id); });

test('sem rede guarda; quando a rede volta vai sozinha e avisa a tela', async () => {
  rede = false;
  const parar = E.reenvioAutomatico('v2');
  let avisos = 0; const calar = E.aoMudarEnvio(() => { avisos += 1; });
  await E.enviarTalao(foto(), 'v2'); await E.enviarTalao(foto(), 'v2');
  assert.deepEqual((await E.taloesPorEnviar()).map((t) => t.estado), ['falhou', 'falhou']);
  rede = true; eventos.online.forEach((f) => f());
  await pausa();
  assert.equal((await E.taloesPorEnviar()).length, 0);
  assert.equal(jobs.size, 2); assert.equal(guardadas.size, 0); assert.ok(avisos >= 2);
  parar(); calar();
  assert.equal(eventos.online.size, 0);
});

test('resposta perdida: o reenvio leva o mesmo id', async () => {
  perder = true;
  assert.equal(await E.enviarTalao(foto(), 'v2'), false);
  assert.equal(await E.reenviarPendentes('v2'), true);
  assert.equal(pedidos.length, 2); assert.equal(jobs.size, 1);
});

test('foto de uma sessão anterior (só na cache) também vai', async () => {
  guardadas.set('/__talao_envio/local-1-abcdefghij', new Response(foto(), { headers: { 'Content-Type': 'image/jpeg', 'X-Nome': 'a.jpg' } }));
  lerFalha = true;
  assert.equal(await E.reenviarPendentes('v2'), true); // não se leu: fica guardada, nunca se apaga
  assert.equal(guardadas.size, 1);
  lerFalha = false;
  await E.reenviarPendentes('v2');
  assert.deepEqual(pedidos, ['local-1-abcdefghij']); assert.equal(guardadas.size, 0);
});

test('ficheiro recusado não se repete sozinho; servidor em baixo sim', async () => {
  estado = 413; await E.enviarTalao(foto(), 'v2');
  assert.equal((await E.taloesPorEnviar())[0].recusado, true);
  await E.reenviarPendentes('v2'); assert.equal(pedidos.length, 1);
  await E.descartarTalao((await E.taloesPorEnviar())[0].id);
  estado = 503; await E.enviarTalao(foto(), 'v2');
  assert.equal(await E.reenviarPendentes('v2'), false);
  estado = 202; assert.equal(await E.reenviarPendentes('v2'), true);
});

test('dois reenvios ao mesmo tempo enviam uma vez; descartada a meio não volta', async () => {
  rede = false; await E.enviarTalao(foto(), 'v2'); rede = true;
  const [{ id }] = await E.taloesPorEnviar();
  await Promise.all([E.reenviarPendentes('v2'), E.repetirTalao(id, 'v2'), E.reenviarPendentes('v2')]);
  assert.equal(pedidos.length, 1);
  rede = false; const p = E.enviarTalao(foto(), 'v2');
  await E.descartarTalao((await E.taloesPorEnviar())[0].id); await p;
  assert.equal((await E.taloesPorEnviar()).length, 0);
});

test('foto guardada antes de ser preparada: não se reenvia nesta sessão e segue com o mesmo id', async () => {
  estado = 202; rede = true;
  const id = await E.guardarTalao(foto());
  assert.equal(guardadas.size, 1);
  assert.equal((await E.taloesPorEnviar()).length, 0);
  await E.reenviarPendentes('v2'); assert.equal(pedidos.length, 0);
  assert.equal(await E.enviarTalao(foto(), 'v2', null, id), true);
  assert.deepEqual(pedidos, [id]); assert.equal(guardadas.size, 0);
});
