// Lista de compras PARTILHADA da família. Fonte de verdade no servidor (MySQL);
// os clientes sincronizam por polling curto enquanto a folha está aberta e fazem
// updates otimistas. Cada item guarda quem o adicionou e quem o riscou (cor do
// membro na UI). Preços: melhor preço unitário das ÚLTIMAS 3 compras do produto
// (e onde), + último preço no mercado selecionado (?mercado=) quando existe.
import { umaVez } from '../listaOp.js';
import { agruparFormas, chaveMarca, marcaIndiferente, marcarCompras } from '../marcaCompra.js';
import { precosComparaveis } from '../precoVariantes.js';
import { formaGeral, formaLista, frescoGeral, oQueProcura, pedeHabitual, semDetalheNaLista } from '../nomeGeral.js';
import { nomeLista, semTipoRepetido } from '../normaliza/nomeLista.js';
import { Router } from 'express';
import { createHash } from 'crypto';
import { requireAuth } from '../auth.js';
import { listaDe } from '../listaId.js';
import { getPool } from '../db.js';
import { grupoNaLista, grupoDeTexto, grupoDeNome, grupoPorTipo, tokenCasa, tokenCanon, singularizar, chaveItemLista, norm, tipoConsumidor, TIPOS_NOME, nomeSemMarca, marcaEhTipo } from '../normaliza/categoria.js';
import { paraTalao } from '../normaliza/nomesBr.js';
// de barrar = potinho, mesmo quando os talões não trazem o peso e parecem de balança (dono, 2026-12-20)
export const sempreEmbalado = (nome) => /\bbarrar\b/i.test(paraTalao(nome));
import { grupoGeral, geralSemPreco, pedidoGeral, secaoGeral } from '../normaliza/gruposLista.js';
import { JANELA_DIAS, deveEstarAcabando, ehHabitual } from '../normaliza/ritmoCompra.js';
import { mesmoPedido } from '../normaliza/detalheCompra.js';
import { classificarPorCatalogo } from '../normaliza/classificarCatalogo.js';
import { marcaDeterministica } from '../normaliza/marca.js';
import { pecasDaLinha } from '../normaliza/formato.js';
import { aplicarPrecoCatalogo, aplicarSeccaoCatalogo, catalogoDoMercado, precoKgDaLoja } from '../normaliza/referenciaCatalogo.js';
import { ondeIr, REGRAS as REGRAS_IR } from '../normaliza/ondeIr.js';
import { compraNoMercado, mesmoProduto, MESES as MESES_MERCADO } from '../normaliza/comprasNoMercado.js';
import { aplicarPromocoes, promocoesCompradas, promocoesParadas, promocoesPorLoja, versaoPromocoes } from '../normaliza/promocoesLista.js';
import { aplicarCupons, versaoCupons } from '../normaliza/cuponsLista.js';
import { pesoPelaImagem, versaoPesoImg } from '../ingest/pesoImagem.js';
import { chatCompletion } from '../openrouter.js';
import { config } from '../config.js';

export const listaRouter = Router();
listaRouter.use(requireAuth);

const num = (v) => (v == null ? null : Math.round(Number(v) * 100) / 100);
// norm vem de normaliza/categoria.js (unificação 2026-06-13)

// Unidade de VENDA de um item da lista (como se compra de facto, não "à unidade"):
// ovos vendem-se à dúzia, não 1 a 1. Devolve o rótulo singular (o frontend
// pluraliza) ou null (= contagem simples). Determinístico; extensível por caso.
function unidadeVenda(nome) {
  const n = norm(nome);
  // SÓ quando o produto É ovos (palavra-CABEÇA, início do nome) — não "Massa com
  // Ovo", "Doce de Ovos", "Pão de Ovo", onde o ovo é ingrediente. Ovos → dúzia.
  if (/^ovos?\b/.test(n)) return 'dúzia';
  return null;
}

// Casa um NOME de lista ("Leite", "Presunto") aos SKUs por TOKENS-palavra (não
// igualdade exata — "Leite" tem de casar "Leite Meio Gordo"). Prioriza o
// SUBSTANTIVO-CABEÇA: "Leite" prefere SKUs que COMEÇAM por "Leite", não "Doce de
// Leite" (mesma regra do matchProduto da consulta). Fracos só se não houver fortes.
// Na lista escrevem-se palavras INTEIRAS e os SKUs têm nomes completos: a tolerância a abreviaturas
// do tokenCasa (nome = raiz do pedido, p/ talões) aqui só enganava — "Granola" casava o presunto
// "GRAN Reserva" e herdava-lhe a secção e o preço. Aceita-se a raiz só com até 2 letras de diferença.
export function recentesPorPedido(linhas, nomeDoSku, n = 3) {
  const porPedido = new Map();
  for (const r of linhas) { const k = semDetalheNaLista(nomeDoSku(r.sku_id) || `#${r.sku_id}`); (porPedido.get(k) || porPedido.set(k, []).get(k)).push(r); }
  return [...porPedido.values()].flatMap((rs) => rs.sort((a, b) => String(b.data).localeCompare(String(a.data))).slice(0, n));
}
const casaNaLista = (w, qt) => tokenCasa(w, qt) && !(qt.startsWith(w) && qt.length - w.length > 2 && singularizar(w) !== singularizar(qt));
const NEUTRAS = new Set(['de', 'do', 'da', 'dos', 'das', 'em', 'para']);
const cabecasDoNome = (nome) => [nome, semTipoRepetido(nome)].map((n) => tokenCanon(norm(n).split(' ')[0] || '')); // "Queijo Mozzarella" é queijo e é mozzarella
const nomesDoSku = (s) => `${paraTalao(s.nome_canonico)} ${paraTalao(s.nome_simplificado)}`;
export function skusDoNome(pedido, skus) {
  const nome = paraTalao(pedido); // "Creme de leite" procura as natas dos talões
  // "de", "em", "para" não escolhem produto ("Aveia em Flocos" é "Flocos de Aveia"); "com" e "sem" sim
  const q = norm(nome).split(' ').filter((t) => t.length >= 2 && !NEUTRAS.has(t));
  if (!q.length) return [];
  const qs = cabecasDoNome(nome);
  const fortes = [], fracos = [];
  for (const s of skus) {
    const nt = s._toks || norm(nomesDoSku(s)).split(' ').filter(Boolean);
    const casa = q.every((qt) => nt.some((w) => casaNaLista(w, qt)));
    if (!casa || !mesmoPedido(nome, paraTalao(s.nome_canonico))) continue;
    const heads = s._heads || cabecasDoNome(paraTalao(s.nome_canonico));
    (heads.some((h, i) => h.startsWith(qs[i])) ? fortes : fracos).push(s);
  }
  const g = grupoDeNome(nome);
  // a palavra está no meio do nome: só serve se for da mesma seção. "Ananás" ≠ "Iogurte Skyr Ananás", "Orégano" ≠ "Provolone com Orégãos"
  const r = fortes.length ? fortes : g === 'outros' ? fracos : fracos.filter((s) => s.grupo === g);
  // comida não herda de limpeza: "Vinagre" ≠ "Vinagre de Limpeza" (secção e preço)
  return g !== 'outros' && g !== 'higiene' ? r.filter((s) => s.grupo !== 'higiene') : r;
}

// A tabela sku_normalizado é lida inteira a cada resolução de lista e a cada
// /variantes. É pequena e muda raramente (só na ingestão) → cache de 30s evita
// reler dezenas de vezes durante o polling aberto. (Date.now é permitido no
// runtime normal; só os scripts de Workflow é que o proíbem.)
let _skuCache = null, _skuCacheAt = 0;
async function carregarSkus(pool) {
  const agora = Date.now();
  if (_skuCache && agora - _skuCacheAt < 30000) return _skuCache;
  const [skus] = await pool.query('SELECT id, nome_canonico, nome_simplificado, grupo FROM sku_normalizado');
  // PRÉ-TOKENIZAÇÃO (1x por carga, não por item): skusDoNome corria norm() em
  // TODOS os SKUs a CADA item (85 itens × 329 SKUs = ~28k norm/load). Guardamos
  // os tokens e a cabeça singularizada uma vez — o match passa a ser só comparação.
  for (const s of skus) {
    s._toks = norm(nomesDoSku(s)).split(' ').filter(Boolean);
    s._heads = cabecasDoNome(paraTalao(s.nome_canonico));
  }
  _skuCache = skus; _skuCacheAt = agora;
  return skus;
}

// Preço pago por embalagem. O grossista (precos_com_iva=0) imprime sem IVA → soma-se, como no €/base.
const IVA = 'IF(f.precos_com_iva = 0 AND i.taxa_iva IS NOT NULL, 1 + i.taxa_iva, 1)';
const PU = `i.preco_unitario * ${IVA} / GREATEST(i.quantidade,1)`;
const COLS_PECAS = `i.descricao_original AS descr, i.ppb_inferido AS inf, s.formato_valor AS fv, s.nome_canonico AS sku_nome,
  i.preco_liquido * ${IVA} / GREATEST(i.quantidade,1) AS pago_emb`;
// Quantas unidades DA LISTA traz uma embalagem: "LEITE 6*1L" = 6 leites; ovos contam-se em dúzias
// (caixa de 24 = 2, de 18 = 1,5).
function pecasNaLista(r) {
  if (r.unidade === 'un' && unidadeVenda(r.sku_nome) && Number(r.ppb) > 0 && Number(r.pago_emb) > 0) {
    return Math.round((Number(r.pago_emb) / Number(r.ppb) / 12) * 24) / 24 || 1;
  }
  return pecasDaLinha({ descricao: r.descr, pago: r.pago_emb, ppb: r.ppb, inferido: r.inf, unidade: r.unidade, formato: r.fv });
}
const porPeca = (r) => { if (r.pu != null) r.pu = Number(r.pu) / pecasNaLista(r); return r; };

// Hábitos de compra por SKU: nº de idas em que apareceu e unidades por ida.
// Base do "produto sugerido" e da "quantidade habitual" da lista inteligente.
async function habitosDosSkus(pool, skuIds) {
  if (!skuIds.length) return new Map();
  const ph = skuIds.map(() => '?').join(',');
  const [hist] = await pool.query(
    `SELECT i.sku_id, i.fatura_id, GREATEST(i.quantidade,1) AS q, i.preco_por_base AS ppb, s.unidade_base AS unidade, ${COLS_PECAS}
       FROM item i JOIN fatura f ON f.id = i.fatura_id JOIN sku_normalizado s ON s.id = i.sku_id
      WHERE i.sku_id IN (${ph}) AND i.is_non_product = 0`, skuIds);
  const habito = new Map(); // sku_id → {idas, soma}
  const idas = new Set();
  for (const r of hist) {
    const h = habito.get(r.sku_id) || { idas: 0, soma: 0 };
    const ida = `${r.sku_id}|${r.fatura_id}`;
    if (!idas.has(ida)) { idas.add(ida); h.idas++; }
    h.soma += (Number(r.q) || 1) * pecasNaLista(r); // "LEITE 6*1L" = 6 leites, não 1
    habito.set(r.sku_id, h);
  }
  return habito;
}

export const tamanhoDaCompra = (r) => precosComparaveis([r])[0].tamanho || r.tam_ean || null;
// Todas as compras destes SKUs, mais recentes primeiro, com a marca e o preço por peça de CADA uma.
export async function comprasDosSkus(pool, ids) {
  if (!ids.length) return [];
  const [rows] = await pool.query(
    `SELECT i.sku_id, i.fatura_id, f.data_compra AS data, i.ean, i.linha_peso AS lp, i.peso_em_falta AS pef, i.is_clearance AS saldo, GREATEST(i.quantidade,1) AS q,
            i.preco_por_base AS ppb, ${PU} AS pu, ${COLS_PECAS}, s.unidade_base AS unidade, COALESCE(l.cadeia,l.nome) AS loja
       FROM item i JOIN fatura f ON f.id=i.fatura_id JOIN loja l ON l.id=f.loja_id JOIN sku_normalizado s ON s.id=i.sku_id
      WHERE i.sku_id IN (?) AND i.is_non_product=0 ORDER BY f.data_compra DESC, i.id DESC`, [ids]);
  for (const r of rows) { r.pecas = pecasNaLista(r); r.pago_peca = Number(r.pago_emb) / r.pecas; porPeca(r); }
  return marcarCompras(pool, rows);
}

// Resolve preço + GRUPO de cada item da lista. Carrega os SKUs uma vez (tabela
// pequena), casa por tokens, e pede os preços recentes desses SKUs numa query só.
// `opts.soMercado`: lista feita para UM mercado — produto, preço e promoção só de lá; `it.la` diz o que a casa
// lá compra (null = nunca comprado lá). Sem isso, `mercado` só acrescenta `preco_mercado` (app v1).
const SEM_PRECO = { marca: null, melhor_preco: null, melhor_loja: null, preco_mercado: null, preco_pago: null, preco_ref: null, preco_ref_loja: null, unidade_base: null,
  tamanho: null, produto_sugerido: null, variantes_n: 0, qtd_habitual: null, unidade: null, qtd_medida: null, promo: null, cupons: [] };
export async function resolverItensLista(pool, itens, mercado, opts = {}) {
  // "Carne" e "Fruta" sem dizer qual: não há UM preço nem UM peso (seria o da moída ou o da maçã) → sem preço, até se escolher
  for (const it of itens) { const g = geralSemPreco(it.nome); if (g) Object.assign(it, SEM_PRECO, { grupo: secaoGeral(g) }); }
  itens = itens.filter((it) => !geralSemPreco(it.nome));
  if (!itens.length) return;
  const so = opts.soMercado && mercado ? mercado : null;
  await resolverComHistorico(pool, itens, so ? null : mercado, { ...opts, so });
  // por ÚLTIMO: só quem ficou mesmo sem preço (nem talão, nem EAN) recebe a aproximação do catálogo
  if (!opts.leve) await aplicarPrecoCatalogo(pool, itens, opts.pais, so ? catalogoDoMercado(so) : undefined);
  if (so && !opts.leve) await precoDeOutroMercado(pool, itens, opts.pais, so);
  if (!opts.leve && (opts.pais || 'PT') === 'PT') await aplicarPromocoes(pool, itens, so); // Aldi, Lidl, Pingo Doce, Continente (só Portugal)
  if (!opts.leve && (opts.pais || 'PT') === 'PT') await aplicarCupons(pool, itens, so); // cupons dos cartões de cliente
  for (const it of itens) it.grupo = grupoNaLista(it.nome, it.grupo); // no fim (pet, limpeza, especiarias): preço, catálogo e promoções decidem com o grupo de sempre
}
// Lista para um mercado: o que lá não tem preço leva o de outro mercado (dono, 2026-12-20), para o total não ficar
// curto. `it.preco_outro` = de onde vem (loja que a casa pagou, ou 'catalogo'); o cliente mostra-o com "~".
const semPreco = (it) => it.melhor_preco == null && it.preco_mercado == null && it.preco_ref == null;
async function precoDeOutroMercado(pool, itens, pais, loja) {
  for (const it of itens) {
    const casa = it._precoCasa; delete it._precoCasa;
    // fresco a peso sem preço nos talões de lá: antes do que se paga noutro mercado, o €/kg do site do próprio
    const site = it.unidade === 'kg' && casa?.unidade_base === 'kg' && semPreco(it) ? await precoKgDaLoja(pool, it, pais, catalogoDoMercado(loja), casa.melhor_preco) : null;
    if (site) { Object.assign(it, { melhor_preco: site.preco, melhor_loja: loja, unidade_base: 'kg', preco_outro: loja }); continue; }
    if (casa && semPreco(it)) Object.assign(it, casa, { preco_outro: casa.melhor_loja });
  }
  const faltam = itens.filter(semPreco);
  if (!faltam.length) return;
  await aplicarDadosEan(pool, faltam);
  await aplicarPrecoPorIrmao(pool, faltam);
  await aplicarPrecoCatalogo(pool, faltam, pais);
  for (const it of faltam) if (it.preco_ref != null) it.preco_outro = 'catalogo';
}
async function resolverComHistorico(pool, itens, mercado, opts) {
  // `leve` (despensa/inventário): salta a estimativa de preço pelo IRMÃO (nível 2
  // faz `nome LIKE '%...%'` por item órfão, não-indexável — ~1,7s) que só serve p/
  // DECIDIR a compra. O inventário mostra grupo/marca/tamanho/validade + preço-facto.
  const leve = !!opts.leve;
  let _last = Date.now(); // PROF_FASES: tempo por fase (one-off, sem custo se off)
  const mark = (n) => { if (process.env.PROF_FASES) { const now = Date.now(); console.error('  fase', n.padEnd(16), (now - _last) + 'ms'); _last = now; } };
  const skus = await carregarSkus(pool);
  mark('carregarSkus');
  const skuIdsPorItem = new Map();   // lista_id → Set(sku_id)
  const allSkuIds = new Set();
  const comprasMarca = new Map();    // lista_id → compras da marca pedida no nome
  for (const it of itens) {
    // MARCA detetada no nome (gazetteer determinístico) → o cliente mostra-a à
    // parte, noutra cor (formato do talão: nome sem marca + marca destacada).
    // GUARD marcaEhTipo: rejeita um TIPO/genérico apanhado como marca (ex.: "Fiambre da perna" →
    // "Fiambre" NÃO é marca, é o produto; sem isto o nome virava "da perna" e a marca "Fiambre").
    const md = (await marcaDeterministica(pool, it.nome).catch(() => null))?.marca || null;
    it.marca = (md && !marcaEhTipo(md)) ? md : null;
    let matched = skusDoNome(oQueProcura(it.nome), skus); // "Queijo" é o gouda
    if (!matched.length) matched = skusDoNome(it.nome, skus);
    // "Ketchup Heinz": o nome do SKU não traz a marca → casa sem ela, e só contam as compras DESSA marca
    if (!matched.length && it.marca) {
      const sem = skusDoNome(nomeSemMarca(it.nome, it.marca), skus);
      const suas = (await comprasDosSkus(pool, sem.map((s) => s.id))).filter((r) => !r.saldo && chaveMarca(r.marca) === chaveMarca(it.marca));
      if (suas.length) { comprasMarca.set(it.id, suas); matched = sem.filter((s) => suas.some((r) => r.sku_id === s.id)); }
    }
    skuIdsPorItem.set(it.id, new Set(matched.map((s) => s.id)));
    for (const s of matched) allSkuIds.add(s.id);
    // GRUPO (ponto 3): do SKU casado (1.º com grupo definido); senão do NOME
    // por grupoDeNome (substantivo-CABEÇA: "Massa … com Ovo" é massa, não ovo —
    // grupoDeTexto pegava o 'ovo' do meio e mandava p/ lacticínios).
    it.grupo = grupoPorTipo(it.nome) || matched.find((s) => s.grupo && s.grupo !== 'outros')?.grupo || grupoDeNome(it.nome);
    it.melhor_preco = null; it.melhor_loja = null; it.preco_mercado = null; it.unidade_base = null;
    it.preco_pago = null; // preço PAGO por embalagem (facto do talão) — p/ produtos com EAN a lista mostra isto, não €/base
    it.preco_ref = null; it.preco_ref_loja = null; // referência de catálogo (sem talão)
    it.tamanho = null; // peso/volume da embalagem (linha de baixo, antes do preço)
    it.produto_sugerido = null; it.variantes_n = 0; it.qtd_habitual = null;
    it.unidade_venda = unidadeVenda(it.nome);
    if (opts.so) { it.la = null; it.preco_outro = null; }
  }
  mark('loop+marca');
  for (const it of itens) { // marca pedida no nome: o tamanho é o da última compra dela, não um palpite do catálogo
    const r = comprasMarca.get(it.id)?.find((x) => tamanhoDaCompra(x));
    if (r) it.tamanho = tamanhoDaCompra(r);
  }
  // PREÇO-FACTO POR EAN (dono, 2026-06-14, caso Picles do Aldi): o nome da lista
  // pode não casar o do talão ("Picles" vs "PICKLES"), mas o EAN liga DIRETO à
  // compra — duas fontes que faltavam: item.ean (talão Makro/Aldi) e
  // produto_ean.item_id (item identificado por foto/scan). Junta os SKUs dessas
  // compras ao item; o mecanismo de preço (últimas 3 compras) faz o resto.
  const eansL = [...new Set(itens.filter((i) => i.ean).map((i) => String(i.ean)))];
  if (eansL.length) {
    const phE = eansL.map(() => '?').join(',');
    const [porEanRows] = await pool.query(
      `SELECT i.ean, i.sku_id FROM item i WHERE i.ean IN (${phE}) AND i.sku_id IS NOT NULL
       UNION
       SELECT pe.ean, i2.sku_id FROM produto_ean pe JOIN item i2 ON i2.id = pe.item_id
        WHERE pe.ean IN (${phE}) AND i2.sku_id IS NOT NULL`, [...eansL, ...eansL]);
    const skusPorEan = new Map();
    for (const r of porEanRows) {
      const k = String(r.ean);
      if (!skusPorEan.has(k)) skusPorEan.set(k, new Set());
      skusPorEan.get(k).add(r.sku_id);
    }
    for (const it of itens) {
      for (const sid of skusPorEan.get(String(it.ean)) || []) {
        skuIdsPorItem.get(it.id)?.add(sid);
        allSkuIds.add(sid);
      }
    }
  }
  mark('ean-sku');
  await aplicarDadosEan(pool, itens, opts.so ? catalogoDoMercado(opts.so) : null); // preço-ref + marca da ficha (corre haja ou não SKU casado)
  mark('dadosEan');
  await aplicarSeccaoCatalogo(pool, itens, opts.pais); // nome desconhecido → o corredor onde as lojas arrumam esse tipo
  await aplicarCatalogoLista(pool, itens); // voto do catálogo: cat_exib (folha p/ seção) + grupo-fallback
  mark('catalogo');
  await aplicarTamanhoPorNome(pool, itens); // peso em falta → match por nome no catálogo
  mark('tamanhoNome');
  if (!leve && !opts.so) await aplicarPrecoPorIrmao(pool, itens); // sem preço? estima pelo €/kg do IRMÃO (mesma marca/família)
  mark('precoIrmao');
  // ainda sem peso? → ferramenta "peso pela imagem" EM FUNDO (VLM lê a foto do
  // catálogo/OFF, 1x por EAN, ~$0,001). Não bloqueia; o poll seguinte traz o peso.
  // peso pela imagem: só no caminho da LISTA. Na despensa (leve) era um burst de
  // queries+VLM a CADA carga/poll, a competir com a resposta — e o inventário não
  // precisa de €/kg estimado. O peso enche-se quando o item entra na lista.
  if (!leve) for (const it of itens) {
    if (!it.tamanho && it.ean) pesoPelaImagem(it.ean); // fire-and-forget (dedup interno)
  }
  // NOME "à talão": a marca já está resolvida (it.marca) e mostra-se à parte — tira-a
  // do nome (caso Tomilho/Mercadona: marca repetida no nome E na linha de baixo).
  for (const it of itens) if (it.marca && it.nome) it.nome = nomeSemMarca(it.nome, it.marca);
  if (opts.skusPorItem) for (const [id, sids] of skuIdsPorItem) opts.skusPorItem.set(id, { sids, compras: comprasMarca.get(id) });
  if (!allSkuIds.size) return;
  const ids = [...allSkuIds];
  const ph = ids.map(() => '?').join(',');
  // últimas 3 compras (por SKU) — para cada item escolhemos o melhor entre os seus SKUs.
  // PREÇO = preco_por_base (€/L, €/kg, €/un): comparável entre tamanhos de embalagem.
  // preco_liquido/quantidade dava o preço POR UNIDADE DO PACK (9 mini-garrafas de
  // 200ml a 0,31 contaminavam o mínimo do "leite"). Quando não há ppb (peso não
  // extraído, ex.: Farinha) cai para preco_unitario/quantidade (preço POR EMBALAGEM:
// a coluna preco_unitario guarda o VALOR DA LINHA por desenho do reconcile — nome
// enganador; com qtd>1, 11 pães a €0,15 apareciam como €1,65. Achado 2026-06-13,
// talão Makro. Correção de fundo (semântica da coluna) anotada p/ sessão de ingestão.
  const [rows] = await pool.query(
    `SELECT sku_id, ppb, pu, descr, inf, fv, sku_nome, pago_emb, unidade, loja, data, pef, rn FROM (
       SELECT i.sku_id, i.preco_por_base AS ppb, ${PU} AS pu, ${COLS_PECAS}, s.unidade_base AS unidade, COALESCE(l.cadeia,l.nome) AS loja,
              i.peso_em_falta AS pef,
              f.data_compra AS data, ROW_NUMBER() OVER (PARTITION BY i.sku_id ORDER BY f.data_compra DESC, i.id DESC) AS rn,
              ROW_NUMBER() OVER (PARTITION BY i.sku_id ORDER BY
                (i.preco_por_base IS NULL OR f.data_compra < CURDATE() - INTERVAL 6 MONTH), f.data_compra DESC, i.id DESC) AS rb
         FROM item i JOIN fatura f ON f.id=i.fatura_id JOIN loja l ON l.id=f.loja_id JOIN sku_normalizado s ON s.id=i.sku_id
        WHERE i.sku_id IN (${ph}) AND i.is_non_product=0 AND i.is_clearance=0 AND (i.preco_por_base IS NOT NULL OR i.preco_unitario IS NOT NULL)
     ) t WHERE t.rn <= 3 OR t.rb = 1`, ids);
  // Nenhuma das 3 últimas com €/base (tamanho desconhecido) → vale a última dos 6 meses que o tem (rb = 1): senão sobrava
  // só o €/L de uma variante rara ("Azeite" = spray de 200 ml a 12,95 €/L).
  const comBase = new Set(rows.filter((r) => r.rn <= 3 && r.ppb != null).map((r) => r.sku_id));
  const comReserva = new Set(rows.filter((r) => r.rn > 3 && r.ppb != null && !comBase.has(r.sku_id)).map((r) => r.sku_id));
  mark('precoQuery');
  // preço no mercado selecionado (a compra mais recente nesse mercado), por SKU
  let noMercado = new Map();
  if (mercado) {
    const [mrows] = await pool.query(
      `SELECT sku_id, ppb, pu, descr, inf, fv, sku_nome, pago_emb, unidade FROM (
         SELECT i.sku_id, i.preco_por_base AS ppb, ${PU} AS pu, ${COLS_PECAS}, s.unidade_base AS unidade,
                ROW_NUMBER() OVER (PARTITION BY i.sku_id ORDER BY f.data_compra DESC, i.id DESC) AS rn
           FROM item i JOIN fatura f ON f.id=i.fatura_id JOIN loja l ON l.id=f.loja_id AND COALESCE(l.cadeia,l.nome)=? JOIN sku_normalizado s ON s.id=i.sku_id
          WHERE i.sku_id IN (${ph}) AND i.is_non_product=0 AND i.is_clearance=0 AND (i.preco_por_base IS NOT NULL OR i.preco_unitario IS NOT NULL)
       ) t WHERE t.rn=1`, [mercado, ...ids]);
    noMercado = new Map(mrows.map((r) => [r.sku_id, porPeca(r)]));
  }
  const recentePorSku = new Map(); // sku_id → [{ppb, pu, unidade, loja}]
  for (const r of rows.filter((x) => (comReserva.has(x.sku_id) ? x.rn > 3 : x.rn <= 3)).map(porPeca)) (recentePorSku.get(r.sku_id) || recentePorSku.set(r.sku_id, []).get(r.sku_id)).push(r);
  // HÁBITOS da casa (lista inteligente, fase 1): por SKU casado, em quantas idas
  // foi comprado e quantas unidades por ida. Alimenta o "produto sugerido" (o que
  // ESTA casa compra quando escreve "iogurte"), o nº de opções (abre o seletor de
  // variantes) e a quantidade habitual. Determinístico — o histórico é a inteligência.
  const habitoPorSku = await habitosDosSkus(pool, ids);
  mark('habitos');
  // PESO vs CONTAGEM derivado do HISTÓRICO (não de categoria — o grupo é grosso demais; a casa que
  // PESA as bananas tem banana a peso, a que conta tem banana à unidade — os recibos sabem). Sinal de
  // "vendido a PESO" numa linha de talão: `linha_peso` preenchido (balcão: "0,669 kg x 6,59 €/kg") OU
  // `peso_em_falta=1` (ub=kg sem peso na nota: fiambre, bovino). Peso HABITUAL = preco_liquido/€-por-kg.
  // SÓ unidade_base 'kg' (sólidos): líquidos (L) são quase sempre embalados (garrafa/pacote=contagem).
  // `n_ean_real` = compras com EAN de FABRICANTE (prefixo ≠ 2; o prefixo 2 é código de BALANÇA, impresso
  // pela loja em itens pesados — embute peso/preço, NÃO é um EAN de produto embalado). Um SKU dominado
  // por EAN real é EMBALADO (por unidade), nunca peso (regra do dono: tem EAN → preço do pacote).
  const [pesoRows] = await pool.query(
    `SELECT i.sku_id, s.unidade_base AS unidade,
            SUM(i.linha_peso IS NOT NULL OR i.peso_em_falta = 1) AS n_peso, COUNT(*) AS n,
            SUM(i.ean IS NOT NULL AND LEFT(i.ean, 1) <> '2') AS n_ean_real,
            AVG(CASE WHEN i.preco_por_base > 0 THEN i.preco_liquido / i.preco_por_base END) AS med_peso
       FROM item i JOIN sku_normalizado s ON s.id = i.sku_id
      WHERE i.sku_id IN (${ph}) AND i.is_non_product = 0 AND i.preco_liquido IS NOT NULL
      GROUP BY i.sku_id`, ids);
  const pesoPorSku = new Map(pesoRows.map((r) => [r.sku_id, r]));
  const skuById = new Map(skus.map((s) => [s.id, s]));
  // Por item: preferimos €/base (comparável) ao preço de embalagem. Só caímos para
  // a embalagem (pu) se NENHUM dos SKUs casados tiver ppb — evita misturar unidades.
  for (const it of itens) {
    const suas = comprasMarca.get(it.id);
    const recentes = (sid) => (suas ? suas.filter((r) => r.sku_id === sid).slice(0, 3) : recentePorSku.get(sid)) || [];
    let base = null, emb = null;  // {v, loja, unidade}
    const considera = (r, loja) => {
      // `pago` = preço por EMBALAGEM (preco_unitario/qtd) da mesma linha — o que se pagou por 1 item.
      // preço ≤ 0 não é preço (linha de oferta/erro de leitura) — caso real: "Massa · 0,00 €"
      if (r.ppb != null && num(r.ppb) > 0) { if (!base || num(r.ppb) < base.v) base = { v: num(r.ppb), loja, unidade: r.unidade, pago: r.pu != null && num(r.pu) > 0 ? num(r.pu) : null }; }
      else if (r.pu != null && num(r.pu) > 0) { if (!emb || num(r.pu) < emb.v) emb = { v: num(r.pu), loja, unidade: null, pago: num(r.pu) }; }
    };
    // SKUs casados, o mais comprado primeiro
    const compr = [...(skuIdsPorItem.get(it.id) || [])]
      .map((sid) => ({ sid, h: habitoPorSku.get(sid) }))
      .filter((x) => x.h)
      .sort((a, b) => b.h.idas - a.h.idas);
    // "Requeijão" é só um jeito curto de escrever o de ovelha: preço e modo (pacote/peso) são os do que a casa mais compra
    const doPreco = !it.ean && !suas && compr.length && pedeHabitual(it.nome) ? [compr[0].sid] : [...(skuIdsPorItem.get(it.id) || [])];
    // Variantes do mesmo pedido (classe do ovo, folhas do papel) partilham as 3 compras: com 3 por variante, uma
    // compra barata de há meses da variante rara passava por preço atual.
    for (const r of recentesPorPedido(doPreco.flatMap(recentes), (sid) => skuById.get(sid)?.nome_canonico)) considera(r, r.loja);
    const esc = base || emb;
    if (esc) { it.melhor_preco = esc.v; it.melhor_loja = esc.loja; it.unidade_base = esc.unidade; it.preco_pago = esc.pago ?? null; }
    // produto sugerido = a variante MAIS comprada entre os SKUs casados (idas);
    // qtd habitual = unidades/ida dessa variante. Só variantes com compras contam.
    it.variantes_n = suas ? 0 : compr.length; // com a marca pedida já não há o que escolher
    if (compr.length) {
      it.produto_sugerido = skuById.get(compr[0].sid)?.nome_canonico || null;
      it.qtd_habitual = Math.max(1, Math.round(compr[0].h.soma / compr[0].h.idas));
    }
    // EMBALADO vs PESO (regra do dono: tem EAN de fabricante → embalado, por unidade, preço do pacote).
    // EAN de FABRICANTE = prefixo ≠ 2 (o 2 é código de balança = peso). Classifica pelo SKU MAIS comprado:
    // percorre os candidatos por idas DESC e o PRIMEIRO com sinal claro decide (embalado se dominado por
    // EAN real — ex.: Queijo Minas 56…; peso se kg + maioria fracionária sem EAN — ex.: banana, frango).
    // (Antes um .some() sobre TODOS os candidatos marcava embalado por uma variante secundária rara — uma
    // banana-embalada tornava a banana, que é pesada, "embalada". Agora ganha o representativo.)
    const eanFab = (e) => { const d = String(e || '').replace(/\D/g, ''); return d.length >= 8 && d[0] !== '2'; };
    let embalado = eanFab(it.ean) || sempreEmbalado(it.nome), pesoSku = null, pesoSid = null, embSid = null;
    if (!embalado) {
      for (const x of compr.filter((y) => doPreco.includes(y.sid))) { // compr já ordenado por idas DESC → o mais comprado manda
        const pr = pesoPorSku.get(x.sid); if (!pr) continue;
        if (pr.n > 0 && pr.n_ean_real / pr.n >= 0.5) { embalado = true; embSid = x.sid; break; }   // embalado (EAN real domina)
        if (pr.unidade === 'kg' && pr.n_peso >= 2 && pr.n_peso / pr.n >= 0.6) { pesoSku = pr; pesoSid = x.sid; break; } // peso (balcão/sem EAN)
      }
    }
    // COERÊNCIA peso ↔ preço (app Lista 2026-10-16): o modo é decidido pelo SKU MAIS COMPRADO, mas o
    // preço acima é o MAIS BARATO de TODOS os SKUs casados — podia ser de outro, vendido à unidade
    // ("Atum · 1,29 €/un · 500 g", "Peito de Frango · 3,58 € · 1 kg"). Em modo PESO o preço tem de ser
    // €/kg: primeiro o do próprio SKU que decidiu o peso, senão o €/kg mais baixo entre os casados.
    // Sem nenhum €/kg → não há como pesar com preço honesto → volta a contagem.
    if (pesoSku && !embalado) {
      // `pef` (peso_em_falta): o talão não trazia o peso → o "€/kg" dessa linha é o preço do pacote
      // dividido por 1 kg assumido (caso real: "Requeijão 1,03 €/kg", "Queijo 0,92 €/kg"). Não serve.
      const kg = (rs) => (rs || []).filter((r) => r.unidade === 'kg' && r.ppb != null && num(r.ppb) > 0 && !Number(r.pef));
      let cand = kg(recentes(pesoSid));
      if (!cand.length) for (const sid of skuIdsPorItem.get(it.id) || []) cand = cand.concat(kg(recentes(sid)));
      if (cand.length) {
        const m = cand.reduce((a, b) => (num(b.ppb) < num(a.ppb) ? b : a));
        it.melhor_preco = num(m.ppb); it.melhor_loja = m.loja; it.unidade_base = 'kg'; it.preco_pago = null;
      } else { pesoSku = null; pesoSid = null; }
    }
    // O mesmo para o embalado: "Pão" decidido pelo pão de forma (€/kg) não leva o preço do pãozinho (0,15 €/un).
    if (embSid && recentes(embSid).length && it.unidade_base && it.unidade_base !== pesoPorSku.get(embSid)?.unidade) {
      base = emb = null;
      for (const r of recentes(embSid)) considera(r, r.loja);
      const e = base || emb;
      if (e) { it.melhor_preco = e.v; it.melhor_loja = e.loja; it.unidade_base = e.unidade; it.preco_pago = e.pago ?? null; }
    }
    if (embalado) {
      it.embalado = true; it.unidade = null; it.qtd_medida = null; // por unidade; descarta modo-peso herdado da BD
    } else if (pesoSku) {
      // sem override do user (qtd_medida da BD = null) → exibe o PESO HABITUAL arredondado à grelha de 500 g.
      it.med_habitual = pesoSku.med_peso != null ? Math.round(num(pesoSku.med_peso) * 1000) / 1000 : null;
      if (it.qtd_medida == null) {
        it.unidade = pesoSku.unidade; // sem recibos com peso (bovino, queijo de balcão) → arranca 0,5 kg
        const hab = it.med_habitual != null ? it.med_habitual : 0.5;
        it.qtd_medida = Math.max(0.5, Math.round(hab / 0.5) * 0.5); // já arredondado à grelha de 500 g
        it.medida_derivada = true;
      }
    }
    for (const sid of skuIdsPorItem.get(it.id) || []) {
      const m = !mercado ? null : suas ? suas.find((r) => r.sku_id === sid && r.loja === mercado) : noMercado.get(sid);
      if (!m) continue;
      const mv = m.ppb != null ? num(m.ppb) : (m.pu != null ? num(m.pu) : null);
      const mu = m.ppb != null ? m.unidade : null;
      if (!(mv > 0)) continue;                     // preço ≤ 0 não é preço
      if (it.unidade === 'kg' && mu !== 'kg') continue; // em modo peso só serve €/kg (coerência)
      if (mv != null && (it.preco_mercado == null || mv < it.preco_mercado)) { it.preco_mercado = mv; it.unidade_base = mu; if (m.pu != null) it.preco_pago = num(m.pu); }
    }
  }
  if (opts.so) await soDoMercado(pool, itens, opts.so, skuIdsPorItem, comprasMarca, ids);
}

// Lista para um mercado: troca o preço da casa (qualquer loja) pelo do produto que ela lá compra. O modo
// peso/unidade e a quantidade habitual continuam a vir de todas as compras: são hábito da casa, não da loja.
async function soDoMercado(pool, itens, loja, skuIdsPorItem, comprasMarca, ids) {
  const d = new Date(); d.setUTCMonth(d.getUTCMonth() - MESES_MERCADO);
  const desde = d.toISOString().slice(0, 10);
  const todas = (await comprasDosSkus(pool, ids)).filter((r) => r.loja === loja);
  for (const it of itens) {
    const sids = skuIdsPorItem.get(it.id);
    const minhas = (comprasMarca.get(it.id) || todas).filter((r) => r.loja === loja && sids?.has(r.sku_id) && (it.ean || mesmoProduto(it.nome, r.sku_nome)));
    const c = compraNoMercado(minhas, { peso: it.unidade === 'kg', desde });
    if (it.melhor_preco != null) it._precoCasa = { melhor_preco: it.melhor_preco, melhor_loja: it.melhor_loja, unidade_base: it.unidade_base, preco_pago: it.preco_pago };
    it.melhor_preco = it.melhor_loja = it.preco_mercado = it.unidade_base = it.preco_pago = null;
    if (!c) continue;
    const { marca } = c.compra;
    it.la = { vezes: c.vezes, data: c.compra.data, nome: nomeSemMarca(c.compra.sku_nome, marca), marca: marca || null, tamanho: tamanhoDaCompra(c.compra) };
    const p = c.preco;
    // produto a peso cujo talão não trazia o peso: não há €/kg, mas sabe-se quanto se pagou
    if (!p) { if (Number(c.compra.pu) > 0) it.la.pago = num(c.compra.pu); continue; }
    const base = Number(p.ppb) > 0 && !Number(p.pef);
    it.melhor_preco = it.preco_mercado = num(base ? p.ppb : p.pu);
    it.melhor_loja = loja; it.unidade_base = base ? p.unidade : null;
    if (it.unidade !== 'kg' && Number(p.pu) > 0) it.preco_pago = num(p.pu);
  }
}

// Dados por EAN (itens scaneados): (1) PREÇO DE REFERÊNCIA do catálogo — MENOR
// preço de embalagem entre lojas, aproximação (catálogo nunca é critério, só
// referência); (2) MARCA AUTORITATIVA da ficha (produto_ean) — vence a deteção
// pelo nome, que falha quando a marca não está escrita no nome (caso Rummo: nome
// "Penne Rigate" sem marca, mas a ficha tem marca=Rummo). Corre haja ou não SKU.
async function aplicarDadosEan(pool, itens, fontesPreco = null) { // fontesPreco: preço só destes catálogos
  const eans = [...new Set(itens.filter((it) => it.ean).map((it) => it.ean))];
  if (!eans.length) return;
  const ph = eans.map(() => '?').join(',');
  const [refs] = fontesPreco && !fontesPreco.length ? [[]] : await pool.query(
    `SELECT ean, MIN(preco) AS preco, SUBSTRING_INDEX(GROUP_CONCAT(fonte ORDER BY preco ASC), ',', 1) AS fonte
       FROM catalogo_produto WHERE ean IN (${ph}) AND preco IS NOT NULL AND preco > 0 ${fontesPreco ? 'AND fonte IN (?)' : ''} GROUP BY ean`, fontesPreco ? [...eans, fontesPreco] : eans);
  const precoPorEan = new Map(refs.map((r) => [String(r.ean), r]));
  // GRUPO pela CATEGORIA DE LOJA (revisão 3.1, 2026-06-13): quando o nome não
  // classifica ('outros'), o categoria_path do catálogo resolve — as hierarquias
  // das lojas cobrem 78–95% dos paths PT via grupoDeTexto (vocabulário inclui ES).
  const [paths] = await pool.query(
    `SELECT ean, MAX(COALESCE(NULLIF(categoria_path,''), categoria)) AS path, MAX(NULLIF(marca,'')) AS marca
       FROM catalogo_produto WHERE ean IN (${ph}) GROUP BY ean`, eans);
  const pathPorEan = new Map(paths.map((r) => [String(r.ean), r.path]));
  const marcaCatPorEan = new Map(paths.map((r) => [String(r.ean), r.marca]));
  const [pe] = await pool.query(
    `SELECT ean, MAX(NULLIF(nome,'')) AS nome, MAX(NULLIF(marca,'')) AS marca, MAX(NULLIF(quantidade,'')) AS quantidade FROM produto_ean WHERE ean IN (${ph}) GROUP BY ean`, eans);
  const pePorEan = new Map(pe.map((r) => [String(r.ean), r]));
  // formato do catálogo SÓ se for tamanho real (exclui "Nun" = parse de peso falhado)
  const [cf] = await pool.query(
    `SELECT ean, MAX(formato) AS formato FROM catalogo_produto WHERE ean IN (${ph}) AND formato IS NOT NULL AND formato NOT REGEXP '^[0-9]+ ?un$' GROUP BY ean`, eans);
  const fmtPorEan = new Map(cf.map((r) => [String(r.ean), r.formato]));
  for (const it of itens) {
    if (!it.ean) continue;
    const r = precoPorEan.get(String(it.ean));
    if (r) { it.preco_ref = num(r.preco); it.preco_ref_loja = r.fonte || null; }
    const fe = pePorEan.get(String(it.ean));
    // NOME: a ficha do EAN PREVALECE sobre o nome do talão (dono 2026-06-25: o EAN é a fonte canónica;
    // o nome do recibo é a PIOR fonte — abreviado/errado. Identificado por scan → usar o nome da ficha).
    if (fe?.nome) { it.nome_ean = true; it.nome = fe.nome; }
    // MARCA: catálogo > ficha > deteção no nome (caso Felicia 2026-06-13: o OFF
    // marca produtos de terceiros vendidos na Mercadona como "Hacendado"; o
    // catálogo da loja é curado e tem a forma limpa — mesma regra do nome PT-first).
    const mc = marcaCatPorEan.get(String(it.ean));
    if (mc) it.marca = mc;
    else if (fe?.marca) it.marca = fe.marca;
    it.tamanho = limparTamanho(fe?.quantidade) || limparTamanho(fmtPorEan.get(String(it.ean)));
    if ((!it.grupo || it.grupo === 'outros') && pathPorEan.get(String(it.ean))) {
      const gPath = grupoDeTexto(pathPorEan.get(String(it.ean)));
      if (gPath !== 'outros') it.grupo = gPath; // categoria de loja resolve o que o nome não resolveu
    }
  }
}

// CLASSIFICAÇÃO POR CATÁLOGO na lista (2026-06-13). Para CADA item, o voto do
// catálogo (linhas diretas por EAN; senão vizinhos por nome) dá:
//  - cat_exib: a FOLHA do caminho ("Chá Preto", "Polpa Tomate") — REGRA DO DONO:
//    a seção do usuário é a ÚLTIMA subcategoria, senão metade do catálogo cai
//    em "Mercearia". Só com voto fiável e não-estrangeiro; sem voto, o cliente
//    cai nos tipos à mão (massa/pão/…) e por fim no grupo.
//  - grupo: fallback quando o nome deixou o item em 'outros'.
// Cache por nome|ean: o catálogo muda devagar e o poll é de 3s.
const _gvCache = new Map();
async function aplicarCatalogoLista(pool, itens) {
  for (const it of itens) {
    if (!it.nome) continue;
    const k = `${norm(it.nome)}|${it.ean || ''}`;
    if (!_gvCache.has(k)) {
      if (_gvCache.size > 500) _gvCache.clear();
      let v = null;
      try {
        const r = await classificarPorCatalogo(pool, { nome: it.nome, ean: it.ean || null });
        // item COM EAN só aceita o voto da via-EAN: se o código não está no
        // catálogo, vizinhar pelo NOME trai a especificidade do EAN (caso real:
        // massa "Pérolas" Hacendado → vizinhos 'pérola' de Roupa).
        if (r?.fiavel && !(it.ean && r.via === 'vizinhanca')) {
          let folha = r.es ? null : r.folha;
          // folha RASA = label de corredor ("Mercearia" do Continente raso): não
          // acrescenta nada — é o caso que a regra quer evitar → fallback.
          if (folha && /^(mercearia|frescos|bebidas|congelados|higiene|limpeza|alimentacao|laticinios|lacticinios|talho|peixaria|padaria|charcutaria|drogaria|outros)$/.test(norm(folha))) folha = null;
          // voto via EAN cujo grupo sai 'outros' quando o NOME já classifica =
          // provável COLISÃO de EAN no catálogo (caso real: massa "Pérolas" com
          // path de Roupa) → não exibir a folha.
          if (folha && r.grupo === 'outros' && it.grupo && it.grupo !== 'outros') folha = null;
          v = { folha, grupo: r.grupo !== 'outros' ? r.grupo : null };
        }
      } catch { /* catálogo indisponível → segue sem voto */ }
      _gvCache.set(k, v);
    }
    const v = _gvCache.get(k);
    if (!v) continue;
    if (v.folha) it.cat_exib = v.folha;
    if ((!it.grupo || it.grupo === 'outros') && !it.grupo_catalogo && v.grupo) it.grupo = v.grupo;
  }
}

// Número PT (sem casas inúteis, vírgula decimal): 250→"250", 1.5→"1,5".
function fmtNum(n) {
  const r = Math.round(n * 1000) / 1000;
  return (Number.isInteger(r) ? String(r) : String(r)).replace('.', ',');
}
// Formata um valor+unidade na ESCALA certa (regra do dono): peso <1000g em g,
// ≥1000g em kg; volume <1000ml em ml, ≥1000ml em L.
function fmtTamanho(v, unidade) {
  const u = unidade.toLowerCase();
  if (u === 'kg' || u === 'g' || u === 'gr' || u === 'mg') {
    const g = u === 'kg' ? v * 1000 : u === 'mg' ? v / 1000 : v;
    return g >= 1000 ? `${fmtNum(g / 1000)} kg` : `${fmtNum(g)} g`;
  }
  const ml = u === 'l' ? v * 1000 : u === 'cl' ? v * 10 : v;
  return ml >= 1000 ? `${fmtNum(ml / 1000)} L` : `${fmtNum(ml)} ml`;
}
// Tokens-CONTEÚDO de um nome (sem marca, genéricos e tamanhos) — base do match
// entre lojas por nome (mesmo produto, EAN/fonte diferente).
const STOP_TAM = new Set(['massa', 'massas', 'pasta', 'de', 'do', 'da', 'dos', 'das', 'com', 'e', 'em', 'para']);
function tokensConteudo(nome, marca) {
  const m = new Set(norm(marca || '').split(' ').filter(Boolean));
  return new Set(norm(nome).replace(/[^a-z0-9 ]/g, ' ').split(' ')
    .filter((t) => t && !STOP_TAM.has(t) && !m.has(t) && !/\d/.test(t)));
}
// Preenche o TAMANHO por NOME quando o EAN não o deu: o MESMO produto existe no
// catálogo sob outro EAN/fonte, com o peso (ex.: Cannelloni Delverde 250g). Match
// estrito por marca + conjunto-de-tokens-conteúdo; escolhe a linha com peso real
// (ignora "1un"). Determinístico, sem falsos positivos (penne ≠ penne s/glúten).
async function aplicarTamanhoPorNome(pool, itens) {
  const alvos = itens.filter((it) => !it.tamanho && it.marca);
  if (!alvos.length) return;
  const marcas = [...new Set(alvos.map((it) => it.marca))];
  const ph = marcas.map(() => '?').join(',');
  const [rows] = await pool.query(
    `SELECT marca, nome, formato FROM catalogo_produto WHERE marca IN (${ph}) AND formato IS NOT NULL`, marcas);
  const porMarca = new Map();
  for (const r of rows) (porMarca.get(r.marca) || porMarca.set(r.marca, []).get(r.marca)).push(r);
  for (const it of alvos) {
    const refC = tokensConteudo(it.nome, it.marca);
    if (!refC.size) continue;
    for (const r of porMarca.get(it.marca) || []) {
      const c = tokensConteudo(r.nome, it.marca);
      if (c.size === refC.size && [...c].every((x) => refC.has(x))) {
        const t = limparTamanho(r.formato);
        if (t) { it.tamanho = t; break; }
      }
    }
  }
}

// PREÇO ESTIMADO pelo IRMÃO (compromisso do dono, 2026-06-13 — caso Passata
// Mutti 700g, órfã de catálogo, mas o Auchan tem a de 400g): sem preço por EAN,
// procura no catálogo um irmão da MESMA MARCA e MESMA FAMÍLIA (tipoConsumidor
// saliente) cujos tokens DISTINTIVOS do nosso nome (fora os genéricos da família,
// ex.: "manjericão") ele contenha; estima = MENOR €/base compatível × nosso peso.
// SEMPRE rotulado "estimado" (preco_ref_tipo) — é aproximação assumida, nunca facto.
// Nível 2 (dono, 2026-06-14, caso Cotovelos/Cannelloni sem preço): sem irmão da
// marca, vale o PRIMO do mesmo tipo — "outro cannelloni com o mesmo peso";
// quando o distintivo É o termo da família que casou ('cannelloni','cotovelos'),
// ele próprio identifica o primo. "Não precisamos ser exatos" — menor €/base
// do primo × o nosso peso, sempre rotulado "estimado".
async function aplicarPrecoPorIrmao(pool, itens) {
  const alvos = itens.filter((it) => it.preco_ref == null && it.melhor_preco == null && it.tamanho);
  if (!alvos.length) return;
  for (const it of alvos) {
    const tipo = tipoConsumidor(it.grupo, it.nome, it.marca);
    if (!['massa', 'pao', 'cereais', 'conservas', 'tomate'].includes(tipo)) continue; // famílias com semântica clara
    // peso do item em kg/L (do tamanho já normalizado: "700 g" / "1,5 kg" / "330 ml")
    const m = String(it.tamanho).replace(',', '.').match(/^([\d.]+)\s*(kg|g|l|ml)$/i);
    if (!m) continue;
    const v = parseFloat(m[1]); const u = m[2].toLowerCase();
    const pesoBase = u === 'kg' || u === 'l' ? v : v / 1000;
    // distintivos: tokens do nosso nome fora da marca e fora dos termos da família
    const reFam = (TIPOS_NOME_MAP[tipo] || null);
    const marcaToks = new Set(norm(it.marca || '').split(' ').filter(Boolean));
    const dist = norm(it.nome).split(' ').filter((t) => t.length >= 4 && !marcaToks.has(t) && !(reFam && reFam.test(' ' + t)) && !['tomate', 'fresco', 'fresca'].includes(t));
    // o termo da família que casou no NOSSO nome ('cannelloni', 'cotovelos') —
    // pseudo-distintivo do primo quando não sobram distintivos próprios
    const matchFam = reFam ? (norm(it.nome).match(reFam)?.[2] || null) : null;
    const escolher = (cands, exigir) => {
      let melhor = null;
      for (const c of cands) {
        if (tipoConsumidor(null, c.nome, c.marca || it.marca) !== tipo) continue; // mesma família
        const ct = norm(`${c.nome_pt || ''} ${c.nome}`);
        if (!exigir.every((t) => ct.includes(t))) continue;                       // distintivos presentes
        const ppb = Number(c.preco_por_base);
        if (!melhor || ppb < melhor.ppb) melhor = { ppb, fonte: c.fonte };
      }
      return melhor;
    };
    let melhor = null;
    if (it.marca) { // nível 1: IRMÃO (mesma marca)
      const [cands] = await pool.query(
        `SELECT nome, nome_pt, marca, fonte, preco_por_base FROM catalogo_produto
          WHERE marca = ? AND preco_por_base IS NOT NULL AND preco_por_base > 0 AND unidade_base IN ('kg','l')`, [it.marca]);
      melhor = escolher(cands, dist);
    }
    if (!melhor && matchFam) { // níveis 2-3: PRIMO (qualquer marca)
      // nível 2 exige TODOS os distintivos; nível 3 relaxa os não-essenciais
      // (um "gibetti" — marca não reconhecida — não pode vetar o primo) mas
      // MANTÉM os de dieta (integral/sem glúten/bio mudam o preço de verdade).
      const DIETA_RE = /integral|gl[uú]ten|biologic|lactose|vegan/;
      const distDieta = dist.filter((t) => DIETA_RE.test(t));
      const tentativas = [
        dist.length ? [matchFam, ...dist] : null,        // nível 2: tudo
        [matchFam, ...distDieta],                         // nível 3: família + dieta
      ].filter(Boolean);
      const [cands] = await pool.query(
        `SELECT nome, nome_pt, marca, fonte, preco_por_base FROM catalogo_produto
          WHERE (nome LIKE ? OR nome_pt LIKE ?) AND preco_por_base IS NOT NULL AND preco_por_base > 0 AND unidade_base IN ('kg','l') LIMIT 2000`,
        [`%${matchFam}%`, `%${matchFam}%`]);
      for (const exigir of tentativas) {
        melhor = escolher(cands, exigir);
        if (melhor) break;
      }
    }
    if (melhor) {
      it.preco_ref = Math.round(melhor.ppb * pesoBase * 100) / 100;
      it.preco_ref_loja = melhor.fonte;
      it.preco_ref_tipo = 'estimado'; // o cliente rotula diferente do "online"
    }
  }
}
const TIPOS_NOME_MAP = Object.fromEntries(TIPOS_NOME.map(([id, re]) => [id, re]));

// Tamanho legível e NORMALIZADO para a linha do item: extrai o peso/volume do
// texto da ficha e mostra na escala certa ("0.25kg" → "250 g", "500 g" → "500 g",
// "1500 g" → "1,5 kg"). Multipack mantém a estrutura ("4 x 125 g"). null para
// contagens puras ("1un") e quando não há padrão de tamanho.
function limparTamanho(q) {
  if (!q) return null;
  const s = String(q).trim().replace(/\s+/g, ' ').replace(',', '.');
  if (/^\d+\s*un[d]?\.?$/i.test(s)) return null;
  const multi = s.match(/(\d+)\s*x\s*([\d.]+)\s*(kg|g|gr|mg|ml|cl|l)\b/i);
  if (multi) return `${multi[1]} x ${fmtTamanho(parseFloat(multi[2]), multi[3])}`;
  const m = s.match(/([\d.]+)\s*(kg|g|gr|mg|ml|cl|l)\b/i);
  if (!m) return null;
  return fmtTamanho(parseFloat(m[1]), m[2]);
}

// Variantes HABITUAIS de um item da lista ("iogurte" → os iogurtes que ESTA casa
// compra, por frequência, com preço e loja) — o utilizador escolhe e o item
// concretiza-se (PATCH nome). Determinístico: histórico + matching por tokens.
listaRouter.get('/variantes', async (req, res) => {
  try {
    const nome = String(req.query.nome || '').trim();
    if (!nome) return res.status(400).json({ erro: 'nome em falta' });
    const pool = getPool();
    const skus = await carregarSkus(pool);
    const geral = pedidoGeral(nome); // "Qual carne?": todas as que a casa já comprou
    const matched = geral ? skus.filter((s) => grupoGeral(s.nome_canonico) === geral) : skusDoNome(nome, skus);
    if (!matched.length) return res.json({ variantes: [] });
    const ids = matched.map((s) => s.id);
    const ph = ids.map(() => '?').join(',');
    const todas = await comprasDosSkus(pool, ids);
    const porSku = new Map();
    for (const r of todas) (porSku.get(r.sku_id) || porSku.set(r.sku_id, []).get(r.sku_id)).push(r);
    // Uma FORMA = produto + marca (marcaCompra.js): o ketchup da Mercadona não é o Heinz. Fruta, legumes e
    // o que se pesa ao balcão ficam numa forma só (ali a marca não escolhe nada).
    const formas = [];
    for (const s of matched) {
      const ls = porSku.get(s.id) || []; if (!ls.length) continue;
      // SOLTO = pesado ao balcão ("0,432 kg x 2,5 EUR/kg") em boa parte das compras; o "1 kg" impresso num
      // iogurte é tamanho, não pesagem.
      const solto = ls[0].unidade === 'kg' && ls.filter((l) => /x/i.test(l.lp || '')).length / ls.length >= 0.3;
      for (const g of agruparFormas(ls, solto || s.grupo === 'frutas' || marcaIndiferente(s.nome_canonico))) {
        const idas = new Set(g.linhas.map((l) => l.fatura_id)).size;
        const unidades = g.linhas.reduce((t, l) => t + (Number(l.q) || 1) * l.pecas, 0);
        formas.push({ s, g, solto, idas, unidades, ult: g.linhas.find((l) => !l.saldo) || g.linhas[0], kg: g.linhas.find((l) => l.unidade === 'kg' && Number(l.ppb) > 0 && !l.saldo) });
      }
    }
    formas.sort((x, y) => y.idas - x.idas).splice(geral ? 40 : 12);
    // foto do catálogo pelo EAN desta forma — escolher com os olhos
    const eansV = [...new Set(formas.flatMap((f) => f.g.linhas.map((l) => l.ean && String(l.ean))).filter(Boolean))];
    const img = new Map();
    if (eansV.length) {
      const [imgs] = await pool.query("SELECT ean, MAX(imagem_url) AS img FROM catalogo_produto WHERE ean IN (?) AND imagem_url IS NOT NULL AND imagem_url <> '' GROUP BY ean", [eansV]);
      for (const r of imgs) img.set(String(r.ean), r.img);
    }
    // o preço sai na MESMA medida para todas (precoVariantes.js)
    const precos = precosComparaveis(formas.map((f) => ({ ...f.ult, ppb_kg: f.kg?.ppb, solto: f.solto, duzia: f.ult.unidade === 'un' && !!unidadeVenda(f.s.nome_canonico) })));
    const variantes = [];
    for (const [i, f] of formas.entries()) {
      const p = precos[i]; const { marca } = f.g; const nome_s = f.s.nome_canonico;
      // tamanho: o desta compra; senão o das outras compras desta forma, se foi sempre o mesmo
      let tamanho = p.unidade ? null : (p.tamanho || f.ult.tam_ean);
      if (!tamanho && !p.unidade) {
        const ts = new Set(f.g.linhas.map(tamanhoDaCompra).filter(Boolean));
        if (ts.size === 1) [tamanho] = ts;
      }
      // ao escolher, a marca vai no nome (a lista mostra-a à parte) — só se a lista a souber reconhecer de volta
      const comMarca = marca && `${nome_s} ${marca}`;
      const volta = comMarca && (await marcaDeterministica(pool, comMarca).catch(() => null))?.marca;
      variantes.push({
        id: `${f.s.id}|${chaveMarca(marca) || f.ult.loja}`, sku_id: f.s.id, nome: nome_s, marca, tamanho, idas: f.idas,
        nome_lista: volta && chaveMarca(volta) === chaveMarca(marca) && nomeSemMarca(comMarca, marca) === nome_s ? comMarca : nome_s,
        qtd_habitual: Math.max(1, Math.round(f.unidades / f.idas)),
        preco: p.preco, unidade: p.unidade,
        loja: (p.unidade === 'kg' && f.kg?.loja) || f.ult.loja || null, // a loja DESTE preço
        imagem: f.g.linhas.map((l) => l.ean && img.get(String(l.ean))).find(Boolean) || null,
      });
    }
    res.json({ variantes });
  } catch (e) {
    console.error('[lista/variantes] erro:', e.message);
    res.status(500).json({ erro: 'Falha a listar variantes' });
  }
});

// REFEIÇÕES POSSÍVEIS — a única chamada LLM da lista ("com isto fazes Carbonara,
// falta o queijo ralado"). Cache em memória por HASH da lista (chaves ordenadas):
// a mesma lista nunca paga duas vezes; mudou um item → recalcula. Gate: ≥4 itens
// alimentares. O LLM devolve no máx. 3 refeições quase-completas (falta ≤2).
const _refeicoesCache = new Map(); // hash → [{nome, usa, falta}]
listaRouter.get('/refeicoes', async (req, res) => {
  try {
    const pool = getPool();
    const [ativos] = await pool.query("SELECT nome FROM lista_item WHERE lista = ? AND estado IN ('ativo','carrinho')", [listaDe(req)]);
    const nomes = ativos.map((a) => a.nome).filter((n) => grupoDeNome(n) !== 'higiene');
    if (nomes.length < 3) return res.json({ refeicoes: [] });
    const hash = nomes.map(chaveItemLista).sort().join('|');
    if (_refeicoesCache.has(hash)) return res.json({ refeicoes: _refeicoesCache.get(hash), cacheada: true });
    const r = await chatCompletion({
      messages: [{ role: 'user', content:
        `Lista de compras de um supermercado em Portugal: ${nomes.join('; ')}.
Que refeições COMPLETAS ou QUASE completas dá para cozinhar com estes itens (+ básicos de despensa: sal, azeite, alho, cebola)?
Devolve SÓ JSON: {"refeicoes":[{"nome":"...","usa":["..."],"falta":["..."]}]}.
Regras: máximo 3 refeições; só onde a lista cobre ≥3 ingredientes PRINCIPAIS; "falta" com no máximo 2 itens (vazio se não falta nada); nomes de refeição curtos e apetitosos em português do Brasil; "usa" só com itens DA LISTA. Se nada fizer sentido, {"refeicoes":[]}.` }],
      model: config.openrouter.modelConsulta,
      responseFormat: { type: 'json_object' },
      timeoutMs: 15000,
      contexto: 'lista-refeicoes',
    });
    let refeicoes = [];
    try { refeicoes = (JSON.parse(r || '{}').refeicoes || []).slice(0, 3)
      .map((x) => ({ nome: String(x.nome || '').slice(0, 60), usa: (x.usa || []).slice(0, 8).map(String), falta: (x.falta || []).slice(0, 2).map(String) }))
      .filter((x) => x.nome); } catch { refeicoes = []; }
    if (_refeicoesCache.size > 50) _refeicoesCache.clear(); // cap simples
    _refeicoesCache.set(hash, refeicoes);
    res.json({ refeicoes });
  } catch (e) {
    console.error('[lista/refeicoes] erro:', e.message);
    res.status(500).json({ erro: 'Falha a sugerir refeições' });
  }
});

// SUGESTÕES POR CADÊNCIA — "provavelmente está a acabar" (determinístico, zero
// LLM): para cada SKU com ≥3 compras em datas distintas, intervalo MEDIANO entre
// compras vs dias desde a última. urgência ≥0.85 → sugerir, com a qtd habitual.
// Alimenta o estado vazio ("✨ Começar por mim") e o cartão no topo da lista.
async function sugestoesCadencia(pool, lista) {
  const [rows] = await pool.query(`
    SELECT s.id, COALESCE(s.nome_simplificado, s.nome_canonico) AS nome,
           GROUP_CONCAT(DISTINCT DATE(f.data_compra) ORDER BY DATE(f.data_compra)) AS datas
      FROM item i
      JOIN fatura f ON f.id = i.fatura_id
      JOIN sku_normalizado s ON s.id = i.sku_id
     WHERE i.is_non_product = 0 AND f.data_compra >= CURDATE() - INTERVAL ? DAY
     GROUP BY s.id`, [JANELA_DIAS]);
  // O hábito é do PEDIDO, não da variante: ovos M numa semana e L na outra são "ovos" (dono, 2026-12-20).
  const pedidos = new Map();
  for (const r of rows) {
    const nome = semDetalheNaLista(frescoGeral(r.nome)), k = chaveItemLista(nome);
    if (!k) continue;
    const p = pedidos.get(k) || pedidos.set(k, { ids: [], nome, datas: new Set() }).get(k);
    p.ids.push(r.id);
    for (const d of String(r.datas || '').split(',')) if (d) p.datas.add(d);
  }
  // só o que se compra com frequência nos últimos meses (ritmoCompra.js): gelo e caju de vez em quando não são sugestão
  const hoje = new Date().toISOString().slice(0, 10);
  const cands = [];
  for (const r of pedidos.values()) {
    const x = deveEstarAcabando([...r.datas], hoje);
    if (x) cands.push({ ids: r.ids, nome: r.nome, ...x });
  }
  cands.sort((a, b) => b.urgencia - a.urgencia);
  const top = cands.slice(0, 12);
  if (top.length) {
    // quantidade habitual (unidades por ida) dos candidatos
    const habito = await habitosDosSkus(pool, top.flatMap((c) => c.ids));
    for (const c of top) {
      const hs = c.ids.map((id) => habito.get(id)).filter(Boolean);
      const idas = hs.reduce((a, h) => a + h.idas, 0);
      c.quantidade = idas ? Math.max(1, Math.round(hs.reduce((a, h) => a + h.soma, 0) / idas)) : 1;
    }
    // não sugerir o que JÁ está na lista (consolidação pela mesma chave)
    const [ativos] = await pool.query("SELECT nome FROM lista_item WHERE lista = ? AND estado IN ('ativo','carrinho')", [lista]);
    const chavesAtivas = new Set(ativos.map((a) => chaveItemLista(nomeLista(a.nome))));
    const gerais = await generalizar(pool, top, 'nome'); // forma geral, sem a marca (dono 2026-10-16)
    return gerais.filter((c) => !chavesAtivas.has(chaveItemLista(c.nome)))
      .map(({ urgencia, ids, ...resto }) => resto);
  }
  return [];
}

// FORMA GERAL de um nome para SUGERIR na lista (dono, 2026-10-16): numa lista de mercado
// escreve-se "café" ou "café descafeinado", raramente "café descafeinado Nestlé" — a marca é
// opcional. As sugestões vêm de nomes de SKU (com marca: "Iogurte Natural Oikos") → tira-se a
// marca quando o detetor a reconhece com confiança (marcaPlausivelNoNome) e não é um TIPO.
const nomeGeral = formaGeral; // fonte única: src/nomeGeral.js (marca + tamanhos + MAIÚSCULAS)
// Generaliza e deduplica uma lista de nomes (o 1.º de cada forma geral fica, mantém a ordem).
// `escrito(x)` = true → o nome foi ESCRITO pela casa: fica como está (só entra na deduplicação).
export async function generalizar(pool, itens, campo, escrito = () => false) {
  const vistos = new Set(); const out = [];
  for (const x of itens) {
    const g = escrito(x) ? x[campo] : await formaLista(pool, x[campo]);
    const k = chaveItemLista(g);
    if (!k || vistos.has(k)) continue;
    vistos.add(k); out.push({ ...x, [campo]: g });
  }
  return out;
}

// Habituais da casa NA FORMA GERAL (chips "talvez precise de" da app Lista).
listaRouter.get('/habituais', async (req, res) => {
  try {
    const pool = getPool();
    // Compra FREQUENTE nos últimos 4 meses (ritmoCompra.js; dono, 2026-12-23), não "comprado duas vezes": gelo ou caju de vez em quando ficam de fora.
    const [compras] = await pool.query(
      `SELECT COALESCE(s.nome_simplificado, s.nome_canonico) AS produto, GROUP_CONCAT(DISTINCT DATE(f.data_compra)) AS datas
         FROM item i JOIN fatura f ON f.id = i.fatura_id JOIN sku_normalizado s ON s.id = i.sku_id
        WHERE i.is_non_product = 0 AND f.data_compra >= CURDATE() - INTERVAL ? DAY GROUP BY s.id`, [JANELA_DIAS]);
    // + o que se PÕE NA LISTA com a mesma frequência (dono 2026-10-16: os nomes repetem-se de lista para lista). Apanha o que se
    // compra sem talão lido (mercado, padaria) e usa a grafia da casa. O que se apagou da lista não conta.
    const [daLista] = await pool.query(
      `SELECT SUBSTRING_INDEX(GROUP_CONCAT(nome ORDER BY criado_em DESC SEPARATOR '\n'), '\n', 1) AS produto,
              GROUP_CONCAT(DISTINCT DATE(criado_em)) AS datas, MIN(ean IS NOT NULL) AS so_scan
         FROM lista_item WHERE criado_em >= NOW() - INTERVAL ? DAY AND estado <> 'removido'
        GROUP BY LOWER(nome)`, [JANELA_DIAS]);
    // MAIS COMPRADOS À FRENTE (dono 2026-10-16): `vezes` = dias em que foi comprado ou posto na lista (o maior dos dois: são o mesmo hábito).
    const porChave = new Map();
    const somar = (produto, datas, qual) => {
      const k = chaveItemLista(produto); if (!k) return;
      const e = porChave.get(k) || porChave.set(k, { produto, compras: new Set(), lista: new Set() }).get(k);
      for (const d of String(datas || '').split(',')) if (d) e[qual].add(d);
    };
    for (const x of daLista) somar(Number(x.so_scan) ? await formaLista(pool, x.produto) : frescoGeral(x.produto), x.datas, 'lista'); // escrito pela casa fica como está (salvo a variedade dos frescos)
    for (const h of compras) somar(await formaLista(pool, h.produto), h.datas, 'compras');
    const hoje = new Date().toISOString().slice(0, 10);
    const produtos = [...porChave.values()].filter((e) => ehHabitual([...e.compras], hoje) || ehHabitual([...e.lista], hoje))
      .map((e) => ({ produto: e.produto, vezes: Math.max(e.compras.size, e.lista.size) })).sort((x, y) => y.vezes - x.vezes).slice(0, Math.min(200, Number(req.query.n) || 40)); // a app Lista fica com os 40
    res.json({ produtos });
  } catch (e) {
    console.error('[lista/habituais] erro:', e.message);
    res.status(500).json({ erro: 'Falha a carregar os habituais' });
  }
});

// Promoções (Aldi, Lidl, Pingo Doce, Continente) de produtos que a casa já comprou, de qualquer marca → ícone na página inicial.
listaRouter.get('/promocoes', async (req, res) => {
  try {
    if ((req.user?.pais || 'PT') !== 'PT') return res.json({ promocoes: [], paradas: [] });
    const [promocoes, paradas] = await Promise.all([promocoesCompradas(getPool(), nomeGeral), promocoesParadas(getPool())]);
    res.json({ promocoes, paradas });
  } catch (e) {
    console.error('[lista/promocoes] erro:', e.message);
    res.status(500).json({ erro: 'Falha a carregar as promoções' });
  }
});

// CONSELHO DE MERCADO: a que mercado ir com esta lista (normaliza/ondeIr.js). `ate` (só ensaio) = ignora
// o que se comprou desse dia em diante.
export async function conselhoMercado(pool, itens, { pais = 'PT', ate = null } = {}) {
  const skusPorItem = new Map();
  await resolverItensLista(pool, itens, null, { pais, skusPorItem });
  const dia = ate || new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Lisbon' }).format(new Date());
  const [ativas] = await pool.query(
    `SELECT COALESCE(l.cadeia,l.nome) AS loja FROM fatura f JOIN loja l ON l.id=f.loja_id
      WHERE f.data_compra > ? - INTERVAL 6 MONTH AND f.data_compra <= ? GROUP BY 1 HAVING COUNT(*) >= ? ORDER BY COUNT(*) DESC, 1`, [dia, dia, REGRAS_IR.MIN_IDAS]);
  const d = new Date(`${dia}T12:00:00Z`); d.setUTCMonth(d.getUTCMonth() - REGRAS_IR.MESES);
  const desde = d.toISOString().slice(0, 10);
  const todas = await comprasDosSkus(pool, [...new Set([...skusPorItem.values()].flatMap((x) => [...x.sids]))]);
  for (const it of itens) {
    const x = skusPorItem.get(it.id);
    it.compras = (x?.compras || todas.filter((r) => x?.sids.has(r.sku_id)))
      .filter((r) => !Number(r.saldo) && r.data >= desde && (ate ? r.data < ate : true))
      .map((r) => ({ loja: r.loja, data: r.data, ppb: Number(r.ppb), unidade: r.unidade, pu: Number(r.pu) || Number(r.pago_peca), pef: Number(r.pef) }));
    it.promos = !ate && pais === 'PT' ? await promocoesPorLoja(pool, it) : [];
  }
  return ondeIr(itens, ativas.map((a) => a.loja));
}
const _ondeIr = new Map(); // assinatura da lista → resposta (a lista abre-se muitas vezes sem mudar)
listaRouter.get('/onde-ir', async (req, res) => {
  try {
    const pool = getPool(), lista = listaDe(req);
    const [todos] = await pool.query(
      "SELECT id, nome, ean, quantidade, unidade, qtd_medida, categoria, estado FROM lista_item WHERE lista = ? AND estado = 'ativo' ORDER BY criado_em, id", [lista]);
    const itens = todos.filter((it) => !geralSemPreco(it.nome)); // "Carne" sem corte não diz onde é mais barato
    const [[mx]] = await pool.query(MAX_ITEM);
    const chave = listaSig(itens, req.user?.pais, mx?.m, lista, await versaoPromocoes(pool));
    if (!_ondeIr.has(chave)) {
      if (_ondeIr.size > 20) _ondeIr.clear();
      const p = conselhoMercado(pool, itens, { pais: req.user?.pais || 'PT' });
      _ondeIr.set(chave, p); p.catch(() => _ondeIr.delete(chave));
    }
    res.json(await _ondeIr.get(chave));
  } catch (e) {
    console.error('[lista/onde-ir] erro:', e.message);
    res.status(500).json({ erro: 'Falha a comparar os mercados' });
  }
});

listaRouter.get('/sugestoes', async (req, res) => {
  try {
    res.json({ sugestoes: await sugestoesCadencia(getPool(), listaDe(req)) });
  } catch (e) {
    console.error('[lista/sugestoes] erro:', e.message);
    res.status(500).json({ erro: 'Falha a calcular sugestões' });
  }
});

// Monta a lista completa (itens enriquecidos + lojas) — partilhado pelo GET e
// pelo POST /lote (que devolve a lista atualizada num só round-trip).
async function montarLista(pool, mercado, lista, pais, soMercado = false) {
  const [itens] = await pool.query(
    `SELECT id, nome, ean, quantidade, unidade, qtd_medida, categoria, estado, adicionado_por, marcado_por
       FROM lista_item WHERE lista = ? AND estado IN ('ativo','carrinho') ORDER BY criado_em, id`,
    [lista],
  );
  await resolverItensLista(pool, itens, mercado, { pais, soMercado });
  const [lojas] = await pool.query(
    `SELECT DISTINCT COALESCE(l.cadeia, l.nome) AS loja FROM fatura f JOIN loja l ON l.id = f.loja_id ORDER BY 1`,
  );
  return { itens, lojas: lojas.map((x) => x.loja).filter(Boolean), mercado };
}

// Assinatura barata do estado visível da lista — muda quando muda um item
// (nome/qtd/estado/quem riscou), o mercado selecionado, ou quando entra uma
// compra nova (maxItemId: invalida os preços). É a base do 304.
// Versão do RESOLVER: incrementar quando o cálculo derivado (preço/marca/tamanho)
// muda de lógica — senão clientes com ETag antigo ficam em 304 sem ver o novo output.
const RESOLVER_V = 37; // 32: saladas de folhas = salada, presunto = cozido, carne moída = de porco, napolitana = pain au chocolat, skyr, muçarela, arroz e feijão pelo nome geral, seção pet; 31: petisco de cachorro fora da higiene; 29: "queijo" com o preço do gouda, croissant de manteiga = croissant, leite magro = leite; 28: "Carne" e "Fruta" sem preço; 27: peito de peru/frango não é o fatiado; 26: preço do site do mercado escolhido (marca da loja, €/kg dos frescos); 25: legume ralado à parte do inteiro; 24: granola musli = muesli; 23: lista para um mercado estima com outro o que lá não tem preço; 22: nomes PT-BR casam com os do talão + lista para um mercado; 20: café, cápsulas, descafeinado e solúvel separados; 18: variantes do mesmo pedido partilham as 3 compras; 17: promoções dos folhetos; 16: marca no nome → só compras dessa marca; 15: higiene pelo nome + secção e preço aproximado do catálogo; 14: peso fantasma reparado; 13: €/kg de linhas sem peso (peso_em_falta) não conta; 12: peso↔preço coerente (€/kg em modo peso) + preço ≤0 ignorado + marca plausível; 11: guard marcaEhTipo (Fiambre não é marca); 10: EAN fabricante→embalado + peso à grelha 500g; 9: modo PESO derivado
// muda quando entra um talão ou quando se confirma um duvidoso (os preços dele passam a contar)
const MAX_ITEM = "SELECT CONCAT(MAX(id), '/', (SELECT COUNT(*) FROM fatura WHERE needs_review = 1)) AS m FROM item";
function listaSig(itens, mercado, maxItemId, lista = '', promos = '') {
  const s = `${lista}|${mercado || ''}|${maxItemId || 0}|p${versaoPesoImg()}|r${RESOLVER_V}|f${promos}|` +
    itens.map((i) => `${i.id}:${i.quantidade}:${i.unidade || ''}:${i.qtd_medida || ''}:${i.estado}:${i.marcado_por || ''}:${i.ean || ''}:${i.nome}`).join(';');
  return createHash('sha1').update(s).digest('base64').slice(0, 22);
}

// Lista atual (ativos + riscados) com preços + GRUPO, e as lojas p/ o seletor.
// Polling aberto bate aqui de 3 em 3s: a parte cara é resolverItensLista (lê
// preços/hábitos de todos os SKUs). Com ETag, quando nada mudou devolvemos 304
// e saltamos o resolver — só corre a query leve dos itens + MAX(id). Corta ~90%
// do trabalho durante o tempo em que a lista está parada.
listaRouter.get('/', async (req, res) => {
  try {
    const mercado = String(req.query.mercado || '').trim() || null;
    const soMercado = !!mercado && req.query.so === '1';
    const pool = getPool();
    const lista = listaDe(req);
    const [itens] = await pool.query(
      `SELECT id, nome, ean, quantidade, unidade, qtd_medida, categoria, estado, adicionado_por, marcado_por
         FROM lista_item WHERE lista = ? AND estado IN ('ativo','carrinho') ORDER BY criado_em, id`,
      [lista],
    );
    const [[mx]] = await pool.query(MAX_ITEM);
    const etag = `"${listaSig(itens, soMercado ? `so:${mercado}` : mercado, mx?.m, lista, `${await versaoPromocoes(pool)}|${await versaoCupons(pool)}`)}"`;
    res.set('Cache-Control', 'no-cache');
    res.set('Vary', 'X-Lista'); // a resposta depende da lista pedida
    res.set('ETag', etag);
    if ((req.headers['if-none-match'] || '') === etag) return res.status(304).end();
    await resolverItensLista(pool, itens, mercado, { pais: req.user?.pais, soMercado });
    const [lojas] = await pool.query(
      `SELECT DISTINCT COALESCE(l.cadeia, l.nome) AS loja FROM fatura f JOIN loja l ON l.id = f.loja_id ORDER BY 1`,
    );
    res.json({ itens, lojas: lojas.map((x) => x.loja).filter(Boolean), mercado });
  } catch (e) {
    console.error('[lista] erro:', e.message);
    res.status(500).json({ erro: 'Falha a carregar a lista' });
  }
});

// ── Lista PESSOAL do membro (ex.: itens que só a Sue consome) ────────────────
// Fonte rápida para passar itens à lista da casa com um toque ("+").
listaRouter.get('/pessoal', async (req, res) => {
  try {
    const [itens] = await getPool().query(
      'SELECT id, nome FROM lista_pessoal WHERE utilizador = ? ORDER BY nome',
      [req.user.id],
    );
    res.json({ itens });
  } catch (e) {
    console.error('[lista/pessoal] erro:', e.message);
    res.status(500).json({ erro: 'Falha a carregar a lista pessoal' });
  }
});

listaRouter.post('/pessoal', async (req, res) => {
  try {
    const nome = String(req.body?.nome || '').trim().slice(0, 160);
    if (!nome) return res.status(400).json({ erro: 'nome em falta' });
    await getPool().query('INSERT IGNORE INTO lista_pessoal (utilizador, nome) VALUES (?, ?)', [req.user.id, nome]);
    res.json({ ok: true });
  } catch (e) {
    console.error('[lista/pessoal POST] erro:', e.message);
    res.status(500).json({ erro: 'Falha a adicionar' });
  }
});

listaRouter.delete('/pessoal/:id', async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!id) return res.status(400).json({ erro: 'id inválido' });
    await getPool().query('DELETE FROM lista_pessoal WHERE id = ? AND utilizador = ?', [id, req.user.id]);
    res.json({ ok: true });
  } catch (e) {
    console.error('[lista/pessoal DELETE] erro:', e.message);
    res.status(500).json({ erro: 'Falha a remover' });
  }
});

// Nome de item válido? Guarda contra lixo programático: o caso real foi um
// cliente PWA em cache antiga a stringificar objetos → item "[object Object]".
const nomeValido = (n) => n && n.length >= 2 && !/\[object|^undefined$|^null$/i.test(n);

// Adiciona com CONSOLIDAÇÃO por chave normalizada (minúsculas, sem acentos,
// singular): "ovos" e "Ovo", "Bananas" e "banana" são o MESMO item → SOMA a
// quantidade em vez de duplicar (decisão do dono). Um item já riscado volta a
// ativo (nova necessidade). Partilhado pelo POST unitário e pelo /lote.
// Nome do MEMBRO ativo (perfil_membro ativo) — é "quem adicionou/riscou" na lista
// partilhada (cor por membro). Sem perfil ativo → null (cai no user de auth).
// QUEM fez a ação (cor por membro na lista: quem acrescentou / quem riscou). Antes era o "membro
// ATIVO" do perfil — um só para a casa toda: o que o Gustavo acrescentava pelo telemóvel dele saía
// com a cor da Sue se ela fosse o perfil ativo. Agora é QUEM TEM A SESSÃO, casado com o perfil pelo
// nome (JWT: nome definido no set_senha; Basic de teste: o utilizador) ou pelo início do email
// (suerocha@… → Sue). Sem correspondência → o membro ativo, como antes. Puro: exportado p/ teste.
export function membroDoUtilizador(user, perfis) {
  const n = (x) => norm(String(x || '')).trim();
  const local = n(String(user?.email || user?.id || '').split('@')[0]);
  const cands = [user?.nome, user?.id].map(n).filter(Boolean);
  for (const p of perfis) if (cands.includes(n(p.nome))) return p.nome;
  for (const p of perfis) { const pn = n(p.nome); if (pn.length >= 3 && local.startsWith(pn)) return p.nome; }
  return null;
}
export function membroEscolhido(cabecalho, perfis) {
  const v = norm(decodeURIComponent(String(cabecalho || ''))).trim();
  if (!v) return null;
  return perfis.find((p) => norm(String(p.nome)).trim() === v)?.nome || null;
}
async function membroDoPedido(pool, req) {
  try {
    const [perfis] = await pool.query('SELECT nome FROM perfil_membro');
    // 1.º a pessoa ESCOLHIDA no ecrã "Quem está usando?" da app (header X-Membro) — só vale se for
    // mesmo um membro da casa (nunca grava um nome arbitrário vindo do cliente).
    const escolhido = membroEscolhido(req.get?.('X-Membro'), perfis);
    return escolhido || membroDoUtilizador(req.user, perfis) || await nomeMembroAtivo(pool);
  } catch { return nomeMembroAtivo(pool); }
}
async function nomeMembroAtivo(pool) {
  try { const [[m]] = await pool.query('SELECT nome FROM perfil_membro WHERE ativo = 1 LIMIT 1'); return m?.nome || null; } catch { return null; }
}
async function adicionarConsolidado(pool, { nome, quantidade, categoria, ean, user, membro, lista }) {
  const qtd = Math.max(1, Math.min(99, Number(quantidade) || 1));
  const cod = String(ean || '').replace(/\D/g, '') || null;
  const chave = chaveItemLista(nomeLista(nome)); // o que se mostra igual é o mesmo item
  const [ativos] = await pool.query(
    `SELECT id, nome, quantidade, estado FROM lista_item WHERE lista = ? AND estado IN ('ativo','carrinho')`, [lista]);
  const ja = ativos.find((x) => chaveItemLista(nomeLista(x.nome)) === chave);
  if (ja) {
    // consolida; se o item ainda não tinha EAN e este scan trouxe um, fixa-o.
    await pool.query(
      `UPDATE lista_item SET quantidade = LEAST(99, quantidade + ?), estado = 'ativo', marcado_por = NULL, ean = COALESCE(ean, ?) WHERE id = ?`,
      [qtd, cod, ja.id]);
    return { id: ja.id, consolidado: true };
  }
  const [r] = await pool.query(
    'INSERT INTO lista_item (lista, nome, ean, quantidade, categoria, adicionado_por) VALUES (?,?,?,?,?,?)',
    [lista, nome, cod, qtd, categoria || null, membro || user]); // membro ativo (cor na UI), senão o user
  return { id: r.insertId, consolidado: false };
}

// O item `id` ficou igual a outro da lista (mudou de nome, ou voltou com o Desfazer): fica só ele, com as quantidades somadas; o outro
// sai. Fica sempre o `id` tocado: um reenvio do mesmo pedido já não encontra outro igual e não soma duas vezes.
// Numa só instrução SQL: ou muda tudo, ou nada. A mesma regra no telefone: `juntarNo` (lista/estado.js).
async function juntarNoItem(pool, id, lista) {
  const [xs] = await pool.query(
    "SELECT id, nome, ean, quantidade, estado, marcado_por, unidade, qtd_medida FROM lista_item WHERE lista = ? AND estado IN ('ativo','carrinho')", [lista]);
  const eu = xs.find((x) => x.id === id); if (!eu) return;
  const chave = chaveItemLista(nomeLista(eu.nome));
  const iguais = xs.filter((x) => x !== eu && chaveItemLista(nomeLista(x.nome)) === chave); if (!iguais.length) return;
  const todos = [eu, ...iguais], ativo = todos.some((x) => x.estado === 'ativo'), pesos = todos.filter((x) => Number(x.qtd_medida) > 0);
  const soma = (l, f) => l.reduce((s, x) => s + Number(f(x)), 0);
  await pool.query(
    `UPDATE lista_item SET quantidade = IF(id = ?, ?, quantidade), qtd_medida = IF(id = ?, ?, qtd_medida), unidade = IF(id = ?, ?, unidade),
            ean = IF(id = ?, ?, ean), marcado_por = IF(id = ?, ?, marcado_por), estado = IF(id = ?, ?, 'removido')
      WHERE id IN (?) AND estado IN ('ativo','carrinho')`,
    [id, Math.min(99, soma(todos, (x) => x.quantidade || 1)), id, pesos.length ? soma(pesos, (x) => x.qtd_medida) : null, id, pesos[0]?.unidade ?? eu.unidade,
      id, todos.find((x) => x.ean)?.ean ?? null, id, ativo ? null : eu.marcado_por, id, ativo ? 'ativo' : 'carrinho', todos.map((x) => x.id)]);
}

listaRouter.post('/', async (req, res) => {
  try {
    const nome = String(req.body?.nome || '').trim().slice(0, 160);
    if (!nomeValido(nome)) return res.status(400).json({ erro: 'nome inválido' });
    const categoria = String(req.body?.categoria || '').trim().slice(0, 80) || null;
    const membro = await membroDoPedido(getPool(), req);
    const r = await umaVez(getPool(), req.body?.op, (c) => adicionarConsolidado(c, { nome, quantidade: req.body?.quantidade, categoria, ean: req.body?.ean, user: req.user.id, membro, lista: listaDe(req) }));
    res.json({ ok: true, id: r.id, existia: r.consolidado, consolidado: r.consolidado });
  } catch (e) {
    console.error('[lista POST] erro:', e.message);
    res.status(500).json({ erro: 'Falha a adicionar' });
  }
});

// LOTE (ditado por voz): adiciona N itens consolidados num só round-trip e
// devolve a LISTA COMPLETA atualizada + o resumo do que entrou (para a barra
// de confirmação editável da voz). Substitui N POSTs + N reloads.
listaRouter.post('/lote', async (req, res) => {
  try {
    const pool = getPool();
    const pedidos = Array.isArray(req.body?.produtos) ? req.body.produtos.slice(0, 20) : [];
    const membro = await membroDoPedido(pool, req);
    const lista = listaDe(req);
    const adicionados = [];
    for (const p of pedidos) {
      const nome = String(p?.nome || '').trim().slice(0, 160);
      if (!nomeValido(nome)) continue;
      const r = await umaVez(pool, p?.op, (c) => adicionarConsolidado(c, { nome, quantidade: p?.quantidade, categoria: null, ean: p?.ean, user: req.user.id, membro, lista }));
      adicionados.push({ id: r.id, nome, quantidade: Math.max(1, Math.min(99, Number(p?.quantidade) || 1)), consolidado: r.consolidado });
    }
    const mercado = String(req.body?.mercado || '').trim() || null;
    res.json({ ...(await montarLista(pool, mercado, lista, req.user?.pais, req.body?.so === true)), adicionados });
  } catch (e) {
    console.error('[lista/lote] erro:', e.message);
    res.status(500).json({ erro: 'Falha a adicionar os itens' });
  }
});

// Alterar: quantidade e/ou riscar ("no carrinho", fica visível com a cor de quem
// riscou) / desriscar.
listaRouter.patch('/:id', async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!id) return res.status(400).json({ erro: 'id inválido' });
    const sets = [], vals = [];
    if ('quantidade' in (req.body || {})) {
      const q = Math.max(1, Math.min(99, Number(req.body.quantidade) || 1));
      sets.push('quantidade = ?');
      vals.push(q);
    }
    if ('inc' in (req.body || {})) {
      // DELTA em vez de valor absoluto: dois membros a carregar "+" ao mesmo
      // tempo somam os dois incrementos (valor absoluto era last-write-wins).
      const inc = Math.max(-98, Math.min(98, Number(req.body.inc) || 0));
      if (inc) { sets.push('quantidade = LEAST(99, GREATEST(1, quantidade + ?))'); vals.push(inc); }
    }
    if ('nome' in (req.body || {})) {
      // concretizar o item (ex.: escolher a variante "Iogurte Grego Natural")
      const n = String(req.body.nome || '').trim().slice(0, 160);
      if (n) { sets.push('nome = ?'); vals.push(n); }
    }
    if ('qtd_medida' in (req.body || {})) {
      // PESO ABSOLUTO (stepper/editor) → FIXA o override do utilizador (qtd_medida + unidade). O cliente
      // envia o valor já calculado (peso atual ± passo), por isso não precisa de delta race-safe aqui.
      const q = Math.max(0.001, Math.min(99999, Number(req.body.qtd_medida) || 0));
      const u = req.body.unidade ? String(req.body.unidade).slice(0, 4) : 'kg';
      sets.push('qtd_medida = ?', 'unidade = ?'); vals.push(q, u);
    }
    if ('marcado' in (req.body || {})) {
      if (req.body.marcado) {
        const membro = await membroDoPedido(getPool(), req);
        sets.push("estado = 'carrinho'", 'marcado_por = ?');
        vals.push(membro || req.user.id);
      } else {
        sets.push("estado = 'ativo'", 'marcado_por = NULL');
      }
    }
    if (!sets.length) return res.status(400).json({ erro: 'nada para atualizar' });
    vals.push(id, listaDe(req));
    await umaVez(getPool(), 'inc' in req.body ? req.body.op : null, async (c) => {
      await c.query(`UPDATE lista_item SET ${sets.join(', ')} WHERE id = ? AND lista = ? AND estado IN ('ativo','carrinho')`, vals);
      if ('nome' in req.body) await juntarNoItem(c, id, listaDe(req));
      return { id };
    });
    res.json({ ok: true });
  } catch (e) {
    console.error('[lista PATCH] erro:', e.message);
    res.status(500).json({ erro: 'Falha a atualizar' });
  }
});

// Remover (swipe) — soft delete, preserva histórico.
listaRouter.delete('/:id', async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!id) return res.status(400).json({ erro: 'id inválido' });
    await getPool().query("UPDATE lista_item SET estado = 'removido' WHERE id = ? AND lista = ?", [id, listaDe(req)]);
    res.json({ ok: true });
  } catch (e) {
    console.error('[lista DELETE] erro:', e.message);
    res.status(500).json({ erro: 'Falha a remover' });
  }
});

// Esvaziar a lista (tudo → removido). Devolve o snapshot {id, estado} do que
// foi limpo para o "Desfazer" poder repor exatamente (incl. quem estava no
// carrinho vs ativo).
listaRouter.post('/limpar', async (req, res) => {
  try {
    const pool = getPool();
    const lista = listaDe(req);
    const [limpos] = await pool.query("SELECT id, estado FROM lista_item WHERE lista = ? AND estado IN ('ativo','carrinho')", [lista]);
    await pool.query("UPDATE lista_item SET estado = 'removido' WHERE lista = ? AND estado IN ('ativo','carrinho')", [lista]);
    res.json({ ok: true, limpos });
  } catch (e) {
    console.error('[lista/limpar] erro:', e.message);
    res.status(500).json({ erro: 'Falha a limpar' });
  }
});

// CONCLUIR a ida às compras: os RISCADOS (no carrinho) passam a 'comprado' — antes saíam como
// 'removido' e o histórico perdia que foram comprados (só um talão lido os marcava comprados).
// O histórico de listas (o que se repete de lista para lista) e o "costuma pôr na lista"
// passam a distinguir comprado de apagado. Devolve os ids (para Desfazer).
listaRouter.post('/concluir', async (req, res) => {
  try {
    const pool = getPool();
    const lista = listaDe(req);
    const [riscados] = await pool.query("SELECT id FROM lista_item WHERE lista = ? AND estado = 'carrinho'", [lista]);
    if (riscados.length) await pool.query("UPDATE lista_item SET estado = 'comprado' WHERE lista = ? AND estado = 'carrinho'", [lista]);
    res.json({ ok: true, comprados: riscados.map((r) => r.id) });
  } catch (e) {
    console.error('[lista/concluir] erro:', e.message);
    res.status(500).json({ erro: 'Falha a concluir' });
  }
});

// Desfazer o esvaziar: repõe o estado anterior dos itens recém-removidos. Só
// toca em quem ainda está 'removido' (se já voltou à lista por outra via, não
// duplica), ou 'comprado' por "tirar os riscados" — nunca no que um talão confirmou (fatura_id). Janela de uso: o snackbar de Desfazer (poucos segundos).
listaRouter.post('/restaurar', async (req, res) => {
  try {
    const itens = Array.isArray(req.body?.itens) ? req.body.itens.slice(0, 200) : [];
    const pool = getPool();
    const lista = listaDe(req);
    let restaurados = 0;
    for (const it of itens) {
      const id = Number(it?.id);
      if (!id) continue;
      const estado = it?.estado === 'carrinho' ? 'carrinho' : 'ativo';
      const [r] = await pool.query("UPDATE lista_item SET estado = ? WHERE id = ? AND lista = ? AND (estado = 'removido' OR (estado = 'comprado' AND fatura_id IS NULL))", [estado, id, lista]);
      restaurados += r.affectedRows;
      if (r.affectedRows) await juntarNoItem(pool, id, lista);
    }
    res.json({ ok: true, restaurados });
  } catch (e) {
    console.error('[lista/restaurar] erro:', e.message);
    res.status(500).json({ erro: 'Falha a restaurar' });
  }
});
