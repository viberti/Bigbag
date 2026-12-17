// Ensaio do conselho de mercado (normaliza/ondeIr.js), SÓ LEITURA. No servidor:
//   sudo -u dev node --env-file=.env scripts/simular_onde_ir.mjs            → lista atual da casa
//   … scripts/simular_onde_ir.mjs --prova                                   → prova com talões reais
// --prova: para cada talão recente faz de conta que os produtos eram a lista, esconde esse dia e os seguintes,
// e compara o que se previa pagar naquele mercado com o que se pagou mesmo.
import { getPool, closePool } from '../src/db.js';
import { conselhoMercado } from '../src/routes/lista.js';
const pool = getPool();
if (process.argv.includes('--prova')) {
  const [fs] = await pool.query(`SELECT f.id, f.data_compra AS data, COALESCE(l.cadeia,l.nome) AS loja, COUNT(*) AS n FROM fatura f JOIN loja l ON l.id=f.loja_id
     JOIN item i ON i.fatura_id=f.id AND i.is_non_product=0 WHERE f.data_compra > CURDATE() - INTERVAL 75 DAY GROUP BY f.id HAVING n >= 8 ORDER BY f.data_compra`);
  const erros = []; let linhas = 0, perto = 0, acertos = 0;
  for (const f of fs) {
    const [its] = await pool.query(`SELECT i.id, COALESCE(s.nome_simplificado, s.nome_canonico) AS nome, i.quantidade, i.preco_liquido AS pago, i.preco_por_base AS ppb
       FROM item i JOIN sku_normalizado s ON s.id=i.sku_id WHERE i.fatura_id=? AND i.is_non_product=0 AND i.is_clearance=0 AND i.preco_liquido>0`, [f.id]);
    const pago = new Map(its.map((x) => [x.id, Number(x.pago)]));
    const lista = its.map((x) => ({ id: x.id, nome: x.nome, quantidade: Math.max(1, Math.round(Number(x.quantidade) || 1)), estado: 'ativo', ean: null }));
    const peso = new Map(its.map((x) => [x.id, x.ppb > 0 ? x.pago / x.ppb : null]));
    const r = await conselhoMercado(pool, lista, { ate: f.data });
    const m = r.mercados.find((x) => x.loja === f.loja); if (!m) continue;
    let prev = 0, real = 0;
    for (const x of m.itens) { if (x.falta || !x.compara) continue; const it = lista.find((y) => y.id === x.id);
      const c = it.unidade === 'kg' && peso.get(x.id) ? (x.custo / it.qtd_medida) * peso.get(x.id) : x.custo; const p = pago.get(x.id);
      prev += c; real += p; linhas += 1; if (Math.abs(c - p) <= Math.max(0.15 * p, 0.1)) perto += 1; }
    if (real) erros.push(Math.abs(prev - real) / real);
    if (r.mercados[0].loja === f.loja) acertos += 1;
    console.log(f.data, f.loja.padEnd(12), `${m.tem}/${its.length}`, 'previsto', prev.toFixed(2), 'pago', real.toFixed(2), '| conselho:', r.mercados.slice(0, 3).map((x) => `${x.loja} ${x.total} (${x.tem})`).join(' · '));
  }
  erros.sort((a, b) => a - b);
  console.log(`\n${erros.length} talões · erro mediano do total ${(erros[erros.length >> 1] * 100).toFixed(1)}% · linhas a menos de 15%: ${perto}/${linhas} · teria aconselhado o mesmo mercado em ${acertos}`);
} else {
  const lista = process.argv.find((a) => a.startsWith('--lista='))?.slice(8) || 'bigbag';
  const [itens] = await pool.query("SELECT id, nome, ean, quantidade, unidade, qtd_medida, categoria, estado FROM lista_item WHERE lista=? AND estado='ativo'", [lista]);
  const t0 = Date.now(); const r = await conselhoMercado(pool, itens); console.log(`${Date.now() - t0} ms`);
  console.log(`${r.com_dados} de ${r.total_itens} com preços; sem dados: ${r.sem_dados.join(', ') || '—'}`);
  for (const m of r.mercados) { console.log(`\n## ${m.loja} ${m.total} € · tem ${m.tem} · mais barato em ${m.mais_barato}`);
    for (const x of m.itens) console.log('  ', x.nome.padEnd(34), x.falta ? `— (habitual ${x.habitual})` : `${x.custo}  habitual ${x.habitual}${x.compara ? '' : ' [não compara]'}${x.promo ? ` PROMO ${x.promo.nome} ${x.promo.preco}` : ''} ${x.data || ''}`); }
  if (r.dupla) console.log('\nDUPLA', r.dupla.lojas.join(' + '), r.dupla.total, 'poupa', r.dupla.poupa, 'a mais', r.dupla.a_mais);
}
await closePool(); process.exit(0);
