// Talões já gravados em que um cupão da compra ficou espalhado pelos preços dos produtos
// (ver separarCupao em ingest/reconcile.js). Sem --aplicar só mostra; com --aplicar guarda antes
// uma cópia dos valores em /home/dev/separar_cupao_<id da fatura>.json. Idempotente.
//   node --env-file=.env scripts/separar_cupao.mjs [--aplicar]
import { writeFile } from 'node:fs/promises';
import { getPool, closePool } from '../src/db.js';
import { separarCupao } from '../src/ingest/reconcile.js';
import { recomputarPpbFatura } from '../src/normaliza/ppb.js';

const aplicar = process.argv.includes('--aplicar');
const pool = getPool();
const cent = (x) => Math.round(x * 100) / 100;
const [fats] = await pool.query('SELECT id, total_impresso, desconto_global, data_compra FROM fatura ORDER BY id');
const copia = [];
for (const f of fats) {
  const [its] = await pool.query(
    'SELECT id, descricao_original, preco_unitario, preco_liquido, preco_por_base, desconto_direto FROM item WHERE fatura_id = ? ORDER BY id', [f.id]);
  // só talões em que o desconto foi mesmo subtraído da linha, e cuja soma fecha
  if (its.some((i) => Number(i.desconto_direto) > 0 && Math.abs(Number(i.preco_unitario) - Number(i.desconto_direto) - Number(i.preco_liquido)) > 0.011)) continue;
  const soma = its.reduce((s, i) => s + Number(i.preco_liquido), 0);
  if (Math.abs(soma - Number(f.desconto_global) - Number(f.total_impresso)) > 0.015) continue;
  const c = separarCupao(its.map((i) => ({ valor: Number(i.preco_liquido) + Number(i.desconto_direto), desconto: i.desconto_direto })));
  if (!c) continue;
  console.log(`\n#${f.id} ${f.data_compra} total ${f.total_impresso} → cupão ${c.cupao}`);
  copia.push({ fatura: f, itens: its });
  its.forEach((i, k) => { i.novo = cent(Number(i.preco_liquido) + Number(i.desconto_direto) - c.proprios[k]); i.proprio = c.proprios[k]; });
  if (aplicar) {
    await writeFile(`/home/dev/separar_cupao_${f.id}.json`, JSON.stringify(copia.at(-1), null, 1), { flag: 'wx' });
    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();
      for (const i of its) await conn.query('UPDATE item SET preco_liquido = ?, desconto_direto = ? WHERE id = ?', [i.novo, i.proprio, i.id]);
      await conn.query('UPDATE fatura SET desconto_global = desconto_global + ? WHERE id = ?', [c.cupao, f.id]);
      await conn.commit();
    } catch (e) { await conn.rollback(); throw e; } finally { conn.release(); }
    await recomputarPpbFatura(pool, f.id);
  }
  const [dep] = await pool.query('SELECT id, preco_por_base FROM item WHERE fatura_id = ?', [f.id]);
  const ppb = new Map(dep.map((d) => [d.id, d.preco_por_base]));
  for (const i of its) console.log(`  ${i.descricao_original.slice(0, 34).padEnd(34)} ${i.preco_liquido} → ${i.novo}  €/base ${i.preco_por_base} → ${ppb.get(i.id)}${i.proprio ? `  (promoção própria ${i.proprio})` : ''}`);
}
console.log(`\n${copia.length} talão(ões)${aplicar ? ' corrigidos' : ' por corrigir'}`);
await closePool();
