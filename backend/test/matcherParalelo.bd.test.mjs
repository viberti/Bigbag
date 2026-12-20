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
