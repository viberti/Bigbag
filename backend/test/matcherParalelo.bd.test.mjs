// normalizarItensFatura: pergunta ao LLM em paralelo, decide em fila. Transação + ROLLBACK.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { getPool, closePool } from '../src/db.js';
import { normalizarItensFatura } from '../src/normaliza/matcher.js';
import { aquecerCatalogo } from '../src/normaliza/resolverProduto.js';

let conn; let fid;
before(async () => {
  await aquecerCatalogo(getPool()); // como no servidor: a frio, carregar o catálogo bloqueia tudo
  conn = await getPool().getConnection();
  await conn.beginTransaction();
  const [[l]] = await conn.query('SELECT id FROM loja LIMIT 1');
  const [f] = await conn.query("INSERT INTO fatura (loja_id, data_compra, total_impresso, metodo_extracao) VALUES (?, '2026-01-01', 1, 'vlm')", [l.id]);
  fid = f.insertId;
  for (const d of ['MANT ZZPAR GRANDE', 'MANT ZZPAR VERDE', 'MANT ZZPAR ROXA', 'MANT ZZPAR PRETA', 'ZZPAR FALHA'])
    await conn.query('INSERT INTO item (fatura_id, descricao_original, quantidade, preco_unitario, preco_liquido) VALUES (?, ?, 1, 1, 1)', [fid, d]);
});
after(async () => { if (conn) { await conn.rollback(); conn.release(); } await closePool(); });

test('4 nomes novos do mesmo produto: perguntas em simultâneo, UM só SKU; falha é repetida', async () => {
  let agora = 0; let pico = 0; let falhas = 0;
  const canonicalizar = async (d) => {
    agora++; pico = Math.max(pico, agora);
    await new Promise((r) => setTimeout(r, 400)); agora--;
    if (/FALHA/.test(d) && falhas++ === 0) throw new Error('429');
    return /FALHA/.test(d)
      ? { nome_canonico: 'Zzpar Outro', marca: 'ZZPARMARCA', categoria: 'X', unidade_base: 'un', confianca: 0.9 }
      : { nome_canonico: 'Zzpar Manteiga', marca: 'ZZPARMARCA', categoria: 'X', unidade_base: 'un', confianca: 0.9 };
  };
  const diag = await normalizarItensFatura(conn, fid, { canonicalizar, reconhecer: null });
  const [r] = await conn.query('SELECT descricao_original d, sku_id FROM item WHERE fatura_id = ?', [fid]);
  assert.ok(pico >= 4, `perguntas em paralelo (pico ${pico}, ${JSON.stringify(diag)})`);
  assert.ok(r.every((x) => x.sku_id), 'todos resolvidos');
  assert.equal(new Set(r.filter((x) => /^MANT/.test(x.d)).map((x) => x.sku_id)).size, 1);
  assert.equal(new Set(r.map((x) => x.sku_id)).size, 2);
});

test('lote: um pedido para o talão; a linha sem resposta e o lote que falha são perguntados um a um', async () => {
  const c = (nome) => ({ nome_canonico: nome, marca: 'ZZLOTEMARCA', categoria: 'X', unidade_base: 'un', confianca: 0.9 });
  const novos = async (ds) => {
    for (const d of ds) await conn.query('INSERT INTO item (fatura_id, descricao_original, quantidade, preco_unitario, preco_liquido) VALUES (?, ?, 1, 1, 1)', [fid, d]); };
  await novos(['ZZLOTE ALFA', 'ZZLOTE BETA', 'ZZLOTE GAMA']);
  let lotes = 0; const sos = [];
  const canonicalizar = async (d) => { sos.push(d); return c(`Zzso ${d.slice(-4)}`); };
  await normalizarItensFatura(conn, fid, { reconhecer: null, canonicalizar, canonicalizarLote: async (its) => { lotes++; return its.map((i) => (/BETA/.test(i.descricao) ? null : c(`Zzlote ${i.descricao.slice(-4)}`))); } });
  const nomes = async () => new Map((await conn.query("SELECT i.descricao_original d, s.nome_canonico n FROM item i JOIN sku_normalizado s ON s.id = i.sku_id WHERE i.fatura_id = ? AND i.descricao_original LIKE 'ZZLOTE%'", [fid]))[0].map((x) => [x.d, x.n]));
  assert.equal(lotes, 1); assert.deepEqual(sos, ['ZZLOTE BETA']);
  const n = await nomes(); assert.equal(n.get('ZZLOTE ALFA'), 'Zzlote ALFA'); assert.equal(n.get('ZZLOTE BETA'), 'Zzso BETA'); assert.equal(n.get('ZZLOTE GAMA'), 'Zzlote GAMA');
  await novos(['ZZLOTE DELT', 'ZZLOTE EPSI']); sos.length = 0;
  await normalizarItensFatura(conn, fid, { reconhecer: null, canonicalizar, canonicalizarLote: async () => { throw new Error('402'); } });
  assert.deepEqual(sos.sort(), ['ZZLOTE DELT', 'ZZLOTE EPSI']); assert.equal((await nomes()).get('ZZLOTE EPSI'), 'Zzso EPSI');
});
