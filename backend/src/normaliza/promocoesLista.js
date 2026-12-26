// PROMOÇÕES na lista de compras: "Leite" → "Promo: Nova Açores 1 L · 0,79 € no Lidl com Lidl Plus".
// Lê as promoções com datas (catalogo_preco_datado: Aldi, Lidl, Pingo Doce e Continente) e liga-os ao que está escrito na lista.
// É só um aviso: nunca entra no histórico nem substitui o preço do talão. Na dúvida, não avisa:
//  - só descontos verdadeiros (a loja mostra o preço anterior, mais alto);
//  - mesma palavra-cabeça, todas as palavras pedidas, mesma secção e mesma família;
//  - nada que mude o produto sem ter sido pedido (OUTRO_PRODUTO);
//  - se a casa já paga menos por kg/L, não há aviso.
// OUTRO_PRODUTO, limites e cadeias são juízo humano. Revisão: 2026-12-16, dono.
import { norm, grupoDeNome, nomeSemMarca, GRUPO_OUTROS } from './categoria.js';
import { marcaDeterministica } from './marca.js';
import { familiaPorNome } from './familia.js';
import { doMesmoTipo, cabecaDe } from './referenciaCatalogo.js';
import { paraTalao } from './nomesBr.js';
import { chaveMarca } from '../marcaCompra.js';

export const DIAS_ANTES = 7;      // avisa de promoções que começam até daqui a uma semana
export const MAX_DURACAO = 45;    // "promoção" de meses é o preço normal da loja
const MENOS = 0.02;               // sai pelo menos 2% mais barato do que a casa paga (22,11 contra 22,14 é o mesmo preço)
const MEDIDA_ERRADA = 0.2;        // 5 vezes mais barato: as medidas não são a mesma (fio dentário: 75 m contra 1 embalagem)
const CADEIA = { aldi: 'Aldi', lidl: 'Lidl', pingodoce: 'Pingo Doce', continente: 'Continente' };
// LEITURA PARADA: dias sem leitura completa até avisar (o ritmo do cron de cada loja + folga) e quantas linhas
// fazem uma leitura completa. Em dez/2026 o Lidl falhou 4 dias e ninguém soube. Revisão: 2026-12-21, dono.
export const LEITURA = {
  lidl: { dias: 2, minimo: 100 },       // diária
  aldi: { dias: 8, minimo: 50 },        // segundas
  pingodoce: { dias: 8, minimo: 500 },  // quartas
  continente: { dias: 4, minimo: 20 },  // todas as noites, poucas de cada vez; promoções terças e sextas
};
// "com X" muda o produto (lixívia com detergente, pão com chouriço); "sem grainha/pele/espinha" não.
const OUTRO_PRODUTO = /\b(com|sem(?! (?:grainha|pele|espinha|osso))|forma|queijo|chourico|detergente|preta|ralad[oa]s?|condensado|evaporado|po|vegetal|culinaria|bebe|infantil|solave[il]|soluvel|liquid[oa]s?|panad[oa]s?|recheado?a?s?|recheio|aromatizad[oa]s?|pre|cozid[oa]s?|frit[oa]s?|assad[oa]s?|fumad[oa]s?|congelad[oa]s?|mini|gato|cao|capsulas?|cevada|doce|biscoitos?|zero|light|biologic[oa]s?|bio|integral|sabor|para|molho|desfiad[oa]|preparad[oa]|especiarias|amido|tonica|creme|amendoim|achocolatad[oa]s?|proteinas?|proteic[oa]s?|chips|pedacos|crin(?:c)?kle|hamburguer|humid[oa]s?|passas?|torradas?|brioche|lo|rei|tudo|burrata|fuba|temperad[oa]s?)\b/g;

// Estas só mudam o produto com uma certa cabeça: "pão de leite" não é pão, "chocolate de leite" é chocolate.
const OUTRO_COM_CABECA = { pao: /\bleite\b/, peito: /\b(forno|fatiad[oa]s?|natural)\b/, champo: /\bseco\b/ };
const dias = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);

// Puro: a promoção é do produto pedido?
export function promoServe(itemBr, promo) {
  // os dois lados em nome de talão: "Salmão Defumado" é o "Salmão Fumado" do folheto
  const item = { ...itemBr, nome: paraTalao(itemBr.nome) }, nomeP = paraTalao(promo.nome);
  if (!doMesmoTipo(item.nome, [{ nome: nomeP }]).length) return false;
  if (item.marca && chaveMarca(item.marca) !== chaveMarca(promo.marca || '')) return false;
  const pedido = norm(item.nome);
  for (const [w] of norm(nomeP).matchAll(OUTRO_PRODUTO)) if (!new RegExp(w.length > 4 ? `\\b${w.slice(0, -1)}` : `\\b${w}\\b`).test(pedido)) return false;
  const np = norm(nomeP), oc = OUTRO_COM_CABECA[pedido.split(' ')[0]];
  if (oc && oc.test(np) && !oc.test(pedido)) return false;
  // siglas do pedido ("WC", "T65", "Q10") dizem o que o produto é: têm de estar no nome da promoção
  for (const [, w] of pedido.matchAll(/(?:^| )(wc|[a-z]\d{1,3})(?= |$)/g)) if (!new RegExp(`\\b${w}\\b`).test(np)) return false;
  const g = grupoDeNome(nomeP);
  if (item.grupo && item.grupo !== GRUPO_OUTROS && g !== GRUPO_OUTROS && g !== item.grupo) return false;
  const fi = familiaPorNome(item.nome), fp = familiaPorNome(nomeP);
  return !(fi && fp && fi !== fp);
}

// Puro: desconto verdadeiro, a valer ou a começar em breve, e curto
const valida = (p, hoje) => Number(p.preco_normal) > Number(p.preco) && !!p.valido_ate && p.valido_ate >= hoje
  && dias(hoje, p.valido_de) <= DIAS_ANTES && dias(p.valido_de, p.valido_ate) <= MAX_DURACAO;

// Puro: linha da base → o que o telemóvel mostra
const aoQuilo = (p) => p.unidade_base === 'kg' && p.formato !== '1kg' && Math.abs(p.preco - p.preco_por_base) < 0.01;
const paraMostrar = (p, hoje) => ({
  loja: CADEIA[p.fonte] || p.fonte, nome: p.nome, marca: p.marca || null, tamanho: aoQuilo(p) ? null : p.formato || null,
  preco: Number(p.preco), antes: Number(p.preco_normal),
  por_kg: aoQuilo(p),
  condicao: p.condicao || null, de: p.valido_de, ate: p.valido_ate, comeca_depois: p.valido_de > hoje,
});

// Puro: promoções de tipos de produto que a casa já comprou, de QUALQUER marca (dono, 2026-12-16).
// `comprados` = [{ nome (forma geral), grupo, idas, ppb, unidade_base }], ppb = o que a casa paga normalmente.
// Só conta como promoção o que sai mais barato do que isso (dono, 2026-12-17: "banana rosa" a 5,94 €/kg não é
// promoção para quem paga 1,11 €/kg de banana). Sem €/kg|L|un comparável não dá para saber → não se mostra.
export function promocoesDaCasa(comprados, promos, hoje) {
  const out = new Map();
  const porCabeca = new Map();
  for (const c of comprados) { const k = cabecaDe(c.nome); porCabeca.set(k, [...(porCabeca.get(k) || []), c]); }
  for (const p of promos) {
    if (!valida(p, hoje)) continue;
    const meus = (porCabeca.get(p._cabeca ?? cabecaDe(p.nome)) || []).filter((c) => promoServe({ nome: c.nome, grupo: c.grupo }, p)).sort((a, b) => b.idas - a.idas);
    if (!meus.length) continue;
    const ref = p.preco_por_base > 0 && p.unidade_base && meus.find((c) => c.unidade_base === p.unidade_base && c.ppb > 0);
    if (!ref) continue;
    const rz = p.preco_por_base / ref.ppb;
    if (rz > 1 - MENOS || rz < MEDIDA_ERRADA) continue;
    const k = `${p.fonte}|${p.sku_fonte}`;
    if (out.has(k) && out.get(k).de <= p.valido_de) continue; // a mesma promoção em duas semanas: a mais próxima
    out.set(k, { ...paraMostrar(p, hoje), compramos: meus[0].nome, idas: meus.reduce((s, c) => s + c.idas, 0),
      pagamos: Number(ref.ppb), por_base: Number(p.preco_por_base), unidade_base: p.unidade_base });
  }
  // uma linha por tipo de produto e loja (65 vinhos tintos numa loja eram 65 linhas): fica a melhor, com quantas mais há
  const grupos = new Map();
  for (const p of out.values()) {
    const k = `${p.loja}|${p.comeca_depois}|${cabecaDe(p.compramos)}|${p.compramos}`;
    grupos.set(k, [...(grupos.get(k) || []), p]);
  }
  const melhor = (a, b) => a.por_base - b.por_base || a.preco / a.antes - b.preco / b.antes;
  return [...grupos.values()].map((g) => ({ ...g.sort(melhor)[0], mais: g.length - 1 })).sort((a, b) => a.comeca_depois - b.comeca_depois || b.idas - a.idas || a.preco / a.antes - b.preco / b.antes);
}

// Puro: a melhor promoção para um item, ou null. `promos` já só com descontos verdadeiros.
export function melhorPromo(item, promos, hoje) {
  const casa = item.melhor_preco > 0 && item.unidade_base ? { v: Number(item.melhor_preco), u: item.unidade_base } : null;
  const cab = cabecaDe(item.nome);
  const boas = promos.filter((p) => {
    if ((p._cabeca ?? cabecaDe(p.nome)) !== cab || !valida(p, hoje) || !promoServe(item, p)) return false;
    if (!casa) return true;
    return p.unidade_base === casa.u && p.preco_por_base > 0 && Number(p.preco_por_base) < casa.v;
  });
  // a mais barata por kg/L; sem €/base, a de maior desconto. Em vigor antes de futura, em caso de empate.
  boas.sort((a, b) => (a.unidade_base && a.unidade_base === b.unidade_base && a.preco_por_base > 0 && b.preco_por_base > 0 ? a.preco_por_base - b.preco_por_base : 0)
    || a.preco / a.preco_normal - b.preco / b.preco_normal || a.valido_de.localeCompare(b.valido_de));
  return boas[0] ? paraMostrar(boas[0], hoje) : null;
}

// Puro: lojas cujas promoções estão sem atualizar. `leituras` = [{ fonte, dia: 'AAAA-MM-DD', n }]
export function lojasParadas(leituras, hoje) {
  return Object.entries(LEITURA).flatMap(([fonte, { dias: max, minimo }]) => {
    const minhas = leituras.filter((l) => l.fonte === fonte).sort((a, b) => b.dia.localeCompare(a.dia));
    const ultima = minhas.find((l) => Number(l.n) >= minimo) || minhas[minhas.length - 1];
    return ultima && dias(ultima.dia, hoje) > max ? [{ loja: CADEIA[fonte], desde: ultima.dia }] : [];
  });
}
export async function promocoesParadas(pool) {
  const { dia } = await promocoesAtuais(pool);
  const [l] = await pool.query("SELECT fonte, DATE_FORMAT(visto_em, '%Y-%m-%d') AS dia, COUNT(*) AS n FROM catalogo_preco_datado GROUP BY 1, 2");
  return lojasParadas(l, dia);
}

let _cache = null; // { em, dia, promos, versao }
export async function promocoesAtuais(pool) {
  const hoje = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Lisbon' }).format(new Date());
  if (_cache && _cache.dia === hoje && Date.now() - _cache.em < 30 * 60000) return _cache;
  const [promos] = await pool.query(
    `SELECT d.fonte, d.sku_fonte, p.nome, p.marca, p.formato, p.unidade_base, d.preco, d.preco_normal, d.preco_por_base, d.condicao, d.valido_de, d.valido_ate
       FROM catalogo_preco_datado d JOIN catalogo_produto p ON p.fonte = d.fonte AND p.sku_fonte = d.sku_fonte
      WHERE d.preco_normal > d.preco AND d.moeda = 'EUR' AND d.valido_ate >= ? AND d.valido_de <= ? + INTERVAL ? DAY
        AND d.visto_em >= NOW() - INTERVAL 9 DAY`, [hoje, hoje, DIAS_ANTES]);
  for (const p of promos) {
    await arrumarNome(pool, p);
    p._cabeca = cabecaDe(p.nome);
  }
  _cache = { em: Date.now(), dia: hoje, promos };
  _cache.versao = `${hoje}:${promos.length}:${promos.reduce((s, p) => s + Number(p.preco) * 100, 0).toFixed(0)}`;
  return _cache;
}
// Puro: `marca` abre o nome e o que sobra ainda diz o que o produto é? Em "Laranja Nacional" sobrava "Nacional":
// a "marca" era o próprio produto.
export function marcaNoInicio(nome, marca) {
  if (!norm(nome).startsWith(`${norm(marca)} `)) return false;
  return grupoDeNome(nome) === GRUPO_OUTROS || grupoDeNome(nomeSemMarca(nome, marca)) !== GRUPO_OUTROS;
}
async function arrumarNome(pool, p) {
    if (p.marca === 'Marca Exclusiva ALDI') p.marca = null;
    p.nome = p.nome.replace(/^msc /i, '');
    if (p.marca) return;
    // o Lidl põe a marca no nome ("Nova Açores Leite Meio Gordo"): sem a tirar, o produto seria "Nova"
    const m = (await marcaDeterministica(pool, p.nome).catch(() => null))?.marca;
    if (m && marcaNoInicio(p.nome, m)) { p.marca = m; p.nome = nomeSemMarca(p.nome, m); }
}

// Entra no ETag da lista: folheto novo (ou dia novo) → o telemóvel volta a pedir a lista.
export async function versaoPromocoes(pool) {
  try { return (await promocoesAtuais(pool)).versao; } catch { return ''; }
}

// A melhor promoção EM VIGOR de cada loja para um item (conselho de mercado), com o preço por kg/L/un.
export async function promocoesPorLoja(pool, it) {
  const { promos, dia } = await promocoesAtuais(pool);
  const hoje = promos.filter((p) => p.valido_de <= dia && p.preco_por_base > 0 && p.unidade_base);
  return Object.keys(CADEIA).map((f) => {
    const doItem = hoje.filter((p) => p.fonte === f);
    const m = melhorPromo({ ...it, melhor_preco: null }, doItem, dia); if (!m) return null;
    const o = doItem.find((p) => p.nome === m.nome && Number(p.preco) === m.preco && p.valido_ate === m.ate);
    return o ? { ...m, por_base: Number(o.preco_por_base), unidade_base: o.unidade_base } : null;
  }).filter(Boolean);
}

// `loja`: só as desse mercado (lista feita para um só)
export async function aplicarPromocoes(pool, itens, loja = null) {
  try {
    const { promos, dia } = await promocoesAtuais(pool);
    const servem = loja ? promos.filter((p) => CADEIA[p.fonte] === loja) : promos;
    for (const it of itens) it.promo = melhorPromo(it, servem, dia);
  } catch (e) { console.error('[lista] promoções:', e.message); } // aviso é extra: a lista nunca falha por ele
}

// Tudo o que a casa já comprou, na forma geral (sem marca nem tamanho) + o €/kg|L|un que paga normalmente:
// mediana das últimas 5 compras fiáveis.
// O nome geral custa ~20 ms por produto → guarda-se; só os produtos novos se calculam de novo.
let _casa = null; // { chave, promocoes: Promise }
const _geral = new Map();
export async function promocoesCompradas(pool, generalizar) {
  const { promos, dia, versao } = await promocoesAtuais(pool);
  const [[m]] = await pool.query('SELECT MAX(id) AS m FROM item');
  const chave = `${versao}|${m.m}`;
  if (_casa?.chave === chave) return _casa.promocoes;
  const promocoes = calcularDaCasa(pool, generalizar, promos, dia);
  _casa = { chave, promocoes };
  promocoes.catch(() => { if (_casa?.promocoes === promocoes) _casa = null; });
  return promocoes;
}

const mediana = (v) => { if (!v.length) return null; const s = [...v].sort((a, b) => a - b), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
async function calcularDaCasa(pool, generalizar, promos, dia) {
  const [skus] = await pool.query(
    `SELECT COALESCE(s.nome_simplificado, s.nome_canonico) AS nome, s.grupo, s.unidade_base, COUNT(DISTINCT i.fatura_id) AS idas,
            SUBSTRING_INDEX(GROUP_CONCAT(IF(i.is_clearance = 0 AND i.peso_em_falta = 0 AND i.preco_por_base > 0, i.preco_por_base, NULL)
              ORDER BY f.data_compra DESC, i.id DESC), ',', 5) AS ppbs
       FROM item i JOIN fatura f ON f.id = i.fatura_id JOIN sku_normalizado s ON s.id = i.sku_id
      WHERE i.is_non_product = 0 GROUP BY s.id`);
  const comprados = [];
  for (const s of skus) {
    if (!_geral.has(s.nome)) _geral.set(s.nome, await generalizar(pool, s.nome));
    comprados.push({ ...s, nome: _geral.get(s.nome), idas: Number(s.idas), ppb: mediana(String(s.ppbs || '').split(',').map(Number).filter((x) => x > 0)) });
  }
  return promocoesDaCasa(comprados, promos, dia);
}
