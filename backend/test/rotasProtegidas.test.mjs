// Toda a rota de aplicação exige sessão. Em 2026-12-15 três rotas de /api/admin estavam declaradas
// ANTES do `use(requireAuth)` e respondiam a qualquer pessoa. Só os remédios são públicos de propósito.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import { requireAuth } from '../src/auth.js';

const PUBLICAS = new Set(['medicamento.js']);

test('nenhuma rota fica sem requireAuth', async () => {
  const pasta = new URL('../src/routes/', import.meta.url);
  let total = 0;
  for (const f of readdirSync(pasta).filter((x) => x.endsWith('.js') && !PUBLICAS.has(x))) {
    const m = await import(new URL(f, pasta));
    for (const r of Object.values(m).filter((x) => Array.isArray(x?.stack))) {
      let protegido = false;
      for (const camada of r.stack) {
        if (camada.handle === requireAuth) protegido = true;
        if (!camada.route) continue;
        total++;
        const ok = protegido || camada.route.stack[0]?.handle === requireAuth;
        assert.ok(ok, `${f}: ${Object.keys(camada.route.methods)} ${camada.route.path} sem requireAuth`);
      }
    }
  }
  assert.ok(total > 80, `só ${total} rotas vistas`);
});
