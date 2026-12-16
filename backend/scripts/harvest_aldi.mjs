// Colhe o Aldi (PT e ES). Uso (no servidor): node --env-file=.env scripts/harvest_aldi.mjs pt|es [LIMITE=n]
// - Sitemap de produtos + 1 página por produto, 1/s. Só comida, higiene e limpeza (scripts/fontes_aldi.json).
// - UPSERT em catalogo_produto, nunca DELETE. `preco` fica NULL: os preços têm DATAS (promoções da
//   semana e da próxima) e vão para catalogo_preco_datado (migr. 100) → ler por v_preco_vigente.
// - ES = só identificação, sem preço. Recusa do site (403/429) → para; 0 linhas → sai com código 1.
import { readFileSync } from 'node:fs';
import { getPool } from '../src/db.js';
import { lerProdutoAldi, fichaAldi, precosAldi } from '../src/normaliza/aldiNord.js';

const UA = 'Mozilla/5.0 (compatible; BigbagBot/0.1; +catalogo pessoal)';
const DELAY = Number(process.env.DELAY || 1000);
const LIMITE = Number(process.env.LIMITE || 0);
const cfg = JSON.parse(readFileSync(new URL('./fontes_aldi.json', import.meta.url), 'utf8'));
const pais = cfg.paises[process.argv[2]];
if (!pais) { console.error('uso: harvest_aldi.mjs pt|es'); process.exit(1); }
const { fonte, base } = pais;
const espera = (ms) => new Promise((r) => setTimeout(r, ms));

async function pagina(url) {
  for (let t = 0; ; t++) {
    try {
      const r = await fetch(url, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(30000) });
      if (r.ok) return await r.text();
      if (r.status === 404 || r.status === 410) return null;
      const e = new Error(`HTTP ${r.status}`); e.recusa = r.status === 403 || r.status === 429; throw e;
    } catch (e) { if (e.recusa || t >= 2) throw e; await espera(3000 * (t + 1)); }
  }
}

const pool = getPool();
const mapa = await pagina(`${base}/sitemaps/.aldi-nord-sitemap-products.xml`);
let urls = [...new Set([...String(mapa).matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1].trim()))].filter((u) => u.startsWith(`${base}/`));
const noMapa = urls.length;
if (LIMITE) urls = urls.sort(() => Math.random() - 0.5).slice(0, LIMITE);
console.log(`[${fonte}] ${noMapa} produtos no sitemap; a ler ${urls.length}`);

const n = { ok: 0, vazia: 0, fora: 0, semDep: 0, precos: 0, erro: 0 };
let recusas = 0; let abortou = false;
for (const [i, url] of urls.entries()) {
  try {
    const p = lerProdutoAldi(await pagina(url));
    recusas = 0;
    const f = p && fichaAldi(p, cfg.departamentos);
    if (!p) n.vazia++;
    else if (!f) n.fora++;
    else {
      if (!f.product_type) n.semDep++;
      await pool.query(
        `INSERT INTO catalogo_produto (fonte, sku_fonte, nome, marca, formato, unidade_base, formato_valor, moeda, url, imagem_url, product_type, scraped_at)
         VALUES (?,?,?,?,?,?,?,'EUR',?,?,?,NOW())
         ON DUPLICATE KEY UPDATE nome=VALUES(nome), marca=VALUES(marca), formato=VALUES(formato), unidade_base=VALUES(unidade_base),
           formato_valor=VALUES(formato_valor), url=VALUES(url), imagem_url=COALESCE(VALUES(imagem_url), imagem_url),
           product_type=COALESCE(VALUES(product_type), product_type), scraped_at=NOW()`,
        [fonte, f.sku_fonte, f.nome.slice(0, 255), f.marca?.slice(0, 140) ?? null, f.formato, f.unidade_base, f.formato_valor, url.slice(0, 600), f.imagem_url?.slice(0, 600) ?? null, f.product_type]);
      if (pais.guardar_precos) for (const x of precosAldi(p)) {
        await pool.query(
          `INSERT INTO catalogo_preco_datado (fonte, sku_fonte, tipo, preco, preco_normal, preco_por_base, moeda, valido_de, valido_ate, visto_em)
           VALUES (?,?,?,?,?,?,'EUR',?,?,NOW())
           ON DUPLICATE KEY UPDATE preco_normal=VALUES(preco_normal), preco_por_base=VALUES(preco_por_base), valido_ate=VALUES(valido_ate), visto_em=NOW()`,
          [fonte, f.sku_fonte, x.tipo, x.preco, x.preco_normal, x.preco_por_base, x.valido_de, x.valido_ate]);
        n.precos++;
      }
      n.ok++;
    }
  } catch (e) {
    n.erro++;
    if (n.erro <= 5) console.error('  erro:', url, e.message);
    if (e.recusa && ++recusas >= 5) { console.error(`⚠️ [${fonte}] o site recusou 5 pedidos seguidos: parei`); abortou = true; break; }
  }
  if ((i + 1) % 100 === 0) console.log(`  …${i + 1}/${urls.length} ${JSON.stringify(n)}`);
  await espera(DELAY);
}
const [[c]] = await pool.query('SELECT COUNT(*) n FROM catalogo_produto WHERE fonte=?', [fonte]);
console.log(`${n.ok && !abortou ? '✅' : '⚠️'} [${fonte}] ${JSON.stringify(n)} · no catálogo: ${c.n}`);
process.exit(n.ok && !abortou ? 0 : 1);
