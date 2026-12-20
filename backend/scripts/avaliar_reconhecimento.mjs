// Banco de provas do reconhecimento de produtos (NÃO grava em produtos; só custa chamadas de IA).
// Esconde cada nome já ligado e pergunta de novo: produto certo, produto errado (estraga histórico) ou repetido.
// Entrada: canonicalizações já feitas (NDJSON {id,cadeia,c,marcaDet}); saída: NDJSON com a resposta de cada método.
//   node --env-file=.env scripts/avaliar_reconhecimento.mjs <canon.ndjson> <saida.ndjson> [modelo,modelo…|completo]
import { readFileSync, appendFileSync } from 'node:fs';
import { getPool } from '../src/db.js';
import { resolverSku } from '../src/normaliza/matcher.js';
import { confirmarMesmoProduto } from '../src/normaliza/canonical.js';
import { normalizarNome } from '../src/normaliza/similaridade.js';
import { indiceDaCasa, reconhecerSemTamanho, candidatosDaCasa, escolherDaCasa, reconhecerNaCasa } from '../src/normaliza/produtosDaCasa.js';

const [, , entrada, saida, modelos = 'google/gemini-3.1-flash-lite'] = process.argv;
const pool = getPool();
const [alias] = await pool.query('SELECT a.id, a.descricao_original descricao, a.sku_id, a.origem, k.nome_canonico FROM sku_alias a JOIN sku_normalizado k ON k.id = a.sku_id');
const [skus] = await pool.query('SELECT id, nome_canonico, marca, unidade_base, formato_valor FROM sku_normalizado');
const porId = new Map(alias.map((a) => [a.id, a]));
const nPorSku = new Map(); for (const a of alias) nPorSku.set(a.sku_id, (nPorSku.get(a.sku_id) || 0) + 1);
const fila = readFileSync(entrada, 'utf8').trim().split('\n').map((l) => JSON.parse(l)).filter((x) => x.c);
let erros = 0;
async function um(x) {
  const a = porId.get(x.id); if (!a) return;
  const unico = nPorSku.get(a.sku_id) === 1; // único nome do produto → esconde o produto: o certo é "novo"
  const visiveis = skus.filter((s) => !(unico && s.id === a.sku_id));
  const r = { id: a.id, d: a.descricao, origem: a.origem, certo: unico ? null : a.sku_id, certoNome: a.nome_canonico, canon: x.c.nome_canonico };
  // ATUAL: o resolverSku real sobre uma base falsa que nunca grava; nome igual = mergeNomesIdenticos junta a seguir
  const falsa = { query: async (sql, v) => {
    if (/FROM sku_alias/.test(sql)) return [[]];
    if (/^\s*SELECT id, nome_canonico, formato_valor/.test(sql)) return [visiveis.filter((s) => (s.marca ?? null) === (v[0] ?? null) && s.unidade_base === v[1])];
    if (/INSERT INTO sku_normalizado/.test(sql)) return [{ insertId: -1 }];
    if (/INSERT IGNORE INTO sku_alias/.test(sql)) return [{}];
    throw new Error(`query inesperada: ${sql}`);
  } };
  const at = await resolverSku(falsa, a.descricao, { preparado: { c: { ...x.c }, marcaDet: x.marcaDet }, cadeia: x.cadeia, confirmar: confirmarMesmoProduto, reconhecer: null });
  const igual = visiveis.find((s) => normalizarNome(s.nome_canonico) === normalizarNome(x.c.nome_canonico))?.id;
  r.atual = at.sku_id === -1 ? igual ?? null : at.sku_id; r.atualVia = at.via;
  const indice = indiceDaCasa(alias.filter((b) => b.id !== a.id).map((b) => ({ sku_id: b.sku_id, nome_canonico: b.nome_canonico, descricao: b.descricao })));
  r.semTamanho = reconhecerSemTamanho(indice, a.descricao);
  const candidatos = candidatosDaCasa(indice, a.descricao, x.c.nome_canonico);
  r.cands = candidatos.map((c) => [c.id, c.nome, Number(c.score.toFixed(2))]);
  if (modelos === 'completo') { // o caminho que corre de verdade
    try { const casa = r.semTamanho ? { sku_id: r.semTamanho } : await reconhecerNaCasa({ indice, desc: a.descricao, cadeia: x.cadeia, nomeCanonico: x.c.nome_canonico }); r['modelo/completo'] = casa.sku_id; } catch (e) { if (!erros++) console.log(e.message.slice(0, 200)); r['modelo/completo'] = 'erro'; }
  } else for (const m of modelos.split(',')) {
    try { r[m] = await escolherDaCasa({ desc: a.descricao, cadeia: x.cadeia, nomeCanonico: x.c.nome_canonico, candidatos }, { model: m, timeoutMs: 60000 }); } catch (e) { if (!erros++) console.log(e.message.slice(0, 200)); r[m] = 'erro'; }
  }
  appendFileSync(saida, `${JSON.stringify(r)}\n`);
}
await Promise.all(Array.from({ length: 4 }, async () => { for (let x = fila.shift(); x; x = fila.shift()) await um(x); }));
console.log('erros de IA:', erros);
process.exit(0);
