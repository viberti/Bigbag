// Depois de o MySQL reiniciar, o login pede a chave pública do servidor; o driver só a pede
// se o deixarmos (ver hostLocal em src/db.js). Sem ligação à BD: o pool não liga ao ser criado.
import test from 'node:test';
import assert from 'node:assert/strict';
import { getPool, closePool, hostLocal } from '../src/db.js';
import { config } from '../src/config.js';

test('só a própria máquina conta como local', () => {
  for (const h of ['127.0.0.1', 'localhost', 'LOCALHOST', '::1']) assert.equal(hostLocal(h), true, h);
  for (const h of ['89.58.29.220', 'db.exemplo.com', '127.0.0.1.exemplo.com', '', undefined]) assert.equal(hostLocal(h), false, String(h));
});

test('o pool aceita o primeiro login depois de um reinício do MySQL local', async () => {
  const antes = config.db.host;
  config.db.host = '127.0.0.1';
  try {
    const cfg = getPool().pool.config.connectionConfig;
    assert.equal(cfg.allowPublicKeyRetrieval, true);
  } finally { config.db.host = antes; await closePool(); }
});
