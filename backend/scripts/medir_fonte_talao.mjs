// Uma fonte nova ajuda ou atrapalha a reconhecer os talões? Só leitura.
// Uso: FONTES_FORA_DO_MATCH= node --env-file=.env scripts/medir_fonte_talao.mjs Aldi aldi aldi-es
// Para cada linha de talão da cadeia mostra o melhor candidato do catálogo SEM a fonte e o melhor só dela.
// Carrega o catálogo inteiro em memória: não correr dois ao mesmo tempo no servidor.
import { getPool } from '../src/db.js';
import { buscarCatalogo } from '../src/normaliza/resolverProduto.js';

const [cadeia, ...novas] = process.argv.slice(2);
const pool = getPool();
const [linhas] = await pool.query(
  `SELECT i.descricao_original d, COUNT(*) c, MAX(s.nome_canonico) sku FROM item i JOIN fatura f ON f.id=i.fatura_id JOIN loja l ON l.id=f.loja_id
     LEFT JOIN sku_normalizado s ON s.id=i.sku_id WHERE l.cadeia LIKE ? AND COALESCE(i.is_non_product,0)=0 GROUP BY 1`, [`%${cadeia}%`]);
const [fs] = await pool.query('SELECT DISTINCT fonte FROM catalogo_produto');
const antigas = fs.map((r) => r.fonte).filter((f) => !novas.includes(f));
const conta = Object.fromEntries([['sem', 0], ...novas.map((f) => [f, 0]), ...novas.map((f) => [`${f}: 1.º lugar`, 0])]);
const txt = (m) => (m ? `${m.nome} [${m.marca || '-'}; ${m.formato || '-'}] ${m.score}` : '—');
for (const l of linhas) {
  const b = (fonteUnica) => buscarCatalogo(pool, l.d, { cadeia, fonteUnica, limiar: 0.6 });
  const sem = await b(antigas); if (sem) conta.sem++;
  const r = [];
  for (const f of novas) {
    const m = await b(f);
    if (m) { conta[f]++; if (!sem || m.score > sem.score) conta[`${f}: 1.º lugar`]++; r.push(`    ${f}: ${txt(m)}`); }
  }
  if (r.length) console.log(`${l.d} (hoje: ${l.sku || '?'})\n    hoje: ${sem?.fonte || ''} ${txt(sem)}\n${r.join('\n')}`);
}
console.log(`\n${linhas.length} linhas distintas`, conta);
process.exit(0);
