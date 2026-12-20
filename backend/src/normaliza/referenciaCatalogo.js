// O QUE O CATÁLOGO DAS LOJAS SABE de um item escrito de forma geral ("Creme de barbear") que a casa
// nunca comprou (2026-12-16): em que SECÇÃO fica e quanto custa, mais ou menos. Uma só busca dá as duas.
// Em ambos os casos só contam produtos do MESMO tipo: mesma palavra-cabeça e todas as palavras do pedido.
//
// SECÇÃO (só quando o nome não a diz): cada produto vota no corredor onde a loja o arruma. Vota-se por
//   SECÇÃO e não pelo nome do corredor: "Barba", "Barbearia", "Cuidado Homem" são todos higiene — o voto
//   antigo (classificarCatalogo, por família) dividia-se entre eles e era descartado.
// PREÇO: sempre mostrado como aproximação ("~3,49 €"); NUNCA entra no histórico nem decide nada.
//   MEDIANA, não o mínimo (o mínimo é a miniatura ou a promoção). Sem consenso → null: antes "sem preço"
//   que um palpite. Frescos ficam de fora (o catálogo mistura €/kg com preço da peça).
// Limiares e mapa de corredores são juízo humano. Revisão: 2026-12-16, dono.
import { norm, normAlfa, tokenCanon, grafiasDe, tokenCasa, grupoDeNome, grupoDeTexto, CONECTORES, GRUPO_OUTROS } from './categoria.js';
import { paraTalao } from './nomesBr.js';
import { mesmoPedido, detalheDe } from './detalheCompra.js';
import { paisCfg } from '../config.js';

export const MIN_PRODUTOS = 4;
export const MAX_DISPERSAO = 3;   // 3.º quartil / 1.º quartil do preço
export const MIN_CONSENSO = 0.6;  // fração dos votos na secção vencedora
const SEM_ESTIMATIVA = new Set(['frutas', 'carne', 'peixe']);

// As lojas escrevem a embalagem ou o preparo à frente do produto: "Tablete de Chocolate Culinária", "Preparado de Carne Picada".
const semEmbalagem = (s) => s.replace(/^(?:tabletes?|barras?) (?:de )?(?=chocolate.*culinari)|^preparado de (?=carne picada)/, '');
const palavras = (s) => semEmbalagem(normAlfa(paraTalao(s))).split(' ').filter((t) => t.length >= 3 && !/\d/.test(t) && !CONECTORES.has(t));

// Departamento da loja → grupo. Lido do nível mais ALTO para o mais fundo: o departamento é inequívoco,
// uma palavra solta lá no fundo não ("animais/gatos/saude-e-higiene", "mercearia/batatas-fritas").
const DEPARTAMENTOS = [
  [/animais|\bpet|\bgatos?\b|\bcao\b|\bcaes\b/, GRUPO_OUTROS],
  [/higiene|beleza|perfumaria|limpeza|cosmetic|drogaria|\bbebe/, 'higiene'],
  [/congelad/, 'congelados'],
  [/bebida|garrafeira|espirituosa|\bvinhos?\b|cerveja|\baguas?\b|refrigerante|destilad/, 'bebidas'],
  [/\btalho|charcutaria|\bcarnes?\b/, 'carne'],
  [/peixaria|\bpeixes?\b/, 'peixe'],
  [/padaria|pastelaria/, 'padaria'],
  [/latic|lactic|lacteo/, 'lacticinios'],
  [/chocolate|bolacha|guloseima|\bdoces\b|\bsnacks?\b|aperitivos/, 'doces'],
  [/hortifruti|\bfrutas?\b|\blegumes?\b|\bverduras?\b/, 'frutas'],
  [/mercearia/, 'mercearia'],
  [/\bcasa\b|bazar|eletro|papelaria|escolar|ferrament|roupa|textil|jardim|brinquedo|\bauto|utilidade|desporto/, GRUPO_OUTROS],
];
// Puro: caminho da loja → grupo | null (não dá para saber)
export function grupoDoCorredor(path) {
  const niveis = String(path || '').split('/').map((n) => norm(n).replace(/-/g, ' ')).filter(Boolean);
  for (let i = 0; i < niveis.length; i++) {
    for (const [re, g] of DEPARTAMENTOS) {
      if (!re.test(niveis[i])) continue;
      // "mercearia" é o departamento de quase todos os secos: o nível seguinte diz se é doce/snack
      if (g === 'mercearia' && niveis[i + 1] && /chocolate|bolacha|guloseima|\bdoces\b|snack|aperitivo/.test(niveis[i + 1])) return 'doces';
      return g;
    }
  }
  const g = grupoDeTexto(niveis.join(' '));
  return g === GRUPO_OUTROS ? null : g;
}

// Palavra-cabeça do nome: dois nomes com cabeças diferentes nunca são do mesmo tipo (serve de índice).
export const cabecaDe = (nome) => { const q = palavras(nome); return q.length ? tokenCanon(q[0]) : ''; };

// Puro: só os produtos do mesmo tipo que o pedido
export function doMesmoTipo(nome, linhas) {
  const q = palavras(nome);
  if (!q.length) return [];
  const cabeca = tokenCanon(q[0]);
  const cacau = detalheDe(nome)?.startsWith('cacau:') ? detalheDe(nome) : null; // "Chocolate 85%" não é o de 70%
  return linhas.filter((l) => {
    const t = palavras(l.nome);
    return t.length && tokenCanon(t[0]) === cabeca && q.every((x) => t.some((w) => tokenCasa(w, x))) && mesmoPedido(nome, l.nome)
      && (!cacau || detalheDe(l.nome) === cacau);
  });
}

// Puro: secção pelo voto dos corredores → grupo | null. GRUPO_OUTROS é uma resposta (pilhas, ração).
export function grupoPorCatalogo(nome, linhas) {
  const votos = new Map();
  let total = 0;
  for (const l of doMesmoTipo(nome, linhas)) {
    const g = grupoDoCorredor(l.path);
    if (!g) continue;
    votos.set(g, (votos.get(g) || 0) + 1); total++;
  }
  if (total < MIN_PRODUTOS) return null;
  const [g, n] = [...votos].sort((a, b) => b[1] - a[1])[0];
  return n / total >= MIN_CONSENSO ? g : null;
}

// Puro: `linhas` = [{ nome, preco, path }] → { preco, n } | null
export function estimarPorCatalogo(nome, grupo, linhas, minimo = MIN_PRODUTOS) {
  if (!grupo || SEM_ESTIMATIVA.has(grupo)) return null;
  const bons = [];
  for (const l of doMesmoTipo(nome, linhas)) {
    const preco = Number(l.preco);
    if (!(preco > 0)) continue;
    const porNome = grupoDeNome(l.nome);
    if ((porNome !== GRUPO_OUTROS ? porNome : grupoDoCorredor(l.path) || GRUPO_OUTROS) !== grupo) continue;
    bons.push(preco);
  }
  return mediana(bons, minimo);
}
function mediana(bons, minimo) {
  if (!bons.length || bons.length < minimo) return null;
  bons.sort((a, b) => a - b);
  const quantil = (p) => bons[Math.min(bons.length - 1, Math.floor(p * bons.length))];
  if (quantil(0.75) / quantil(0.25) > MAX_DISPERSAO) return null;
  const meio = bons.length / 2;
  const m = bons.length % 2 ? bons[Math.floor(meio)] : (bons[meio - 1] + bons[meio]) / 2;
  return { preco: Math.round(m * 100) / 100, n: bons.length };
}

// Lista feita para UM mercado (dono, 2026-12-20): a marca da própria loja é o preço que melhor serve de referência e
// basta um produto dela; sem marca própria, a mediana da loja.
const MARCA_PROPRIA = { continente: 'continente', pingodoce: 'pingo doce', auchan: 'auchan' };
const daPropria = (l) => MARCA_PROPRIA[l.fonte] && normAlfa(l.marca).startsWith(MARCA_PROPRIA[l.fonte]);
export const estimarNaLoja = (nome, grupo, linhas) => estimarPorCatalogo(nome, grupo, linhas.filter(daPropria), 1) || estimarPorCatalogo(nome, grupo, linhas);

// Frescos a peso: só com €/kg da própria loja, e perto do que a casa paga (mais longe, é outro produto).
export const MAX_DESVIO_KG = 1.9;
export function kgNaLoja(nome, grupo, linhas, pagoKg) {
  if (!SEM_ESTIMATIVA.has(grupo)) return null;
  const v = mediana(doMesmoTipo(nome, linhas).filter((l) => l.unidade_base === 'kg' && Number(l.ppb) > 0 && (!l.marca || daPropria(l))
    && (grupoDoCorredor(l.path) ?? grupoDeNome(l.nome)) === grupo).map((l) => Number(l.ppb)), 1);
  return v && Math.max(v.preco / pagoKg, pagoKg / v.preco) <= MAX_DESVIO_KG ? v : null;
}
export async function precoKgDaLoja(pool, it, pais, fontes, pagoKg) {
  return fontes?.length ? kgNaLoja(it.nome, it.grupo, await produtosParecidos(pool, it.nome, pais, fontes), pagoKg) : null;
}

// Busca dos produtos parecidos, com cache: o catálogo muda 1x/semana e a lista é consultada a cada 3 s.
// Guarda só os do mesmo tipo (dezenas), não as linhas todas.
const _cache = new Map(); // país|palavras → { em, linhas }
const VALIDADE_MS = 12 * 3600 * 1000;
async function produtosParecidos(pool, nome, pais, fontes = paisCfg(pais).fontesPreco) {
  const q = palavras(nome);
  if (!q.length) return [];
  const k = `${fontes}|${q.join(' ')}`;
  const c = _cache.get(k);
  if (c && Date.now() - c.em < VALIDADE_MS) return c.linhas;
  try {
    const raiz = (s) => `${s.slice(0, Math.max(3, s.length - 1))}*`;
    const termo = (t) => { const g = grafiasDe(t).map(raiz); return g.length > 1 ? `+(${g.join(' ')})` : `+${g[0]}`; };
    const [rows] = await pool.query(
      `SELECT nome, marca, fonte, preco, preco_por_base AS ppb, unidade_base, COALESCE(NULLIF(categoria_path,''), categoria) AS path FROM catalogo_produto
        WHERE MATCH(nome, marca) AGAINST(? IN BOOLEAN MODE) AND fonte IN (?) LIMIT 3000`,
      [q.map(termo).join(' '), fontes]);
    const linhas = doMesmoTipo(nome, rows);
    if (_cache.size > 500) _cache.clear();
    _cache.set(k, { em: Date.now(), linhas });
    return linhas;
  } catch (e) {
    console.error('[lista] catálogo de referência:', e.message);
    return []; // a falha não se guarda: tenta-se na próxima
  }
}

// Secção pelo catálogo, só para quem o nome (e o histórico) deixou em 'outros'.
export async function aplicarSeccaoCatalogo(pool, itens, pais) {
  for (const it of itens) {
    if (it.ean || (it.grupo && it.grupo !== GRUPO_OUTROS)) continue;
    const g = grupoPorCatalogo(it.nome, await produtosParecidos(pool, it.nome, pais));
    if (g) { it.grupo = g; it.grupo_catalogo = true; }
  }
}

// Catálogo PRÓPRIO de cada mercado, para a lista feita para um só. Mercadona fica de fora: o que temos é o
// de Espanha, com outros preços. Aldi e Makro não têm catálogo com preços correntes.
const CATALOGO_DO_MERCADO = { Continente: ['continente'], 'Pingo Doce': ['pingodoce'], Lidl: ['lidl'], Auchan: ['auchan'] };
export const catalogoDoMercado = (loja) => CATALOGO_DO_MERCADO[loja] || [];

// Preço aproximado, só para quem ficou mesmo sem preço nenhum. `fontes` = só o catálogo de um mercado.
export async function aplicarPrecoCatalogo(pool, itens, pais, fontes) {
  if (fontes && !fontes.length) return;
  for (const it of itens) {
    if (it.ean || it.unidade || it.melhor_preco != null || it.preco_mercado != null || it.preco_ref != null) continue;
    if (SEM_ESTIMATIVA.has(it.grupo)) continue;
    const v = (fontes ? estimarNaLoja : estimarPorCatalogo)(it.nome, it.grupo, await produtosParecidos(pool, it.nome, pais, fontes));
    if (!v) continue;
    it.preco_ref = v.preco;
    it.preco_ref_tipo = 'estimado';
    it.preco_ref_n = v.n; // em quantos produtos assenta
  }
}
