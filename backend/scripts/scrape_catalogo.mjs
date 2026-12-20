// Scraper de catálogo de retalhistas PT → tabela unificada `catalogo_produto`.
// Genérico, com um ADAPTADOR por fonte (enumeração via sitemap + extração da
// ficha). robots-compliant: usa só sitemaps de produto + páginas de produto
// (ambos permitidos no Auchan e no Continente); NUNCA a pesquisa (Disallow).
//
// Uso:
//   node scripts/scrape_catalogo.mjs <fonte> [limite]
//   PROMOCOES=1 node scripts/scrape_catalogo.mjs continente   (só as promoções: categorias → páginas dos produtos com preço riscado)
//   CASA=1 node scripts/scrape_catalogo.mjs continente       (só os produtos que a casa compra; na leitura normal vão à frente)
//   AUCHAN_POOL=4 AUCHAN_DELAY=250 SO_NOVOS=1 node scripts/scrape_catalogo.mjs continente 30
import { gunzipSync } from 'node:zlib';
import { getPool } from '../src/db.js';
import { tamanhoCatalogo, zonaAuchan, zonaContinente } from '../src/normaliza/tamanhoCatalogo.js';
import { tituloProduto } from '../src/normaliza/titulo.js';
import { lerPrecoPD } from '../src/normaliza/precoPingoDoce.js';
import { promoPingoDoce, promoContinente, promosDaCategoria, categoriasContinente } from '../src/normaliza/promocaoPagina.js';
import { atualizarConteudoFicha } from '../src/normaliza/conteudo.js';
import { refrescarPpb } from '../src/normaliza/ppb.js';
import { urlTabNutricional, extrairNutricaoContinente } from '../src/ingest/nutricaoContinente.js';

// NB: sem acentos — o Continente devolve HTTP 400 se o User-Agent tiver chars não-ASCII.
const UA = 'Mozilla/5.0 (compatible; BigbagBot/0.1; +catalogo pessoal)';
const FONTE = (process.argv[2] || '').toLowerCase();
const LIMITE = Number(process.argv[3] || process.env.LIMITE || 0);
const POOL = Number(process.env.POOL || 4);
const DELAY = Number(process.env.DELAY || 250);
const SO_NOVOS = process.env.SO_NOVOS !== '0';
// Com SO_NOVOS e LIMITE: o que sobra do limite relê produtos já guardados há mais de N dias (0 = não relê).
// Sem isto, num site lido gota a gota (Continente) cada preço ficava para sempre o do 1.º dia.
const RELER_DIAS = Number(process.env.RELER_DIAS || 0);
const PROMOCOES = process.env.PROMOCOES === '1';
const CASA = process.env.CASA === '1';
const HOJE = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Lisbon' }).format(new Date());

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : null);
const locs = (xml) => [...String(xml).matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/gi)].map((m) => m[1]);
const prettify = (s) => String(s || '').replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()).trim();
const ENT = { amp: '&', quot: '"', apos: "'", nbsp: ' ', aacute: 'á', agrave: 'à', acirc: 'â', atilde: 'ã',
  eacute: 'é', egrave: 'è', ecirc: 'ê', iacute: 'í', oacute: 'ó', ocirc: 'ô', otilde: 'õ', uacute: 'ú', ccedil: 'ç',
  Aacute: 'Á', Atilde: 'Ã', Acirc: 'Â', Eacute: 'É', Ecirc: 'Ê', Iacute: 'Í', Oacute: 'Ó', Ocirc: 'Ô', Otilde: 'Õ', Uacute: 'Ú', Ccedil: 'Ç' };
const decode = (s) => String(s || '')
  .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
  .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(+d))
  .replace(/&([a-z]+);/gi, (m, n) => (n in ENT ? ENT[n] : ' '))
  .replace(/\s+/g, ' ').trim();

async function fetchText(url, tentativas = 3) {
  for (let i = 0; i < tentativas; i++) {
    try {
      const ctrl = new AbortController();
      const t = setTimeout(() => ctrl.abort(), 20000);
      const r = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'text/html,application/xml' }, signal: ctrl.signal });
      clearTimeout(t);
      if (r.status === 404) return null;
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return await r.text();
    } catch (e) {
      if (i === tentativas - 1) throw e;
      await sleep(600 * (i + 1));
    }
  }
}

// Lê um sitemap (descomprime se vier gzipado — alguns sites, ex. Lidl, servem .gz).
async function fetchSitemap(url, tentativas = 3) {
  for (let i = 0; i < tentativas; i++) {
    try {
      const ctrl = new AbortController();
      const t = setTimeout(() => ctrl.abort(), 25000);
      const r = await fetch(url, { headers: { 'User-Agent': UA } , signal: ctrl.signal });
      clearTimeout(t);
      if (!r.ok) throw new Error('HTTP ' + r.status);
      let buf = Buffer.from(await r.arrayBuffer());
      if (buf[0] === 0x1f && buf[1] === 0x8b) buf = gunzipSync(buf); // magic gzip
      return buf.toString('utf8');
    } catch (e) {
      if (i === tentativas - 1) throw e;
      await sleep(600 * (i + 1));
    }
  }
}

function jsonLdProduct(html) {
  for (const b of [...html.matchAll(/<script[^>]+application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)].map((m) => m[1])) {
    let j; try { j = JSON.parse(b); } catch { continue; }
    for (const o of Array.isArray(j) ? j : [j]) {
      const tp = o && o['@type'];
      if (tp === 'Product' || (Array.isArray(tp) && tp.includes('Product'))) return o;
    }
  }
  return null;
}

const niveisToCat = (niveis) => ({
  categoria_path: niveis.length ? niveis.join('/') : null, categoria: niveis.length ? prettify(niveis[niveis.length - 1]) : null,
  cat_n1: niveis[0] || null, cat_n2: niveis[1] || null, cat_n3: niveis[2] || null, cat_n4: niveis[3] || null,
});

// NUTRIÇÃO + INGREDIENTES das páginas do AUCHAN (HTML estático, 2026-06-11):
// <span class="auc-pdp-nutritional-disclaimer">Valores Nutricionais por: 100 Gramas …</span>
// <div class="auc-pdp-nutritional-table"><table><tr><td>Energia</td><td>494.00</td><td>kcal</td>…
// Só aceita base "por: 100 …" (g/ml) — outra base (por porção) fica de fora para
// não poluir comparações por 100 g. Ingredientes vêm da secção própria, com os
// ALERGÉNIOS EM MAIÚSCULAS (rotulagem UE) — preservados tal e qual.
function extrairNutricaoAuchan(html) {
  const out = { nutricao: null, nutricao_base: null, ingredientes: null };
  const mIng = html.match(/Ingredientes\/Composi[^<]*<\/h3>\s*<ul[^>]*>\s*<li[^>]*>([\s\S]*?)<\/li>/i);
  if (mIng) out.ingredientes = decode(mIng[1].replace(/<[^>]+>/g, ' ')).slice(0, 3000) || null;
  const disc = html.match(/auc-pdp-nutritional-disclaimer[^>]*>\s*([^<]+)/i)?.[1];
  if (disc) out.nutricao_base = decode(disc).slice(0, 80) || null;
  if (out.nutricao_base && !/por:\s*100/i.test(out.nutricao_base)) return out; // base ≠ 100g/ml → não comparável
  const tab = html.match(/auc-pdp-nutritional-table[\s\S]*?<table>([\s\S]*?)<\/table>/i)?.[1];
  if (!tab) return out;
  const rows = [...tab.matchAll(/<tr><td>([^<]+)<\/td><td>([^<]+)<\/td><td>([^<]*)<\/td><\/tr>/gi)]
    .map((m) => ({ n: decode(m[1]).toLowerCase(), v: num(String(m[2]).trim()), u: decode(m[3]).toLowerCase() }));
  const val = (re, u) => rows.find((r) => re.test(r.n) && (!u || r.u === u) && r.v != null)?.v ?? null;
  const nut = {
    energia_kcal: val(/^energia/, 'kcal'),
    gordura: val(/^l[ií]pidos/),
    gordura_saturada: val(/saturados/),
    hidratos: val(/^hidratos/),
    acucares: val(/a[çc][úu]cares/),
    proteina: val(/^prote[ií]na/),
    sal: val(/^sal\b/),
    fibra: val(/^fibra/),
  };
  if (Object.values(nut).some((v) => v != null)) out.nutricao = nut;
  return out;
}

// NUTRIÇÃO + INGREDIENTES das páginas do PINGO DOCE (HTML estático, 2026-06-11):
// <table class="nutrition-table"> com section-header "Valores médios por 100 g de
// produto (não preparado)" e linhas <td>Energia (kcal)</td><td>205.0</td> — a
// unidade vem no NOME do nutriente. Só aceita base "por 100 g/ml". Ingredientes
// no texto "Ingredientes: …" (alergénios em MAIÚSCULAS, rotulagem UE).
function extrairNutricaoPD(html) {
  const out = { nutricao: null, nutricao_base: null, ingredientes: null };
  const mIng = html.match(/Ingredientes:\s*([^<]{10,})/);
  if (mIng) out.ingredientes = decode(`Ingredientes: ${mIng[1]}`).slice(0, 3000) || null;
  const mTab = html.match(/nutrition-table[\s\S]*?<\/table>/i);
  if (!mTab) return out;
  const bloco = mTab[0];
  const mBase = bloco.match(/section-header[^>]*>\s*([^<]+)/i);
  if (mBase) out.nutricao_base = decode(mBase[1]).slice(0, 80) || null;
  if (out.nutricao_base && !/por\s*100\s*(g|ml)/i.test(out.nutricao_base)) return out; // por porção → fora
  const rows = [...bloco.matchAll(/<tr>\s*<td>([^<]+)<\/td>\s*<td>([^<]*)<\/td>\s*<\/tr>/gi)]
    .map((m) => ({ n: decode(m[1]).toLowerCase(), v: num(String(m[2]).replace(',', '.').trim()) }));
  const val = (re) => rows.find((r) => re.test(r.n) && r.v != null)?.v ?? null;
  const nut = {
    energia_kcal: val(/^energia \(kcal\)/),
    gordura: val(/^l[ií]pidos/),
    gordura_saturada: val(/saturados/),
    hidratos: val(/^hidratos/),
    acucares: val(/a[çc][úu]cares/),
    proteina: val(/^prote[ií]na/),
    sal: val(/^sal\b/),
    fibra: val(/^fibra/),
  };
  if (Object.values(nut).some((v) => v != null)) out.nutricao = nut;
  return out;
}

const FONTES = {
  auchan: {
    sitemapIndex: 'https://www.auchan.pt/sitemap_index.xml',
    sitemapMatch: /-product\.xml/i,
    // Departamentos RELEVANTES p/ cesto de supermercado (dono 2026-06-16): food +
    // bebidas/bio + drogaria (limpeza/higiene/saude/beleza) + bebe + animais. EXCLUI
    // bazar nao-mercearia (tecnologia, brinquedos, eletrodomesticos, automovel/bricolage,
    // roupa, viagem, casa-e-jardim, papelaria). Antes so apanhava o alimentar -> auchan
    // ficava 0% nao-food, criando um gap que o harvest PrestaShop tapava por fora.
    filtros: ['/alimentacao/', '/produtos-frescos/', '/bebidas-e-garrafeira/',
      '/biologicos-e-alternativas/', '/limpeza-e-cuidados-do-lar/', '/beleza-e-higiene/',
      '/saude-e-bem-estar/', '/o-mundo-do-bebe/', '/animais/'],
    skuDoUrl: (u) => u.match(/\/(\d+)\.html?$/)?.[1] || null,
    extrair(url, html) {
      const p = jsonLdProduct(html); if (!p) return null;
      const nome = String(p.name || '').trim(); if (!nome) return null;
      const preco = num(Array.isArray(p.offers) ? p.offers[0]?.price : p.offers?.price);
      const niveis = new URL(url).pathname.split('/').filter(Boolean).slice(1, -2);
      return {
        ean: String(p.gtin13 || p.gtin || '').replace(/\D/g, '') || null,
        nome: nome.slice(0, 255), marca: ((typeof p.brand === 'object' ? p.brand?.name : p.brand) || null)?.toString().slice(0, 140) || null,
        ...niveisToCat(niveis),
        preco, moeda: (Array.isArray(p.offers) ? p.offers[0]?.priceCurrency : p.offers?.priceCurrency) || 'EUR',
        imagem_url: ((Array.isArray(p.image) ? p.image[0] : p.image) || null)?.toString().slice(0, 600) || null,
        ...tamanhoCatalogo({ nome, preco, ...zonaAuchan(html) }),
        ...extrairNutricaoAuchan(html),
      };
    },
  },
  continente: {
    sitemapIndex: 'https://www.continente.pt/sitemap_index.xml',
    sitemapMatch: /-product\.xml/i,
    filtros: [], // URLs são /produto/… (sem categoria no path) → apanha tudo
    skuDoUrl: (u) => u.match(/-(\d+)\.html?$/)?.[1] || null,
    async extrair(url, html) {
      const p = jsonLdProduct(html); if (!p) return null;
      const nome = String(p.name || '').trim(); if (!nome) return null;
      const preco = num(Array.isArray(p.offers) ? p.offers[0]?.price : p.offers?.price);
      // EAN real: parâmetro &ean= numa URL embebida (o JSON-LD não traz gtin13).
      // No HTML o '&' vem como '&amp;' → o char antes de 'ean=' é ';'. Aceita ?, &, ;.
      const ean = (html.match(/[?&;]ean=(\d{8,14})/i)?.[1]) || null;
      // categoria: breadcrumb schema.org — nomes em <span itemprop="name">, tirando o "Página inicial".
      let niveis = [];
      const bi = html.search(/class="breadcrumbs"/);
      if (bi >= 0) {
        niveis = [...html.slice(bi, bi + 8000).matchAll(/itemprop="name"[^>]*>([^<]{1,300})<\/span>/gi)] // o nome vem rodeado de ~60 espaços
          .map((m) => decode(m[1])).filter(Boolean)
          .filter((t) => !/^(p[aá]gina inicial|in[ií]cio|home)$/i.test(t));
      }
      // nutrição + ingredientes: 2.º fetch ao separador AJAX (best-effort — uma
      // falha aqui NÃO perde o produto). O `data-url` traz pid+ean+supplierid.
      let nutri = { nutricao: null, nutricao_base: null, ingredientes: null };
      try {
        const ep = urlTabNutricional(html);
        if (ep) { const frag = await fetchText(ep); if (frag) nutri = extrairNutricaoContinente(frag); }
      } catch { /* separador indisponível — segue sem nutrição */ }
      return {
        ean, nome: nome.slice(0, 255), marca: ((typeof p.brand === 'object' ? p.brand?.name : p.brand) || null)?.toString().slice(0, 140) || null,
        ...niveisToCat(niveis.map((n) => n.slice(0, 90))),
        preco, moeda: (Array.isArray(p.offers) ? p.offers[0]?.priceCurrency : p.offers?.priceCurrency) || 'EUR',
        imagem_url: ((Array.isArray(p.image) ? p.image[0] : p.image) || null)?.toString().slice(0, 600) || null,
        ...tamanhoCatalogo({ nome, preco, ...zonaContinente(html) }),
        promo: promoContinente(html, HOJE),
        ...nutri,
      };
    },
  },
  // Lidl: scripts/harvest_lidl.mjs (a página do produto não traz tamanho; a pesquisa do site traz).
  // Pingo Doce: SFCC (como Auchan/Continente), ~20k produtos, categoria no path
  // do URL, nome/marca no JSON-LD. SEM EAN (não o publica). Útil para nome+categoria
  // dos itens de talões DO Pingo Doce (cadeia grande). Aceita o nosso UA de bot.
  // BÓNUS (2026-06-11): o `description` do JSON-LD é a ABREVIATURA DE TALÃO oficial
  // ("IOG MAG PD NAT 125G") → guarda-se em `descricao_curta` (matching verbatim
  // talão↔catálogo) e dela extrai-se o TAMANHO que falta aos nomes do site.
  pingodoce: {
    sitemapIndex: 'https://www.pingodoce.pt/home/sitemap_index.xml',
    sitemapMatch: /-product\.xml/i,
    filtros: [],
    skuDoUrl: (u) => u.match(/-(\d+)\.html?$/)?.[1] || null,
    extrair(url, html) {
      const p = jsonLdProduct(html); if (!p) return null;
      const nome = String(p.name || '').trim(); if (!nome) return null;
      const pag = lerPrecoPD(html); // o JSON-LD não traz preço: está no HTML, com o tamanho
      const preco = pag?.preco ?? null;
      const niveis = new URL(url).pathname.split('/').filter(Boolean).slice(2, -1); // tira 'home','produtos' e o slug do produto
      const desc = typeof p.description === 'string' ? decode(p.description).slice(0, 80) || null : null;
      // formato: o nome do site não tem tamanho (vira "1un" degenerado); a abreviatura
      // de talão tem ("125G", "6X1,5L") → prefere o formato dela quando é real.
      const fmtNome = tamanhoCatalogo({ nome, preco });
      const fmtDesc = desc ? tamanhoCatalogo({ nome: desc, preco }) : null;
      const degenerado = (f) => !f?.formato_valor || (f.formato_valor === 1 && f.unidade_base === 'un');
      const doNome = degenerado(fmtNome) && !degenerado(fmtDesc) ? fmtDesc : fmtNome;
      // o tamanho da página manda; só um "1 Un" cede ao tamanho real escrito no nome/abreviatura
      const fmt = pag?.formato && !(degenerado(pag) && !degenerado(doNome)) ? pag : doNome;
      return {
        ean: null, // o Pingo Doce não publica EAN
        nome: nome.slice(0, 255), marca: ((typeof p.brand === 'object' ? p.brand?.name : p.brand) || null)?.toString().slice(0, 140) || null,
        descricao_curta: desc,
        ...niveisToCat(niveis.map((n) => n.slice(0, 90))),
        preco, moeda: (Array.isArray(p.offers) ? p.offers[0]?.priceCurrency : p.offers?.priceCurrency) || 'EUR',
        imagem_url: ((Array.isArray(p.image) ? p.image[0] : p.image) || null)?.toString().slice(0, 600) || null,
        formato: fmt.formato, unidade_base: fmt.unidade_base, formato_valor: fmt.formato_valor, preco_por_base: fmt.preco_por_base,
        promo: promoPingoDoce(html, HOJE), ao_quilo: !!pag?.ao_quilo,
        ...extrairNutricaoPD(html),
      };
    },
  },
};

async function upsert(pool, fonte, sku, url, f) {
  // HISTÓRICO DE PREÇO (regra do dono): lê o preço ANTERIOR e, se mudou ou é novo, regista no
  // catalogo_preco_hist (append-only — o anterior NUNCA se perde). Mesmo padrão dos harvesters VTEX.
  if (f.preco != null) {
    const [[prev]] = await pool.query('SELECT preco FROM catalogo_produto WHERE fonte=? AND sku_fonte=?', [fonte, sku]);
    if (!prev || Number(prev.preco) !== Number(f.preco)) {
      await pool.query(
        'INSERT INTO catalogo_preco_hist (fonte, sku_fonte, ean, preco, moeda, preco_por_base, visto_em) VALUES (?,?,?,?,?,?,NOW())',
        [fonte, sku, f.ean, f.preco, f.moeda, f.preco_por_base],
      );
    }
  }
  await pool.query(
    `INSERT INTO catalogo_produto
       (fonte, sku_fonte, ean, nome, marca, descricao_curta, categoria_path, categoria, cat_n1, cat_n2, cat_n3, cat_n4,
        formato, unidade_base, formato_valor, preco, moeda, preco_por_base, nutricao, nutricao_base, ingredientes, url, imagem_url, scraped_at)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?, NOW())
     ON DUPLICATE KEY UPDATE ean=VALUES(ean), nome=VALUES(nome), marca=VALUES(marca),
       descricao_curta=COALESCE(VALUES(descricao_curta), descricao_curta), categoria_path=VALUES(categoria_path),
       categoria=VALUES(categoria), cat_n1=VALUES(cat_n1), cat_n2=VALUES(cat_n2), cat_n3=VALUES(cat_n3), cat_n4=VALUES(cat_n4),
       formato=VALUES(formato), unidade_base=VALUES(unidade_base), formato_valor=VALUES(formato_valor), preco=VALUES(preco),
       moeda=VALUES(moeda), preco_por_base=VALUES(preco_por_base),
       nutricao=COALESCE(VALUES(nutricao), nutricao), nutricao_base=COALESCE(VALUES(nutricao_base), nutricao_base),
       ingredientes=COALESCE(VALUES(ingredientes), ingredientes), url=VALUES(url), imagem_url=VALUES(imagem_url), scraped_at=NOW()`,
    [fonte, sku, f.ean, tituloProduto(f.nome), tituloProduto(f.marca), f.descricao_curta || null, f.categoria_path, f.categoria, f.cat_n1, f.cat_n2, f.cat_n3, f.cat_n4,
      f.formato, f.unidade_base, f.formato_valor, f.preco, f.moeda, f.preco_por_base,
      f.nutricao ? JSON.stringify(f.nutricao) : null, f.nutricao_base || null, f.ingredientes || null, url, f.imagem_url],
  );
}

// PROMOÇÃO com data (catalogo_preco_datado). A mesma promoção vista outra vez só renova `visto_em`;
// a que deixou de estar na página acaba ontem (a linha fica: histórico nunca se apaga).
async function gravarPromo(pool, fonte, sku, f0) {
  const f = f0.ao_quilo ? { ...f0, preco: f0.preco_por_base } : f0; // de balança: a promoção é o €/kg, não o preço de uma maçã
  const p = f.preco > 0 ? f.promo : null;
  let id = null;
  if (p) {
    const normal = Number((f.preco * p.fator).toFixed(2));
    const [[ja]] = await pool.query(
      "SELECT id FROM catalogo_preco_datado WHERE fonte=? AND sku_fonte=? AND tipo='promocao' AND preco=? AND valido_ate=? LIMIT 1", [fonte, sku, f.preco, p.valido_ate]);
    if (ja) {
      id = ja.id;
      await pool.query('UPDATE catalogo_preco_datado SET preco_normal=?, preco_por_base=?, visto_em=NOW() WHERE id=?', [normal, f.preco_por_base, id]);
    } else {
      // o site não diz quando começou: conta desde o dia em que a vimos
      const [r] = await pool.query(
        `INSERT INTO catalogo_preco_datado (fonte, sku_fonte, tipo, preco, preco_normal, preco_por_base, moeda, valido_de, valido_ate, visto_em)
         VALUES (?,?,'promocao',?,?,?,?,?,?,NOW())
         ON DUPLICATE KEY UPDATE id=LAST_INSERT_ID(id), preco_normal=VALUES(preco_normal), preco_por_base=VALUES(preco_por_base), valido_ate=VALUES(valido_ate), visto_em=NOW()`,
        [fonte, sku, f.preco, normal, f.preco_por_base, f.moeda || 'EUR', HOJE, p.valido_ate]);
      id = r.insertId;
    }
  }
  await pool.query("UPDATE catalogo_preco_datado SET valido_ate = ? - INTERVAL 1 DAY WHERE fonte=? AND sku_fonte=? AND tipo='promocao' AND valido_ate >= ? AND id <> ?", [HOJE, fonte, sku, HOJE, id || 0]);
  return !!id;
}

// Continente: as categorias mostram 36 produtos por página, com o preço riscado. Só se abre a página do
// produto quando a promoção é nova (é lá que está a data de fim); a já conhecida só renova `visto_em`.
async function promocoesPorVer(pool, cfg) {
  const inicio = await fetchText('https://www.continente.pt/supermercado/mercearia/');
  let cats = categoriasContinente(inicio);
  if (cats.length < 100) throw new Error(`só ${cats.length} categorias: a página mudou`);
  if (LIMITE > 0) cats = cats.slice(0, LIMITE);
  const [ativas] = await pool.query("SELECT id, sku_fonte, preco FROM catalogo_preco_datado WHERE fonte=? AND tipo='promocao' AND valido_ate >= ?", [FONTE, HOJE]);
  const conhecidas = new Map(ativas.map((a) => [`${a.sku_fonte}|${Number(a.preco)}`, a.id]));
  const novas = new Set(), vistas = new Set();
  let erros = 0, seguidos = 0;
  for (const c of cats) {
    try {
      for (const p of promosDaCategoria(await fetchText(c))) {
        const id = conhecidas.get(`${cfg.skuDoUrl(p.url)}|${p.preco}`);
        if (id) vistas.add(id); else novas.add(p.url);
      }
      seguidos = 0;
    } catch (e) { erros++; if (++seguidos >= 10) throw new Error(`10 categorias seguidas com erro (${e.message}): bloqueio ativo, paro`); }
    await sleep(DELAY);
  }
  if (vistas.size) await pool.query('UPDATE catalogo_preco_datado SET visto_em=NOW() WHERE id IN (?)', [[...vistas]]);
  console.log(`[${FONTE}] promoções: ${cats.length} categorias (${erros} erros), ${vistas.size} já conhecidas, ${novas.size} por abrir.`);
  return [...novas];
}

// Produtos que a casa comprou (código no talão) ou que esperam decisão em /admin › EANs: relidos todas as semanas.
// No catálogo inteiro a vez deles demorava mais de um mês, e o tamanho e o preço deles são os que se usam.
async function urlsDaCasa(pool, { semTamanho = false } = {}) {
  const [a] = await pool.query('SELECT DISTINCT ean FROM item WHERE ean IS NOT NULL');
  const [b] = await pool.query("SELECT ean, alternativas FROM match_ean_sugestao WHERE estado='pendente'");
  const eans = new Set([...a.map((x) => x.ean), ...b.flatMap((x) => [x.ean, ...String(x.alternativas || '').split('||').map((t) => t.split('|')[0])])].filter(Boolean));
  if (!eans.size) return [];
  const [c] = await pool.query(
    `SELECT url FROM catalogo_produto WHERE fonte=? AND ean IN (?) AND url IS NOT NULL
        AND (scraped_at < NOW() - INTERVAL 7 DAY ${semTamanho ? "OR formato IS NULL OR formato = '1un'" : ''}) ORDER BY scraped_at`, [FONTE, [...eans]]);
  return c.map((x) => x.url);
}

// O site passou a dizer o tamanho de um produto já comprado → a ficha sem tamanho ganha-o, e as compras o €/kg.
// Só onde falta: o que já está preenchido pode ter sido corrigido à mão.
async function completarTamanhos(pool) {
  const [f] = await pool.query(
    `SELECT ean FROM produto_ean WHERE conteudo_valor IS NULL AND ean IN (SELECT ean FROM item WHERE ean IS NOT NULL)
        AND ean IN (SELECT ean FROM catalogo_produto WHERE fonte=? AND formato IS NOT NULL)`, [FONTE]);
  for (const { ean } of f) await atualizarConteudoFicha(pool, ean);
  const n = f.length ? await refrescarPpb(pool) : 0;
  console.log(`[${FONTE}] fichas da casa sem tamanho revistas: ${f.length}; compras com novo preço por kg/L/un: ${n}.`);
}

async function main() {
  const cfg = FONTES[FONTE];
  if (!cfg) { console.error(`fonte inválida. usa: ${Object.keys(FONTES).join(' | ')}`); process.exit(1); }
  const pool = getPool();
  let urls = [];
  if (PROMOCOES) {
    if (FONTE !== 'continente') { console.error('PROMOCOES=1 só existe para o continente (nas outras, a leitura normal já as traz)'); process.exit(1); }
    urls = await promocoesPorVer(pool, cfg);
  } else if (CASA) {
    urls = await urlsDaCasa(pool, { semTamanho: true });
  } else {
  console.log(`[${FONTE}] a ler sitemaps…`);
  const idx = await fetchSitemap(cfg.sitemapIndex);
  const sms = locs(idx).filter((u) => cfg.sitemapMatch.test(u));
  for (const sm of sms) urls.push(...locs(await fetchSitemap(sm)));
  const total = urls.length;
  if (cfg.filtros.length) urls = urls.filter((u) => cfg.filtros.some((f) => u.includes(f)));
  console.log(`[${FONTE}] sitemaps produto: ${sms.length} | URLs: ${total} (após filtro: ${urls.length})`);

  if (SO_NOVOS) {
    const [ex] = await pool.query('SELECT sku_fonte, scraped_at < NOW() - INTERVAL ? DAY AS velho FROM catalogo_produto WHERE fonte=?', [RELER_DIAS || 1, FONTE]);
    const has = new Set(ex.map((r) => String(r.sku_fonte)));
    const velhos = new Set(ex.filter((r) => r.velho).map((r) => String(r.sku_fonte)));
    const todas = urls;
    const antes = urls.length;
    urls = urls.filter((u) => { const s = cfg.skuDoUrl(u); return !(s && has.has(s)); });
    if (antes !== urls.length) console.log(`[${FONTE}] resumível: ${antes - urls.length} já feitos, restam ${urls.length}.`);
    if (RELER_DIAS > 0 && LIMITE > urls.length) {
      // ordem ao acaso: páginas que dão sempre erro não ficam a tapar a frente da fila
      const fila = todas.filter((u) => velhos.has(String(cfg.skuDoUrl(u)))).map((u) => [Math.random(), u]).sort((a, b) => a[0] - b[0]);
      const reler = fila.slice(0, LIMITE - urls.length).map(([, u]) => u);
      console.log(`[${FONTE}] a reler ${reler.length} de ${fila.length} com mais de ${RELER_DIAS} dias.`);
      urls = [...urls, ...reler];
    }
  }
  if (RELER_DIAS > 0) {
    const casa = await urlsDaCasa(pool);
    if (casa.length) console.log(`[${FONTE}] ${casa.length} produtos da casa à frente.`);
    const skus = new Set(casa.map((u) => cfg.skuDoUrl(u)));
    urls = [...casa, ...urls.filter((u) => !skus.has(cfg.skuDoUrl(u)))];
  }
  if (LIMITE > 0) urls = urls.slice(0, LIMITE);
  }
  console.log(`[${FONTE}] a processar ${urls.length} (pool=${POOL}, delay=${DELAY}ms)…\n`);

  let promos = 0, ok = 0, semFicha = 0, semEan = 0, erro = 0, feitos = 0, errosSeguidos = 0;
  async function worker(lista) {
    for (const url of lista) {
      // CIRCUIT-BREAKER: 25 erros SEGUIDOS = anti-bot ativo (Continente devolve
      // 471/474 ao IP) → aborta em vez de insistir e endurecer o bloqueio.
      if (errosSeguidos >= 25) { console.error(`[${FONTE}] ${errosSeguidos} erros seguidos — bloqueio ativo, a abortar.`); break; }
      try {
        const html = await fetchText(url);
        const sku = cfg.skuDoUrl(url);
        if (!html || !sku) { semFicha++; }
        else {
          const f = await cfg.extrair(url, html);
          if (!f) { semFicha++; }
          else { await upsert(pool, FONTE, sku, url, f); ok++; if ('promo' in f && await gravarPromo(pool, FONTE, sku, f)) promos++; if (!f.ean) semEan++; }
        }
        errosSeguidos = 0;
      } catch (e) { erro++; errosSeguidos++; if (erro <= 5) console.error('  erro:', url.split('/').pop(), e.message); }
      feitos++;
      if (feitos % 25 === 0) console.log(`  …${feitos}/${urls.length} (ok ${ok}, s/ean ${semEan}, s/ficha ${semFicha}, erro ${erro})`);
      await sleep(DELAY);
    }
  }
  const baldes = Array.from({ length: POOL }, () => []);
  urls.forEach((u, i) => baldes[i % POOL].push(u));
  await Promise.all(baldes.map(worker));

  console.log(`\n✅ [${FONTE}] ${ok} guardados (${semEan} sem EAN), ${semFicha} sem ficha, ${erro} erros, ${promos} em promoção.`);
  await completarTamanhos(pool).catch((e) => console.error(`[${FONTE}] completar tamanhos:`, e.message));
  const [[c]] = await pool.query('SELECT COUNT(*) n, COUNT(ean) com_ean FROM catalogo_produto WHERE fonte=?', [FONTE]);
  console.log(`[${FONTE}] no catálogo: ${c.n} (${c.com_ean} com EAN).`);
  process.exit(0);
}
main().catch((e) => { console.error('FATAL:', e); process.exit(1); });
