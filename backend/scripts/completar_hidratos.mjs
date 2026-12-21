// Completa SÓ os hidratos que faltam nas fichas (produto_ean) e na base do telefone (base_local), com o off_full.
// Porquê: o import do Open Food Facts de 2026-06-15 ficou sem hidratos (ver importar_off_full.mjs).
// Só preenche quando as calorias das duas fontes batem (mesma receita/mesma base por 100 g) e o conjunto é plausível.
// Nunca muda um valor que já existe. base_local ganha `seq` novo → os telefones recebem a linha na próxima sincronização.
//   node --env-file=.env scripts/completar_hidratos.mjs             # ensaio
//   node --env-file=.env scripts/completar_hidratos.mjs --aplicar   # grava; antes guarda o que muda em HIDR_COPIA
import { writeFileSync } from 'node:fs';
import { getPool, closePool, parseJsonCol } from '../src/db.js';
import { completarHidratos } from '../src/normaliza/validadores.js';

const APLICAR = process.argv.includes('--aplicar');
const COPIA = process.env.HIDR_COPIA || `/home/dev/bigbag/logs/hidratos_antes_${new Date().toISOString().slice(0, 10)}.jsonl`;
const pool = getPool();
const mudancas = [];

for (const t of ['produto_ean', 'base_local']) {
  const [linhas] = await pool.query(
    `SELECT t.ean, t.nutricao, o.energia_kcal k, o.hidratos h FROM ${t} t LEFT JOIN off_full o ON o.ean = t.ean
      WHERE JSON_EXTRACT(t.nutricao,'$.energia_kcal') > 0
        AND COALESCE(JSON_TYPE(JSON_EXTRACT(t.nutricao,'$.hidratos')),'NULL') = 'NULL'`);
  const n = { faltam: linhas.length, sem_dado: 0, nao_bate: 0, completa: 0 };
  for (const x of linhas) {
    const antes = parseJsonCol(x.nutricao);
    if (x.h == null || x.k == null) { n.sem_dado++; continue; }
    const { hidratos } = completarHidratos(antes, { energia_kcal: x.k, hidratos: x.h });
    if (hidratos == null) { n.nao_bate++; continue; }
    n.completa++;
    mudancas.push({ tabela: t, ean: x.ean, antes, hidratos });
  }
  console.log(t, n);
}

if (APLICAR && mudancas.length) {
  writeFileSync(COPIA, mudancas.map((m) => JSON.stringify(m)).join('\n') + '\n', { flag: 'wx' });
  console.log(`cópia: ${COPIA}`);
  const c = await pool.getConnection();
  try {
    // UPDATE não avança o AUTO_INCREMENT: reserva-se a faixa ANTES, senão uma inserção a meio repetia um `seq`
    const [[{ s }]] = await c.query('SELECT MAX(seq) s FROM base_local');
    let seq = Number(s) + 1000;
    await c.query(`ALTER TABLE base_local AUTO_INCREMENT = ${seq + mudancas.length + 1}`);
    await c.beginTransaction();
    const feitas = { produto_ean: 0, base_local: 0 };
    for (const t of ['produto_ean', 'base_local']) {
      const lista = mudancas.filter((m) => m.tabela === t);
      for (let i = 0; i < lista.length; i += 500) {
        const l = lista.slice(i, i + 500);
        const [r] = await c.query(
          `UPDATE ${t} t JOIN JSON_TABLE(?, '$[*]' COLUMNS (ean VARCHAR(20) COLLATE utf8mb4_unicode_ci PATH '$.e', h DOUBLE PATH '$.h', s BIGINT PATH '$.s')) j ON j.ean = t.ean
              SET t.nutricao = JSON_SET(t.nutricao, '$.hidratos', j.h)${t === 'base_local' ? ', t.seq = j.s' : ''}`,
          [JSON.stringify(l.map((m) => ({ e: m.ean, h: m.hidratos, s: t === 'base_local' ? ++seq : 0 })))]);
        feitas[t] += r.affectedRows;
      }
      if (feitas[t] !== lista.length) throw new Error(`${t}: ${feitas[t]} linhas em vez de ${lista.length}`);
    }
    await c.commit();
    console.log('gravado', feitas);
  } catch (e) { await c.rollback(); throw e; } finally { c.release(); }
} else console.log(APLICAR ? 'nada a completar' : 'ENSAIO: nada gravado');
await closePool();
