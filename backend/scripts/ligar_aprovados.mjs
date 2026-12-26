// Códigos que o dono já aprovou no /admin › EANs mas que nunca chegaram às compras (ver normaliza/ligarCompras.js).
//   sudo -u dev node --env-file=.env scripts/ligar_aprovados.mjs            → ensaio, não grava
//   … --aplicar   grava item.ean e regista cada linha em logs/ligacoes_aprovados.ndjson (para desfazer)
import fs from 'node:fs';
import { getPool } from '../src/db.js';
import { comprasParaLigar, gravarNasCompras } from '../src/normaliza/ligarCompras.js';
import { NAO_LIGAR } from '../src/normaliza/ligarCatalogo.js';
import { eanValido } from '../src/normaliza/ean.js';
import { refrescarPpb } from '../src/normaliza/ppb.js';

const aplicar = process.argv.includes('--aplicar'), pool = getPool();
const [sugs] = await pool.query("SELECT descricao, ean, fonte, nome_cand FROM match_ean_sugestao WHERE estado = 'aprovado' AND ean IS NOT NULL ORDER BY descricao");
let nomes = 0, n = 0;
for (const s of sugs) {
  if (!eanValido(s.ean)) continue; // código interno da loja, não é código de barras
  const { cadeia, linhas: todas } = await comprasParaLigar(pool, s);
  const linhas = todas.filter((l) => !NAO_LIGAR.has(l.sku_id));
  if (!linhas.length) continue;
  nomes += 1; n += linhas.length;
  console.log(`${cadeia} · "${s.descricao}" → ${s.nome_cand} (${s.ean}) · ${linhas.length} compra(s)`);
  if (!aplicar) continue;
  fs.appendFileSync(new URL('../../logs/ligacoes_aprovados.ndjson', import.meta.url), linhas.map((l) => `${JSON.stringify({ quando: new Date().toISOString(), item_id: l.id, ean: s.ean })}\n`).join(''));
  await gravarNasCompras(pool, s.ean, linhas);
}
if (aplicar && n) await refrescarPpb(pool);
console.log(`${aplicar ? '' : 'ENSAIO · '}${nomes} nomes, ${n} compras, de ${sugs.length} aprovados`);
process.exit(0);
