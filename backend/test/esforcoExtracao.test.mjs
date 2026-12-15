// Leitura do talão: 1.ª passagem com pouco raciocínio (rápida), correção com mais.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { extrairFatura } from '../src/ingest/extract.js';
import { chatCompletion } from '../src/openrouter.js';
import { config } from '../src/config.js';

async function capturar(fn) {
  const orig = globalThis.fetch;
  let corpo;
  globalThis.fetch = async (_u, o) => {
    corpo = JSON.parse(o.body);
    return { ok: true, json: async () => ({ choices: [{ message: { content: '{"itens":[]}' } }] }) };
  };
  try { await fn(); } finally { globalThis.fetch = orig; }
  return corpo;
}

test('1.ª leitura usa esforcoExtracao; a correção usa esforcoCorrecao', async () => {
  const a = await capturar(() => extrairFatura({ imageBase64: 'x', mime: 'image/jpeg' }));
  assert.deepEqual(a.reasoning, { effort: config.openrouter.esforcoExtracao });
  const b = await capturar(() => extrairFatura({ imageBase64: 'x', mime: 'image/jpeg', correcao: 'soma não bate' }));
  assert.deepEqual(b.reasoning, { effort: config.openrouter.esforcoCorrecao });
});

test('as outras chamadas não enviam reasoning (contrato antigo)', async () => {
  const c = await capturar(() => chatCompletion({ messages: [], model: 'm' }));
  assert.equal('reasoning' in c, false);
});
