// Deduplicação de faturas. persistirFatura faz commit próprio e corre contra a BD REAL: o teste
// apaga no fim SÓ os ids que criou. (Até 2026-12-15 apagava por nif='ZZDEDUP', mas o NIF grava-se só
// com dígitos → ficava NULL, nada era apagado, e o talão de 12,34 apareceu nas compras do dono.)
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { getPool, closePool } from '../src/db.js';
import { persistirFatura } from '../src/ingest/persist.js';

const pool = getPool();
const dados = {
  loja: { cadeia: 'ZZDEDUP', nome: 'ZZDEDUP Loja', nif: null },
  numero_fatura: 'FS ZZDEDUP/0001',
  data_compra: '2012-03-03T10:00:00',
  total_impresso: 12.34,
  desconto_global: 0,
  itens: [{ descricao_original: 'ZZDEDUP ITEM', preco_unitario: 12.34, preco_liquido: 12.34, is_non_product: true }],
};

const criadas = new Set();
const lojas = new Set();
async function persistir(d) {
  const r = await persistirFatura(pool, d, { metodo: 'vlm', totalReconciliado: 12.34 });
  if (!r.duplicada) { criadas.add(r.fatura_id); lojas.add(r.loja_id); }
  return r;
}

after(async () => {
  try {
    for (const id of criadas) {
      await pool.query('DELETE FROM item WHERE fatura_id = ?', [id]);
      await pool.query('DELETE FROM fatura WHERE id = ?', [id]);
    }
    for (const id of lojas) await pool.query("DELETE FROM loja WHERE id = ? AND nome = 'ZZDEDUP Loja'", [id]);
    const [[{ n }]] = await pool.query("SELECT COUNT(*) AS n FROM loja WHERE nome = 'ZZDEDUP Loja'");
    assert.equal(n, 0, 'o teste deixou dados na BD real');
  } finally { await closePool(); }
});

test('1ª inserção grava; 2ª é detetada como duplicada (mesmo nº)', async () => {
  const r1 = await persistir(dados);
  assert.ok(r1.fatura_id > 0 && !r1.duplicada);
  const r2 = await persistir(dados);
  assert.equal(r2.duplicada, true);
  assert.equal(r2.fatura_id, r1.fatura_id);
});

test('sem número, dedup por loja+data+total apanha na mesma', async () => {
  const semNum = { ...dados, numero_fatura: null };
  const r = await persistir(semNum);
  assert.equal(r.duplicada, true); // já existe da 1ª inserção (mesma data+total)
});
