// Camada 2+3 — resolver uma descrição de talão para um sku_normalizado.
//   1) alias exato (cache) → instantâneo
//   2) canonicalizar (LLM) → nome_canónico + marca + unidade
//   1b) mesmo nome com outro tamanho/pontuação → o mesmo produto, sem IA (produtosDaCasa.js)
//   2b) a IA escolhe entre os produtos parecidos que a casa já tem, de qualquer marca, ou "nenhum"
//       (produtosDaCasa.js). O passo 3 só corre se isto falhar ou disser "nenhum" (aí só junta nome idêntico).
//   3) candidatos = SKUs com mesma marca + unidade; pontua por SIMILARIDADE de
//      nome (Camada 3) sobre os de formato compatível e decide:
//        score ≥ limiarAuto        → match
//        limiarRevisao ≤ s < auto  → confirmar por LLM (se houver juiz), senão revisão
//        s < limiarRevisao         → criar SKU novo
//      Exceção: nome canónico IDÊNTICO (livre de formato) reutiliza sempre o SKU,
//      mesmo com formato diferente — não cria duplicados iguais.
//   4) grava alias para a próxima vez.
// `canonicalizar` e `confirmar` são injetados (testes usam stubs).
import { extrairFormato, comparaPorUnidade } from './formato.js';
import { recomputarPpbFatura, recomputarPpbSku } from './ppb.js';
import { canonicalizar as canonicalizarLLM, canonicalizarLote as canonicalizarLoteLLM, confirmarMesmoProduto } from './canonical.js';
import { melhorCandidato, normalizarNome } from './similaridade.js';
import { limparDescricao } from './mestre.js';
import { buscarCatalogo } from './resolverProduto.js';
import { marcaDeterministica } from './marca.js';
import { compararFacetas } from './facetas.js';
import { grupoDe } from './categoria.js';
import { marcaFalsa } from '../marcaCompra.js';
import { nomePeloPreco, temNomePeloPreco } from './tamanhosLoja.js';
import { comDetalhe, mesmoDetalhe } from './detalheCompra.js';
import { carregarIndice, reconhecerSemTamanho, reconhecerNaCasa, candidatosDaCasa } from './produtosDaCasa.js';

const formatoProximo = (a, b) => {
  if (a == null || b == null) return a == null && b == null;
  return Math.abs(Number(a) - Number(b)) <= 0.01;
};

// Peça CORTADA de fruta grande / a granel: vendida a PESO mesmo sem kg na nota
// (ex.: "MAMÃO PARTIDO", "MELANCIA PARTIDA", "MELÃO METADE"). Força kg → o €/kg
// fica incomputável-honesto (null) em vez de um €/peça enganador (peças variam).
const PESADO_A_GRANEL = /\bpartid[oa]s?\b|\bmetades?\b|\bao\s*kg\b|\bgranel\b/i;

// Decide a unidade_base do SKU. REGRA: o formato determinístico GANHA ao LLM
// quando há peso/volume EXPLÍCITO na descrição (g/kg/ml/cl/L, incl. multipack
// "4X125G" = 500 g) — o LLM erra a unidade de fruta/legumes/queijo a peso
// (DIOSPIRO 350G → 'un'). Volume → sempre L (seguro). Exceção: produtos
// CONTADOS (ovos, cápsulas, sacos do lixo, sabonete — formato.js) são sempre 'un'. Sem peso/volume no
// formato, usa a unidade do LLM (como antes). Pura → testável sem BD/LLM.
export function decidirUnidadeBase(c, fmt, descRaw = '', aPeso = false) {
  const temPesoVolume = fmt?.unidade_base === 'kg' || fmt?.unidade_base === 'L';
  if (comparaPorUnidade(c?.nome_canonico) || comparaPorUnidade(descRaw)) return 'un';
  if (temPesoVolume) return fmt.unidade_base;
  if (aPeso || PESADO_A_GRANEL.test(descRaw)) return 'kg'; // peça cortada/granel → vendida a peso
  return c?.unidade_base || fmt?.unidade_base || 'un';
}

// O que se sabe do nome ANTES de perguntar à IA: produto provável no catálogo e marca.
async function recolherPistas(db, descRaw, cadeia) {
  const desc = limparDescricao(descRaw) || descRaw;
  // pista do motor de busca interno: o produto real provável no catálogo — ancora o LLM
  let pistaCatalogo = null;
  try {
    const b = await buscarCatalogo(db, desc, { cadeia, limiar: 0.62 });
    // margem baixa = empate entre produtos DISTINTOS (descrições genéricas tipo
    // "BANANA" cobrem dezenas) → a pista seria arbitrária; melhor nenhuma.
    if (b && b.margem >= 0.05) pistaCatalogo = b;
  } catch { /* sem catálogo → segue sem pista */ }
  // Marca DETERMINÍSTICA antes do LLM (marcador de cadeia / gazetteer do catálogo):
  // quando bate, ganha ao palpite — e a proveniência fica registada (marca_origem).
  let marcaDet = null;
  try { marcaDet = await marcaDeterministica(db, descRaw); } catch { /* segue p/ LLM */ }
  return { desc, pistaCatalogo, marcaDet };
}

function fecharCanonico(c, { desc, marcaDet }) {
  if (marcaDet && marcaFalsa(marcaDet.marca)) marcaDet = null;
  if (c && marcaDet) c.marca = marcaDet.marca;
  if (c?.marca && marcaFalsa(c.marca)) c.marca = null;
  if (c) c.nome_canonico = comDetalhe(c.nome_canonico, desc); // classe do ovo, folhas do papel, % de cacau
  return { c, marcaDet };
}

// Parte LENTA e independente de resolverSku (catálogo + marca + LLM): não lê nem cria SKUs, por
// isso pode correr em paralelo para vários itens do mesmo talão.
export async function prepararCanonico(db, descRaw, { canonicalizar = canonicalizarLLM, cadeia, aPeso } = {}) {
  const p = await recolherPistas(db, descRaw, cadeia);
  return fecharCanonico(await canonicalizar(p.desc, { cadeia, pistaCatalogo: p.pistaCatalogo, marcaDetetada: p.marcaDet?.marca, aPeso }), p);
}

const gravarAlias = (db, desc, sku_id, origem, confianca) => db.query(
  'INSERT IGNORE INTO sku_alias (descricao_original, sku_id, origem, confianca) VALUES (?,?,?,?)', [desc, sku_id, origem, confianca]);

export async function resolverSku(
  db,
  descricaoOriginal,
  { canonicalizar = canonicalizarLLM, confirmar = confirmarMesmoProduto, reconhecer = reconhecerNaCasa, limiarAuto = 0.85, limiarRevisao = 0.6, cadeia, preparado, aPeso } = {},
) {
  const descRaw = String(descricaoOriginal || '').trim();
  // Chave do alias = descrição LIMPA (sem qtd/peso/preço/IVA). Antes a chave era a
  // linha crua, com o peso variável por compra (x1,056 vs x1,670) → a MESMA banana
  // nunca reusava o alias e re-corria fuzzy/LLM. Limpa estabiliza o cache.
  const desc = limparDescricao(descRaw) || descRaw;

  // 1) alias exato (cache) — mantém a confiança gravada no alias
  const [al] = await db.query('SELECT sku_id, confianca FROM sku_alias WHERE descricao_original = ?', [desc]);
  if (al.length) return { sku_id: al[0].sku_id, via: 'alias', confianca: al[0].confianca };

  // 1b) a casa já conhece este nome com outro tamanho
  let indice = null;
  if (reconhecer) {
    indice = await carregarIndice(db);
    const id = reconhecerSemTamanho(indice, desc);
    if (id) { await gravarAlias(db, desc, id, 'regra', 85); return { sku_id: id, via: 'alias', confianca: 85 }; }
  }

  // 2) canonicalizar (com contexto da cadeia + pista do motor de busca interno:
  // o produto real provável no catálogo — determinístico, ancora o LLM)
  const { c, marcaDet } = preparado || await prepararCanonico(db, descRaw, { canonicalizar, cadeia, aPeso });
  if (!c || (c.confianca != null && c.confianca < limiarRevisao)) {
    return { sku_id: null, via: 'revisao', canonical: c || null };
  }

  // 2b) entre os produtos que a casa já tem. A resposta preparada em paralelo só serve se os candidatos
  // ainda forem os mesmos (o item anterior do talão pode ter criado o produto certo).
  let nenhumServe = false;
  if (indice) {
    try {
      let casa = preparado?.casa;
      const agora = candidatosDaCasa(indice, desc, c.nome_canonico).map((x) => x.id).sort((a, b) => a - b).join(',');
      if (!casa || casa.chave !== agora) casa = await reconhecer({ indice, desc, cadeia, nomeCanonico: c.nome_canonico });
      if (casa.sku_id) {
        await gravarAlias(db, desc, casa.sku_id, 'llm', casa.confianca);
        return { sku_id: casa.sku_id, via: 'match-llm', confianca: casa.confianca, canonical: c };
      }
      nenhumServe = true;
    } catch (e) { console.warn('[matcher] escolha entre produtos da casa falhou, segue a regra antiga:', e.message); }
  }

  // Formato/peso extrai-se da linha CRUA (o peso é o sinal: "kg x1,056" etc.).
  const fmt = extrairFormato(descRaw);
  // peso variável (€/kg) não tem formato fixo
  const unidade_base = decidirUnidadeBase(c, fmt, descRaw, aPeso);
  // o tamanho só vale na unidade do produto: 16 crepes não são 16 kg, um saco de 30 L não são 30 sacos
  const formato_valor = fmt.quantidadeKg != null ? null
    : fmt.unidade_base !== unidade_base && fmt.formato_valor > 1 ? 1 : fmt.formato_valor ?? null;

  // 3) candidatos: mesma marca + unidade + formato compatível
  const [cands] = await db.query(
    'SELECT id, nome_canonico, formato_valor FROM sku_normalizado WHERE (marca <=> ?) AND unidade_base = ?',
    [c.marca, unidade_base],
  );
  // GATE de facetas (A6): sabor/teor/dieta em CONFLITO = produtos diferentes —
  // o Dice tratava "morango" como token qualquer e auto-fundia "Grego Natural
  // Magro" com "Grego Natural" a 0,857. Conflito → candidato fora, por regra.
  const fonteFacetas = `${desc} ${c.nome_canonico}`;
  const compat = cands.filter(
    (s) => formatoProximo(s.formato_valor, formato_valor) && compararFacetas(fonteFacetas, s.nome_canonico) !== 'conflito' && mesmoDetalhe(desc, s.nome_canonico),
  );
  let { candidato, score } = nenhumServe ? { candidato: null, score: 0 } : melhorCandidato(c.nome_canonico, compat);
  // Dedup de nome EXATO: o nome_canonico é livre de formato, logo dois SKUs com
  // o mesmo nome (mesma marca/unidade) SÃO o mesmo produto — reutiliza, mesmo
  // que o formato difira. Evita criar duplicados idênticos a cada ingestão.
  if (score < limiarAuto) {
    const alvo = normalizarNome(c.nome_canonico);
    const exato = cands.find((s) => normalizarNome(s.nome_canonico) === alvo);
    if (exato) {
      candidato = exato;
      score = 1;
    }
  }

  // Política do AUSENTE (Taxonomia §11.3): o candidato declara uma faceta que a
  // fonte omite (ou vice-versa) → nunca auto-match; baixa para a banda do juiz.
  if (candidato && score >= limiarAuto && compararFacetas(fonteFacetas, candidato.nome_canonico) === 'ausente') {
    score = Math.max(limiarRevisao, limiarAuto - 0.01);
  }

  let sku_id = null;
  let via = null;
  if (candidato && score >= limiarAuto) {
    sku_id = candidato.id;
    via = 'match';
  } else if (candidato && score >= limiarRevisao && confirmar) {
    const ok = await confirmar(c.nome_canonico, candidato.nome_canonico);
    if (ok) {
      sku_id = candidato.id;
      via = 'match-llm';
    }
  }

  if (!sku_id) {
    const [r] = await db.query(
      'INSERT INTO sku_normalizado (nome_canonico, marca, marca_origem, categoria, grupo, unidade_base, formato_valor) VALUES (?,?,?,?,?,?,?)',
      [c.nome_canonico, c.marca, c.marca ? (marcaDet?.origem || 'llm') : null, c.categoria,
        grupoDe({ categoria: c.categoria, nome: c.nome_canonico }), unidade_base, formato_valor],
    );
    sku_id = r.insertId;
    via = 'novo';
  }

  // Confiança do mapeamento, por via (ver migração 016). Fica no alias → durável.
  const conf = via === 'match' ? 90 : via === 'match-llm' ? 75 : 60; // novo → 60
  await gravarAlias(db, desc, sku_id, 'llm', conf);
  return { sku_id, via, score: Math.round(score * 100) / 100, confianca: conf, canonical: c };
}

// Resolve o sku_id de todos os itens (ainda sem SKU) de UMA fatura. Corre FORA
// de qualquer transação — faz chamadas ao LLM (lentas) — e é best-effort: usa-se
// na ingestão para já gravar o produto canónico; o script de lote é a rede de
// segurança para o que falhar. Duas fases: os nomes novos perguntam-se ao LLM em LOTES (as regras do pedido
// pagam-se uma vez por lote e não por nome) e em PARALELO; a DECISÃO (procurar/criar SKU) continua sequencial de
// propósito — em corrida, duas descrições novas do mesmo produto criavam SKUs duplicados.
const PARALELO_LLM = 6;
const NOMES_POR_LOTE = 12; // com 25 poupa pouco mais e a resposta demora o dobro (medido 2026-12-22)
async function emParalelo(lista, fn) {
  const fila = [...lista];
  await Promise.all(Array.from({ length: Math.min(PARALELO_LLM, fila.length) }, async () => { while (fila.length) await fn(fila.shift()); }));
}
async function prepararNomesNovos(db, descricoes, opts) {
  const feitos = new Map(); // descrição LIMPA → preparado (duas linhas do mesmo produto = 1 pergunta)
  const chave = (d) => { const r = String(d || '').trim(); return limparDescricao(r) || r; };
  const limpas = [...new Set(descricoes.map(chave))];
  if (!limpas.length) return () => undefined;
  const [al] = await db.query('SELECT descricao_original FROM sku_alias WHERE descricao_original IN (?)', [limpas]);
  const ja = new Set(al.map((a) => normalizarNome(a.descricao_original)));
  const porFazer = new Map();
  for (const d of descricoes) {
    const k = chave(d);
    if (!ja.has(normalizarNome(k)) && !porFazer.has(k)) porFazer.set(k, String(d).trim());
  }
  const { reconhecer = reconhecerNaCasa, cadeia, canonicalizar = canonicalizarLLM, pesados = new Set() } = opts;
  const aPeso = (k) => pesados.has(k);
  // quem traz o seu `canonicalizar` (testes) e não traz lote continua a ser perguntado nome a nome
  const lote = opts.canonicalizarLote || (opts.canonicalizar ? null : canonicalizarLoteLLM);
  const indice = reconhecer && porFazer.size ? await carregarIndice(db) : null;
  if (indice) for (const k of porFazer.keys()) if (reconhecerSemTamanho(indice, k)) porFazer.delete(k);
  const nomes = [];
  // falhou em qualquer passo → sem preparado: resolverSku volta a perguntar, sozinho, na fase sequencial
  await emParalelo(porFazer, async ([k, raw]) => { try { nomes.push({ k, p: await recolherPistas(db, raw, cadeia) }); } catch { /* ver acima */ } });
  if (lote && nomes.length > 1) {
    const lotes = Array.from({ length: Math.ceil(nomes.length / NOMES_POR_LOTE) }, (_, i) => nomes.slice(i * NOMES_POR_LOTE, (i + 1) * NOMES_POR_LOTE));
    await emParalelo(lotes, async (l) => {
      try {
        const cs = await lote(l.map(({ k, p }) => ({ descricao: p.desc, pistaCatalogo: p.pistaCatalogo, marcaDetetada: p.marcaDet?.marca, aPeso: aPeso(k) })), { cadeia });
        l.forEach((n, i) => { n.c = cs[i]; });
      } catch (e) { console.warn('[matcher] lote de nomes falhou, pergunta um a um:', e.message); }
    });
  }
  await emParalelo(nomes, async ({ k, p, c }) => {
    try {
      const pronto = fecharCanonico(c || await canonicalizar(p.desc, { cadeia, pistaCatalogo: p.pistaCatalogo, marcaDetetada: p.marcaDet?.marca, aPeso: aPeso(k) }), p);
      if (indice && pronto.c) pronto.casa = await reconhecer({ indice, desc: k, cadeia, nomeCanonico: pronto.c.nome_canonico }).catch(() => null);
      feitos.set(k, pronto);
    } catch { /* ver acima */ }
  });
  return (d) => feitos.get(chave(d));
}

// O mesmo nome impresso em dois produtos da loja: o preço diz qual é (tamanhosLoja.js). Antes dos outros, linha a linha.
async function separarPeloPreco(db, faturaId, opts) {
  if (!temNomePeloPreco(opts.cadeia)) return;
  const [linhas] = await db.query(
    'SELECT id, descricao_original, preco_liquido / GREATEST(quantidade, 1) AS emb FROM item WHERE fatura_id = ? AND sku_id IS NULL AND is_non_product = FALSE', [faturaId]);
  for (const l of linhas) {
    const nome = nomePeloPreco({ cadeia: opts.cadeia, descricao: l.descricao_original, precoEmbalagem: Number(l.emb) });
    if (!nome) continue;
    const r = await resolverSku(db, nome, opts).catch(() => null);
    if (r?.sku_id) await db.query('UPDATE item SET sku_id = ? WHERE id = ?', [r.sku_id, l.id]);
  }
}

export async function normalizarItensFatura(db, faturaId, opts = {}) {
  await separarPeloPreco(db, faturaId, opts);
  const [rows] = await db.query(
    `SELECT descricao_original, MAX(linha_peso REGEXP '[0-9] *kg *x *[0-9]') AS peso FROM item
      WHERE fatura_id = ? AND sku_id IS NULL AND is_non_product = FALSE GROUP BY descricao_original`,
    [faturaId],
  );
  const cont = { novo: 0, match: 0, 'match-llm': 0, alias: 0, revisao: 0, erro: 0 };
  // "AMEIXA" com "0,532 kg x 2,99" é fruta; só pelo nome a IA respondeu "Sumo de Ameixa" (2026-12-22)
  const pesados = new Set(rows.filter((r) => Number(r.peso)).map((r) => limparDescricao(r.descricao_original.trim()) || r.descricao_original.trim()));
  const preparado = await prepararNomesNovos(db, rows.map((r) => r.descricao_original), { ...opts, pesados })
    .catch(() => () => undefined);
  for (const { descricao_original, peso } of rows) {
    try {
      const r = await resolverSku(db, descricao_original, { ...opts, preparado: preparado(descricao_original), aPeso: Boolean(Number(peso)) });
      if (r.sku_id) {
        await db.query(
          'UPDATE item SET sku_id = ? WHERE fatura_id = ? AND descricao_original = ? AND sku_id IS NULL',
          [r.sku_id, faturaId, descricao_original],
        );
      }
      cont[r.via] = (cont[r.via] || 0) + 1;
    } catch {
      cont.erro++;
    }
  }
  return cont;
}

// Linhas que ficaram sem produto (a IA falhou ou não teve certeza na altura): voltar a tentar. Antes só se
// tentava à entrada do talão, e uma falha de minutos deixava as linhas sem produto para sempre (talão Aldi
// de 2026-10-25: 7 linhas). Só talões recentes e já acabados de processar.
export async function repescarSemProduto(db, { dias = 7, ...opts } = {}) {
  const [fs] = await db.query(
    `SELECT DISTINCT f.id, l.cadeia FROM item i JOIN fatura f ON f.id = i.fatura_id JOIN loja l ON l.id = f.loja_id
      WHERE i.sku_id IS NULL AND i.is_non_product = 0
        AND f.criado_em BETWEEN NOW() - INTERVAL ? DAY AND NOW() - INTERVAL 1 HOUR`, [dias]);
  let ligadas = 0;
  for (const f of fs) {
    const r = await normalizarItensFatura(db, f.id, { ...opts, cadeia: f.cadeia });
    const n = r.novo + r.match + r['match-llm'] + r.alias;
    if (n) { ligadas += n; await recomputarPpbFatura(db, f.id); }
  }
  return ligadas;
}

// Funde o SKU `de` no SKU `para`: move TUDO o que aponta para ele e apaga-o. Fonte ÚNICA da fusão
// (botão do /admin e fusão automática). O chamador abre a transação.
export async function fundirSku(conn, de, para) {
  // unidades diferentes (€/un → SKU a €/kg): os itens movidos recalculam-se pela unidade que fica,
  // e o que foi inferido na unidade antiga deixa de valer (senão ficava congelado)
  const [us] = await conn.query('SELECT DISTINCT unidade_base FROM sku_normalizado WHERE id IN (?, ?)', [de, para]);
  const mudaUnidade = us.length > 1;
  if (mudaUnidade) await conn.query('UPDATE item SET ppb_inferido = 0 WHERE sku_id = ?', [de]);
  const [up] = await conn.query('UPDATE item SET sku_id = ? WHERE sku_id = ?', [para, de]);
  // descricao_original é única no alias → repontar não gera conflito de chave.
  // PRESERVA os nomes de talão (alias) ligando-os ao SKU que fica → matching futuro intacto.
  await conn.query("UPDATE sku_alias SET sku_id = ?, origem = 'manual', confianca = 100 WHERE sku_id = ?", [para, de]);
  // variantes de nome (por EAN/SKU) e fichas por EAN também acompanham o SKU.
  await conn.query('UPDATE produto_nome SET sku_id = ? WHERE sku_id = ?', [para, de]);
  await conn.query('UPDATE produto_ean SET sku_id = ? WHERE sku_id = ?', [para, de]);
  await conn.query('UPDATE historico_produto SET sku_id = ? WHERE sku_id = ?', [para, de]);
  // a despensa acompanha (uma linha por produto: se o que fica já lá está, a outra sai)
  await conn.query('UPDATE IGNORE despensa SET sku_id = ? WHERE sku_id = ?', [para, de]);
  await conn.query('DELETE FROM despensa WHERE sku_id = ?', [de]);
  await conn.query('DELETE FROM nome_sugestao WHERE sku_id = ?', [de]); // regenerável
  // produto_generico tem chave por sku_id: move se o destino não tiver, senão descarta o do 'de'.
  const [[temGen]] = await conn.query('SELECT 1 AS x FROM produto_generico WHERE sku_id = ? LIMIT 1', [para]);
  if (temGen) await conn.query('DELETE FROM produto_generico WHERE sku_id = ?', [de]);
  else await conn.query('UPDATE produto_generico SET sku_id = ? WHERE sku_id = ?', [para, de]);
  await conn.query('DELETE FROM sku_normalizado WHERE id = ?', [de]);
  if (mudaUnidade) await recomputarPpbSku(conn, para);
  return up.affectedRows;
}

// Corre `fn` numa transação; se já recebeu uma LIGAÇÃO (sem getConnection), a transação é do chamador.
async function emTransacao(db, fn) {
  if (typeof db.getConnection !== 'function') return fn(db);
  const conn = await db.getConnection();
  try {
    await conn.beginTransaction();
    const r = await fn(conn);
    await conn.commit();
    return r;
  } catch (e) { await conn.rollback(); throw e; } finally { conn.release(); }
}

// Funde SKUs com nome canónico IDÊNTICO (normalizado) num só (mantém o mais
// usado), movendo itens e aliases. `soNomesRaw` (opcional) limita aos nomes
// dados — usado na ingestão para juntar só os da nota nova; sem ele, varre tudo
// (botão "auto-merge" do /admin). Devolve { grupos, removidos }.
export async function mergeNomesIdenticos(db, soNomesRaw) {
  const filtro = soNomesRaw ? new Set([...soNomesRaw].map((x) => normalizarNome(x)).filter(Boolean)) : null;
  const [skus] = await db.query(
    'SELECT s.id, s.nome_canonico, s.unidade_base, COUNT(i.id) AS n FROM sku_normalizado s LEFT JOIN item i ON i.sku_id = s.id GROUP BY s.id',
  );
  const grupos = new Map();
  for (const s of skus) {
    const k = normalizarNome(s.nome_canonico);
    if (!k || (filtro && !filtro.has(k))) continue;
    (grupos.get(k) || grupos.set(k, []).get(k)).push(s);
  }
  let removidos = 0;
  let nGrupos = 0;
  for (const arr of grupos.values()) {
    if (arr.length < 2) continue;
    arr.sort((a, b) => b.n - a.n);
    const para = arr[0].id;
    for (let i = 1; i < arr.length; i++) {
      await emTransacao(db, (c) => fundirSku(c, arr[i].id, para));
      removidos++;
    }
    nGrupos++;
  }
  return { grupos: nGrupos, removidos };
}

// Apaga SKUs SEM itens e SEM alias manual — órfãos do "drift" de descrição no
// reprocesso (a re-extração muda ligeiramente o texto → re-canonicaliza para
// outro SKU e deixa o antigo vazio). NUNCA apaga SKUs com alias `manual`
// nem os que estão na despensa
// (curadoria do operador), mesmo que estejam a zero. Devolve { removidos }.
export async function limparSkusOrfaos(db) {
  const [orf] = await db.query(
    `SELECT s.id FROM sku_normalizado s
      WHERE NOT EXISTS (SELECT 1 FROM item i WHERE i.sku_id = s.id)
        AND NOT EXISTS (SELECT 1 FROM despensa d WHERE d.sku_id = s.id)
        AND NOT EXISTS (SELECT 1 FROM sku_alias a WHERE a.sku_id = s.id AND a.origem = 'manual')`,
  );
  if (!orf.length) return { removidos: 0 };
  const ids = orf.map((r) => r.id);
  const ph = ids.map(() => '?').join(',');
  await db.query(`DELETE FROM sku_alias WHERE sku_id IN (${ph})`, ids);
  await db.query(`UPDATE produto_ean SET sku_id = NULL WHERE sku_id IN (${ph})`, ids);
  await db.query(`UPDATE produto_nome SET sku_id = NULL WHERE sku_id IN (${ph})`, ids);
  await db.query(`DELETE FROM produto_generico WHERE sku_id IN (${ph})`, ids);
  await db.query(`DELETE FROM sku_normalizado WHERE id IN (${ph})`, ids);
  return { removidos: ids.length };
}
