// Colhe o Lidl PT pela pesquisa do próprio site. Uso (no servidor): node --env-file=.env scripts/harvest_lidl.mjs [--seco]
// - ~6 pedidos, 48 produtos cada. Traz o TAMANHO e o preço por kg/L, que a página do produto não dá.
// - UPSERT, nunca DELETE. O preço da semana (com datas e, se for o caso, "Lidl Plus") vai para
//   catalogo_preco_datado; em catalogo_produto.preco fica só o preço fora de promoção.
// - Resposta vazia ou muito menor do que o anunciado → sai com código 1.
import { readFileSync } from 'node:fs';
import { getPool } from '../src/db.js';
import { tituloProduto } from '../src/normaliza/titulo.js';
import { fichaLidl, precosLidl } from '../src/normaliza/lidlPesquisa.js';

const UA = 'Mozilla/5.0 (compatible; BigbagBot/0.1; +catalogo pessoal)';
const SECO = process.argv.includes('--seco');
const cfg = JSON.parse(readFileSync(new URL('./fontes_lidl.json', import.meta.url), 'utf8'));
const espera = (ms) => new Promise((r) => setTimeout(r, ms));

async function pagina(offset) {
  for (let t = 0; ; t++) {
    try {
      const r = await fetch(`${cfg.api}&fetchsize=48&offset=${offset}`, { headers: { 'User-Agent': UA, Accept: cfg.accept }, signal: AbortSignal.timeout(30000) });
      if (!r.ok) {
        const quer = r.headers.get('accept'); // o site diz o formato que aceita: se mudar, vê-se no log
        const e = new Error(`HTTP ${r.status}${quer && quer !== cfg.accept ? ` (o site pede Accept: ${quer}; rever fontes_lidl.json)` : ''}`); e.recusa = [401, 403, 429].includes(r.status); throw e;
      }
      return await r.json();
    } catch (e) { if (e.recusa || t >= 2) throw e; await espera(3000 * (t + 1)); }
  }
}

const produtos = new Map();
let total = 0;
for (let o = 0; o === 0 || o < total; o += 48) {
  const j = await pagina(o);
  total = Number(j.numFound) || 0;
  for (const i of j.items || []) if (i.gridbox?.data) produtos.set(String(i.code), i.gridbox.data);
  await espera(1000);
}
console.log(`[lidl] site anuncia ${total}; li ${produtos.size}`);

const pool = getPool();
const n = { ok: 0, semFicha: 0, comTamanho: 0, precos: 0, lidlPlus: 0, erro: 0 };
for (const d of produtos.values()) {
  const f = fichaLidl(d, cfg);
  if (!f) { n.semFicha++; continue; }
  const precos = precosLidl(d);
  if (f.unidade_base) n.comTamanho++;
  n.precos += precos.length; n.lidlPlus += precos.filter((x) => x.condicao).length;
  if (SECO) { n.ok++; continue; }
  try {
    if (f.preco != null) {
      const [[prev]] = await pool.query("SELECT preco FROM catalogo_produto WHERE fonte='lidl' AND sku_fonte=?", [f.sku_fonte]);
      if (!prev || Number(prev.preco) !== f.preco) {
        await pool.query("INSERT INTO catalogo_preco_hist (fonte, sku_fonte, preco, moeda, preco_por_base, visto_em) VALUES ('lidl',?,?,'EUR',?,NOW())", [f.sku_fonte, f.preco, f.preco_por_base]);
      }
    }
    const c = f.niveis.map((x) => x.slice(0, 90));
    await pool.query(
      `INSERT INTO catalogo_produto (fonte, sku_fonte, nome, marca, categoria_path, categoria, cat_n1, cat_n2, cat_n3, cat_n4, formato, unidade_base,
         formato_valor, preco, moeda, preco_por_base, url, imagem_url, product_type, scraped_at)
       VALUES ('lidl',?,?,?,?,?,?,?,?,?,?,?,?,?,'EUR',?,?,?,?,NOW())
       ON DUPLICATE KEY UPDATE nome=VALUES(nome), marca=VALUES(marca), categoria_path=COALESCE(VALUES(categoria_path), categoria_path),
         categoria=COALESCE(VALUES(categoria), categoria), cat_n1=VALUES(cat_n1), cat_n2=VALUES(cat_n2), cat_n3=VALUES(cat_n3), cat_n4=VALUES(cat_n4),
         formato=VALUES(formato), unidade_base=VALUES(unidade_base), formato_valor=VALUES(formato_valor),
         preco=VALUES(preco), preco_por_base=VALUES(preco_por_base), url=VALUES(url),
         imagem_url=COALESCE(VALUES(imagem_url), imagem_url), product_type=COALESCE(VALUES(product_type), product_type), scraped_at=NOW()`,
      [f.sku_fonte, tituloProduto(f.nome).slice(0, 255), tituloProduto(f.marca)?.slice(0, 140) ?? null, c.join('/') || null, c.at(-1) ?? null,
        c[0] ?? null, c[1] ?? null, c[2] ?? null, c[3] ?? null, f.formato, f.unidade_base, f.formato_valor, f.preco, f.preco_por_base,
        f.url ? `${cfg.base}${f.url}`.slice(0, 600) : null, f.imagem_url?.slice(0, 600) ?? null, f.product_type]);
    for (const x of precos) {
      await pool.query(
        `INSERT INTO catalogo_preco_datado (fonte, sku_fonte, tipo, preco, preco_normal, preco_por_base, condicao, moeda, valido_de, valido_ate, visto_em)
         VALUES ('lidl',?,?,?,?,?,?,'EUR',?,?,NOW())
         ON DUPLICATE KEY UPDATE preco_normal=VALUES(preco_normal), preco_por_base=VALUES(preco_por_base), condicao=VALUES(condicao), valido_ate=VALUES(valido_ate), visto_em=NOW()`,
        [f.sku_fonte, x.tipo, x.preco, x.preco_normal, x.preco_por_base, x.condicao, x.valido_de, x.valido_ate]);
    }
    n.ok++;
  } catch (e) { n.erro++; if (n.erro <= 5) console.error('  erro:', f.sku_fonte, e.message); }
}
const bom = n.ok > 0 && produtos.size >= total * 0.8 && n.erro === 0;
console.log(`${bom ? '✅' : '⚠️'} [lidl] ${JSON.stringify(n)}${SECO ? ' (seco: nada gravado)' : ''}`);
process.exit(bom ? 0 : 1);
