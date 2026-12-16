// Correção única (2026-12-16): no Continente e no Auchan o "1un" era posto quando o nome não dizia o
// tamanho. Relê o nome com a regra nova (tamanhoCatalogo.js): tamanho escrito, ou sem tamanho. Os tamanhos
// que só estão na página entram com a releitura normal das lojas. Só UPDATE, com cópia antes.
// Uso: node --env-file=.env scripts/corrigir_1un_inventado.mjs <copia.json> [--aplicar]
import { writeFileSync, existsSync } from 'node:fs';
import { getPool } from '../src/db.js';
import { tamanhoCatalogo } from '../src/normaliza/tamanhoCatalogo.js';
const copia = process.argv[2], aplicar = process.argv.includes('--aplicar');
if (!copia || existsSync(copia)) { console.error('indique um ficheiro de cópia que ainda não exista'); process.exit(1); }
const pool = getPool();
const [linhas] = await pool.query(
  `SELECT id, fonte, nome, preco, formato, formato_valor, unidade_base, preco_por_base FROM catalogo_produto
    WHERE fonte IN ('continente','auchan') AND formato='1un' AND formato_valor=1 AND unidade_base='un'`);
const semTamanho = [], comTamanho = [], conta = {};
for (const l of linhas) {
  const t = tamanhoCatalogo({ nome: l.nome, preco: l.preco });
  const r = t.formato === '1un' ? 'fica 1un' : t.formato ? 'tamanho no nome' : 'sem tamanho';
  conta[`${l.fonte}: ${r}`] = (conta[`${l.fonte}: ${r}`] || 0) + 1;
  if (r === 'sem tamanho') semTamanho.push(l.id); else if (r !== 'fica 1un') comTamanho.push([l, t]);
}
console.log(linhas.length, conta);
for (const [l, t] of comTamanho.filter((_, i) => i % Math.ceil(comTamanho.length / 45) === 0)) console.log(`  ${l.nome} | ${l.preco} → ${t.formato} ${t.preco_por_base}`);
if (aplicar) {
  writeFileSync(copia, JSON.stringify(linhas));
  for (let i = 0; i < semTamanho.length; i += 2000) {
    await pool.query("UPDATE catalogo_produto SET formato=NULL, formato_valor=NULL, unidade_base=NULL, preco_por_base=NULL WHERE id IN (?) AND formato='1un'", [semTamanho.slice(i, i + 2000)]);
  }
  for (const [l, t] of comTamanho) {
    await pool.query("UPDATE catalogo_produto SET formato=?, formato_valor=?, unidade_base=?, preco_por_base=? WHERE id=? AND formato='1un'", [t.formato, t.formato_valor, t.unidade_base, t.preco_por_base, l.id]);
  }
  console.log(`${semTamanho.length + comTamanho.length} corrigidos; cópia em ${copia}`);
}
process.exit(0);
