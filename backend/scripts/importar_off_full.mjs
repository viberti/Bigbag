// Atualiza a cópia local do Open Food Facts (`off_full`, ~4,5 M produtos) a partir do dump CSV oficial.
// Nada do que está em uso é tocado até ao passo `trocar`: carrega-se ao lado, compara-se e só depois se troca.
//
// Uso (no servidor, como dev, um passo de cada vez):
//   node --env-file=.env scripts/importar_off_full.mjs baixar     # ~1,6 GB para OFF_DIR
//   node --env-file=.env scripts/importar_off_full.mjs carregar   # DuckDB → tabela off_full_novo
//   node --env-file=.env scripts/importar_off_full.mjs comparar   # cobertura por coluna, nova vs. atual
//   node --env-file=.env scripts/importar_off_full.mjs trocar     # RENAME atómico; a atual fica em off_full_velho
//   node --env-file=.env scripts/importar_off_full.mjs voltar     # desfaz a troca
//
// - Produto que saiu do dump FICA (copiado da tabela atual): a colheita nunca apaga.
// - `hidratos` = carbohydrates_100g. O import de 2026-06-15 lia carbohydrates-total_100g, campo quase sempre
//   vazio (1 969 em 4,5 M) → ficou sem hidratos. O `comparar` recusa colunas de nutrição desequilibradas.
// - Valores impossíveis por 100 g (fora de 0–100 g ou 0–950 kcal) entram vazios.
// - Servidor sem swap: o DuckDB corre com memória limitada; os repetidos tiram-se pelo
//   número da linha, sobre um parquet só com as nossas colunas (com as linhas inteiras não cabia em 1 GB).
import { spawnSync } from 'node:child_process';
import { existsSync, renameSync, writeFileSync } from 'node:fs';
import { getPool, closePool } from '../src/db.js';

const DIR = process.env.OFF_DIR || '/home/dev/offdump';
const URL_DUMP = 'https://static.openfoodfacts.org/data/en.openfoodfacts.org.products.csv.gz';
const FICH = `${DIR}/off_novo.csv.gz`;
const [NOVO, VELHO] = ['off_full_novo', 'off_full_velho'];
const MIN_COMUNS = 0.9; // parte da tabela atual que tem de aparecer no dump novo (senão os códigos mudaram de forma)
const pool = getPool();

const existe = async (t) => (await pool.query('SELECT 1 FROM information_schema.tables WHERE table_schema = DATABASE() AND table_name = ?', [t]))[0].length > 0;
function correr(cmd, args, opts = {}) {
  const r = spawnSync(cmd, args, { stdio: ['pipe', 'inherit', 'inherit'], ...opts });
  if (r.status !== 0) throw new Error(`${cmd} saiu com ${r.status ?? r.signal ?? r.error?.message}`);
}

const TEXTO = 16000; // coluna TEXT = 65 535 bytes, até 4 por letra; há um produto com "sugar" repetido milhares de vezes
const txt = (col, n) => `nullif(${n ? `left("${col}",${n})` : `"${col}"`},'')`;
const g = (col, max = 100) => `CASE WHEN try_cast("${col}" AS DOUBLE) BETWEEN 0 AND ${max} THEN try_cast("${col}" AS DOUBLE) END`;
// Em dez/2026 `allergens` e `categories` vêm vazios em muitos produtos e o valor está em `*_en` ("milk,nuts,de:hafer").
// Volta à forma de sempre ("en:milk,en:nuts,de:hafer"): é a que as fichas e os alertas de alergia leem.
const ALERGENIOS = `nullif(left(array_to_string(list_distinct(list_transform(list_filter(string_split(coalesce(nullif("allergens_en",''),nullif("allergens",''),''),','), x -> trim(x) <> ''),
    x -> CASE WHEN regexp_matches(trim(x), '^[a-z]{2,3}:') THEN trim(x) ELSE 'en:' || trim(x) END)), ','), ${TEXTO}),'')`;
const COLUNAS = {
  nome: txt('product_name', 400), generico: txt('generic_name', 300), marca: txt('brands', 300), quantidade: txt('quantity', 120),
  categoria: `coalesce(${txt('categories', TEXTO)}, ${txt('categories_en', TEXTO)})`, categorias_tags: txt('categories_tags', TEXTO), paises_tags: txt('countries_tags', TEXTO),
  ingredientes: txt('ingredients_text', TEXTO), alergenios: ALERGENIOS, nutriscore: txt('nutriscore_grade', 8), nova: txt('nova_group', 8),
  imagem_url: txt('image_url', 400), imagem_small: txt('image_small_url', 400),
  energia_kcal: g('energy-kcal_100g', 950), gordura: g('fat_100g'), gordura_sat: g('saturated-fat_100g'), hidratos: g('carbohydrates_100g'),
  acucares: g('sugars_100g'), fibra: g('fiber_100g'), proteinas: g('proteins_100g'), sal: g('salt_100g'),
};

async function carregar() {
  if (!existsSync(FICH)) throw new Error(`falta ${FICH} (corra primeiro: baixar)`);
  await pool.query(`DROP TABLE IF EXISTS ${NOVO}`); // resto de uma carga anterior deste script
  await pool.query(`CREATE TABLE ${NOVO} LIKE off_full`);
  await pool.query(`ALTER TABLE ${NOVO} DROP INDEX ft_nome`); // índice de texto só no fim: carga muito mais rápida
  const nomes = Object.keys(COLUNAS).join(',');
  writeFileSync(`${DIR}/load_novo.sql`, `SET memory_limit='1GB'; SET threads=2; SET temp_directory='${DIR}/tmp'; SET preserve_insertion_order=false;
COPY (SELECT code AS ean, ${Object.entries(COLUNAS).map(([k, v]) => `${v} AS ${k}`).join(',\n  ')}
  FROM read_csv('${FICH}', delim='\\t', header=true, quote='', all_varchar=true, ignore_errors=true)
  WHERE regexp_matches(code, '^[0-9]{1,20}$')) TO '${DIR}/off_novo.parquet' (FORMAT parquet, ROW_GROUP_SIZE 20000);
INSTALL mysql; LOAD mysql; ATTACH '' AS my (TYPE mysql);
INSERT INTO my.${NOVO} (ean,${nomes})
SELECT ean,${nomes} FROM read_parquet('${DIR}/off_novo.parquet', file_row_number=true)
WHERE file_row_number IN (SELECT min(file_row_number) FROM read_parquet('${DIR}/off_novo.parquet', file_row_number=true) GROUP BY ean);
`);
  const e = process.env; // credenciais só pelo ambiente do processo, nunca no ficheiro nem na linha de comando
  correr(`${DIR}/duckdb`, ['-bail', '-init', '/dev/null', '-c', `.read ${DIR}/load_novo.sql`], {
    env: { ...e, MYSQL_HOST: e.DB_HOST, MYSQL_TCP_PORT: e.DB_PORT || '3306', MYSQL_DATABASE: e.DB_NAME, MYSQL_USER: e.DB_USER, MYSQL_PWD: e.DB_PASSWORD },
  });
  const [[{ n }]] = await pool.query(`SELECT COUNT(*) n FROM ${NOVO}`);
  console.log(`dump: ${n} produtos`);
  const cols = `ean,${nomes},importado_em`;
  const [r] = await pool.query(`INSERT INTO ${NOVO} (${cols}) SELECT ${cols.split(',').map((c) => `v.${c}`).join(',')}
    FROM off_full v LEFT JOIN ${NOVO} x ON x.ean = v.ean WHERE x.ean IS NULL`);
  console.log(`mantidos da cópia atual (já não estão no dump): ${r.affectedRows}`);
  await pool.query(`ALTER TABLE ${NOVO} ADD FULLTEXT KEY ft_nome (nome, marca)`);
  console.log('índice de texto criado');
}

async function comparar() {
  const med = Object.keys(COLUNAS).map((c) => `SUM(${c} IS NOT NULL) ${c}`).join(',');
  const [[a]] = await pool.query(`SELECT COUNT(*) total,${med} FROM off_full`);
  const [[b]] = await pool.query(`SELECT COUNT(*) total,${med} FROM ${NOVO}`);
  const [[m]] = await pool.query(`SELECT COUNT(*) n FROM ${NOVO} WHERE importado_em <= (SELECT MAX(importado_em) FROM off_full)`);
  for (const k of Object.keys(a)) console.log(k.padEnd(16), String(a[k]).padStart(9), '→', String(b[k]).padStart(9));
  const comuns = 1 - Number(m.n) / Number(a.total);
  console.log(`da cópia atual, ${(100 * comuns).toFixed(1)}% está no dump novo`);
  const falhas = [];
  if (comuns < MIN_COMUNS) falhas.push('poucos produtos em comum com a cópia atual');
  for (const k of Object.keys(COLUNAS)) if (Number(b[k]) < 0.9 * Number(a[k])) falhas.push(`${k} encolheu`);
  for (const k of ['gordura', 'hidratos', 'proteinas']) if (Number(b[k]) < 0.8 * Number(b.energia_kcal)) falhas.push(`${k} vazio em muitos produtos com calorias`);
  console.log(falhas.length ? `❌ ${falhas.join(' · ')}` : '✅ pode trocar');
  return !falhas.length;
}

const passos = {
  baixar() {
    correr('curl', ['-fL', '-sS', '--retry', '3', '-C', '-', '-o', `${FICH}.parcial`, URL_DUMP]);
    correr('gzip', ['-t', `${FICH}.parcial`]);
    renameSync(`${FICH}.parcial`, FICH);
    console.log(`baixado: ${FICH}`);
  },
  carregar,
  async comparar() { if (!(await comparar())) process.exitCode = 1; },
  async trocar() {
    if (await existe(VELHO)) throw new Error(`${VELHO} ainda existe: é a cópia anterior; apague-a à mão antes de nova troca`);
    if (!(await comparar())) throw new Error('não trocado');
    await pool.query(`RENAME TABLE off_full TO ${VELHO}, ${NOVO} TO off_full`);
    console.log(`trocado; a anterior ficou em ${VELHO}`);
  },
  async voltar() {
    await pool.query(`RENAME TABLE off_full TO ${NOVO}, ${VELHO} TO off_full`);
    console.log('troca desfeita');
  },
};

const passo = passos[process.argv[2]];
if (!passo) { console.error(`passo: ${Object.keys(passos).join(' | ')}`); process.exitCode = 1; }
else try { await passo(); } catch (e) { console.error(`❌ ${e.message}`); process.exitCode = 1; }
await closePool();
