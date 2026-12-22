// Foto de cada item da lista de compras, para o Início (teste do dono, 2026-12-22). A foto é a do produto que a
// casa MAIS compra com esse nome (pelo código de barras dos talões); sem código (fruta solta, pão), a do produto
// de catálogo com o nome mais simples que começa pelo que está escrito. Sem foto → o ecrã mostra o nome.
import { existsSync } from 'node:fs';
import { IMG_DIR } from '../ingest/thumbCatalogo.js';
import { grupoDeNome, normAlfa } from './categoria.js';
import { paraTalao } from './nomesBr.js';

const FONTES_PT = ['continente', 'pingodoce', 'auchan'];
// Fruta e legume soltos não têm código: o que aparece com código é um derivado ("Banana desidratada", "polpa de tomate").
const derivado = (item, nomeCat) => item.grupo === 'frutas' && (grupoDeNome(nomeCat) !== 'frutas' || /\b(desidrat|liofil|seca?s?\b|chips|pure|polpa|snack|congelad|baby)/.test(normAlfa(nomeCat)));

// compras: [{ean, n, data}] do item; catalogo: Map(ean → [{id, nome, imagem_url}]) → linha do catálogo | null
export function fotoPelasCompras(item, compras, catalogo) {
  const ordem = [...compras].sort((a, b) => b.n - a.n || String(b.data).localeCompare(String(a.data))).map((c) => String(c.ean));
  if (item.ean) ordem.unshift(String(item.ean));
  for (const ean of ordem) {
    const c = (catalogo.get(ean) || []).find((x) => ean === String(item.ean) || !derivado(item, x.nome));
    if (c) return c;
  }
  return null;
}
// O nome do catálogo tem de COMEÇAR pelo que se escreveu; entre esses, primeiro o do Continente
// (o site tem a marca própria de quase tudo: "Banana Continente", não "Banana Assar"), e o mais curto é o mais genérico.
export function fotoPeloNome(item, linhas) {
  const alvo = normAlfa(paraTalao(item.nome)).trim();
  const boa = (n) => { const x = normAlfa(n).trim(); return x === alvo || x.startsWith(`${alvo} `) || x.startsWith(`${alvo}s `); };
  return linhas.filter((l) => boa(l.nome) && !derivado(item, l.nome) && (!item.grupo || item.grupo === 'outros' || grupoDeNome(l.nome) === item.grupo))
    .sort((a, b) => (b.fonte === 'continente') - (a.fonte === 'continente') || a.nome.length - b.nome.length || a.id - b.id)[0] || null;
}
// os sites guardam a foto a 2000 px (centenas de KB); o quadro do Início tem 74
export const pequena = (url) => String(url).replace(/([?&]s[wh])=\d+/g, '$1=280');
// a miniatura recortada, se temos a imagem guardada; senão o endereço da loja
const endereco = (c) => (existsSync(`${IMG_DIR}/${c.id}.jpg`) ? `/api/produto/foto-catalogo/${c.id}` : pequena(c.imagem_url));

// itens já resolvidos; skusPorItem = Map(id → {sids, compras?}) do resolvedor → { [id do item]: endereço }
export async function fotosDaLista(pool, itens, skusPorItem) {
  const sids = [...new Set([...skusPorItem.values()].flatMap((x) => [...x.sids]))];
  const [linhas] = sids.length ? await pool.query(
    `SELECT i.sku_id, i.ean, COUNT(*) AS n, MAX(f.data_compra) AS data FROM item i JOIN fatura f ON f.id = i.fatura_id
      WHERE i.sku_id IN (?) AND i.ean IS NOT NULL AND i.is_non_product = 0 GROUP BY i.sku_id, i.ean`, [sids]) : [[]];
  const eans = [...new Set([...linhas.map((l) => String(l.ean)), ...itens.filter((i) => i.ean).map((i) => String(i.ean))])];
  const [cat] = eans.length ? await pool.query(
    "SELECT id, ean, nome, imagem_url FROM catalogo_produto WHERE ean IN (?) AND imagem_url LIKE 'http%' ORDER BY FIELD(fonte,'continente','pingodoce','auchan') = 0, id", [eans]) : [[]];
  const catalogo = new Map();
  for (const c of cat) (catalogo.get(String(c.ean)) || catalogo.set(String(c.ean), []).get(String(c.ean))).push(c);
  const fotos = {};
  await Promise.all(itens.map(async (it) => {
    const x = skusPorItem.get(it.id);
    // marca pedida no nome ("Ketchup Heinz") → só as compras dessa marca
    const daMarca = x?.compras && new Set(x.compras.map((c) => String(c.ean)));
    const suas = linhas.filter((l) => x?.sids.has(l.sku_id) && (!daMarca || daMarca.has(String(l.ean))));
    let c = fotoPelasCompras(it, suas, catalogo);
    if (!c) {
      const palavras = normAlfa(paraTalao(it.nome)).split(/\s+/).filter((w) => w.length >= 3);
      if (palavras.length) {
        const [porNome] = await pool.query(
          `SELECT id, fonte, nome, imagem_url FROM catalogo_produto WHERE MATCH(nome, marca) AGAINST (? IN BOOLEAN MODE)
              AND fonte IN (?) AND imagem_url LIKE 'http%' ORDER BY CHAR_LENGTH(nome) LIMIT 80`, [palavras.map((w) => `+${w}*`).join(' '), FONTES_PT]);
        c = fotoPeloNome(it, porNome);
      }
    }
    if (c) fotos[it.id] = endereco(c);
  }));
  return fotos;
}
