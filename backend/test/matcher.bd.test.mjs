// Integração do matcher de SKU: alias cache, criar vs. emparelhar, revisão.
// Stub do canonicalizar (sem LLM) → determinístico. Transação + ROLLBACK.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { getPool, closePool } from '../src/db.js';
import { resolverSku } from '../src/normaliza/matcher.js';

// marca-sentinela ZZTESTMARCA: os candidatos são filtrados por marca, logo
// nenhum SKU real (que tem outra marca) entra → teste isolado da BD partilhada.
const stub = (desc) => {
  if (/ilegivel/i.test(desc)) return { nome_canonico: '??', marca: 'ZZTESTMARCA', categoria: 'X', unidade_base: 'un', confianca: 0.2 };
  if (/mant/i.test(desc))
    return { nome_canonico: 'Manteiga com Sal', marca: 'ZZTESTMARCA', categoria: 'Laticínios', unidade_base: 'kg', confianca: 0.9 };
  return { nome_canonico: 'Outro', marca: 'ZZTESTMARCA', categoria: 'X', unidade_base: 'un', confianca: 0.9 };
};

let conn;
before(async () => {
  conn = await getPool().getConnection();
  await conn.beginTransaction();
});
after(async () => {
  if (conn) {
    await conn.rollback();
    conn.release();
  }
  await closePool();
});

test('descrição nova → cria SKU (via novo) e grava alias', async () => {
  const r = await resolverSku(conn, 'MANTEIGA ZZTEST 250G', { canonicalizar: stub, reconhecer: null });
  assert.equal(r.via, 'novo');
  assert.ok(r.sku_id > 0);
});

test('mesma descrição → resolve por alias (cache), mesmo sku_id', async () => {
  const r1 = await resolverSku(conn, 'MANTEIGA ZZTEST 250G', { canonicalizar: stub, reconhecer: null });
  const r2 = await resolverSku(conn, 'MANTEIGA ZZTEST 250G', { canonicalizar: stub, reconhecer: null });
  assert.equal(r2.via, 'alias');
  assert.equal(r2.sku_id, r1.sku_id);
});

test('descrição diferente, mesmo produto → emparelha ao SKU existente (via match)', async () => {
  const r1 = await resolverSku(conn, 'MANTEIGA ZZTEST 250G', { canonicalizar: stub, reconhecer: null });
  const r3 = await resolverSku(conn, 'MANT ZZTEST 250G', { canonicalizar: stub, reconhecer: null });
  assert.equal(r3.via, 'match');
  assert.equal(r3.sku_id, r1.sku_id); // mesmo nome+marca+formato → mesmo SKU
});

test('Camada 3: variante do mesmo produto agrupa por similaridade', async () => {
  const stubVar = (desc) =>
    /dop/i.test(desc)
      ? { nome_canonico: 'Parmigiano Reggiano DOP 24 Meses', marca: 'ZZTESTMARCA', categoria: 'Queijos', unidade_base: 'un', confianca: 0.9 }
      : { nome_canonico: 'Parmigiano Reggiano', marca: 'ZZTESTMARCA', categoria: 'Queijos', unidade_base: 'un', confianca: 0.9 };
  const r1 = await resolverSku(conn, 'PARMIGIANO ZZTEST', { canonicalizar: stubVar, reconhecer: null });
  const r2 = await resolverSku(conn, 'PARMIGIANO ZZTEST DOP 24M', { canonicalizar: stubVar, reconhecer: null });
  assert.equal(r1.via, 'novo');
  assert.equal(r2.via, 'match');
  assert.equal(r2.sku_id, r1.sku_id);
});

test('confiança baixa → não liga, fica para revisão', async () => {
  const r = await resolverSku(conn, 'PRODUTO ILEGIVEL XPTO', { canonicalizar: stub, reconhecer: null });
  assert.equal(r.via, 'revisao');
  assert.equal(r.sku_id, null);
});

test('produto da casa: outro tamanho → sem IA; outro nome e outra marca → a escolha liga ao existente; "nenhum" → novo', async () => {
  const c = (nome, marca) => () => ({ nome_canonico: nome, marca, categoria: 'X', unidade_base: 'kg', confianca: 0.9 });
  const r1 = await resolverSku(conn, 'ZZQUARK BATIDO 250G', { canonicalizar: c('Zzquark Batido', null), reconhecer: async () => ({ sku_id: null }) });
  assert.equal(r1.via, 'novo');
  const r2 = await resolverSku(conn, 'ZZQUARK BATIDO, 200 G', { canonicalizar: () => { throw new Error('não devia perguntar'); } });
  assert.equal(r2.sku_id, r1.sku_id);
  const escolhe = async ({ indice }) => ({ sku_id: indice.skus.get(r1.sku_id).id, confianca: 80 });
  const r3 = await resolverSku(conn, 'ZZQRK BAT MARCAZ', { canonicalizar: c('Zzqrk', 'ZZMARCA2'), reconhecer: escolhe });
  assert.deepEqual([r3.sku_id, r3.via], [r1.sku_id, 'match-llm']);
  const r4 = await resolverSku(conn, 'ZZQUARK MAGRO 250G', { canonicalizar: c('Zzquark Batido Magro', null), reconhecer: async () => ({ sku_id: null }) });
  assert.notEqual(r4.sku_id, r1.sku_id);
  const r5 = await resolverSku(conn, 'ZZFALHA IA', { canonicalizar: c('Zzfalha', null), reconhecer: async () => { throw new Error('402'); } });
  assert.equal(r5.via, 'novo'); // IA em falha → regra antiga, não perde o item
});
