// Correção única (2026-12-16): os produtos antigos do Lidl ficaram com "1un" quando o site não dizia o
// tamanho, e o preço da embalagem passava por preço por unidade. Passam a "sem tamanho". Guarda cópia
// antes. Uso: node --env-file=.env scripts/corrigir_lidl_1un.mjs <copia.json> [--aplicar]
import { writeFileSync, existsSync } from 'node:fs';
import { getPool } from '../src/db.js';
const copia = process.argv[2];
if (!copia || existsSync(copia)) { console.error('indique um ficheiro de cópia que ainda não exista'); process.exit(1); }
const pool = getPool();
const ONDE = "fonte='lidl' AND formato='1un' AND formato_valor=1 AND unidade_base='un'";
const [linhas] = await pool.query(`SELECT id, sku_fonte, nome, formato, formato_valor, unidade_base, preco_por_base FROM catalogo_produto WHERE ${ONDE}`);
console.log(`${linhas.length} produtos com "1un" inventado`);
if (process.argv.includes('--aplicar')) {
  writeFileSync(copia, JSON.stringify(linhas));
  const [r] = await pool.query(`UPDATE catalogo_produto SET formato=NULL, formato_valor=NULL, unidade_base=NULL, preco_por_base=NULL WHERE ${ONDE}`);
  console.log(`${r.affectedRows} corrigidos; cópia em ${copia}`);
}
process.exit(0);
