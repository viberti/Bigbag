// SIMULADOR da app "Lista": mostra, linha a linha, como produtos REAIS da casa aparecem
// no ecrã — sem gravar nada na lista. Fontes de entrada (como um utilizador as usaria):
//   hab  = produtos habituais (o que a casa compra)        → chips "talvez precise de"
//   esc  = texto ESCRITO tal e qual (Enter sem escolher)
//   ac1  = 1.ª sugestão do autocomplete para esse texto     (o toque mais provável)
// Passa tudo por resolverItensLista (o MESMO do GET /api/lista) e pelas funções de
// apresentação da app (listaFormato.js / produtoDisplay.js). Saída: TSV legível.
// Uso: sudo -u dev node --env-file=.env scripts/simular_lista.mjs [--json] > /tmp/sim.tsv
import { juntarSugestoes } from '../src/sugestoesCasa.js';
import { semDetalheNaLista } from '../src/nomeGeral.js';
import { getPool, closePool } from '../src/db.js';
import { resolverItensLista, generalizar } from '../src/routes/lista.js';
import { produtos_habituais } from '../src/queries.js';
import { paraTalao } from '../src/normaliza/nomesBr.js';
import { normAlfa, singularizar } from '../src/normaliza/categoria.js';
import { secDe, fmtTamanho, precoLista, qtdTxt } from '../../frontend/src/listaFormato.js';
import { limparMarca, nomeTalao } from '../../frontend/src/produtoDisplay.js';

// o que se costuma ESCREVER numa lista de mercado (PT), incl. o caso relatado
const ESCRITOS = [
  'carne picada bovina', 'carne picada', 'frango', 'peito de frango', 'bife de peru', 'febras de porco', 'salsichas',
  'fiambre', 'presunto', 'chouriço', 'bacalhau', 'salmão', 'pescada', 'atum', 'sardinhas',
  'leite', 'leite meio gordo', 'iogurte natural', 'iogurtes', 'queijo', 'queijo fresco', 'manteiga', 'natas', 'ovos', 'ovos m',
  'pão', 'pão de forma', 'broa', 'tostas',
  'banana', 'bananas', 'maçã', 'laranjas', 'limão', 'tomate', 'tomate cherry', 'alface', 'cebola', 'alho', 'batata', 'cenoura', 'brócolos', 'pepino', 'abacate', 'morangos', 'uvas',
  'arroz', 'massa', 'esparguete', 'feijão', 'grão', 'azeite', 'óleo', 'sal', 'açúcar', 'farinha', 'café', 'chá', 'cereais', 'aveia', 'bolachas', 'chocolate',
  'água', 'sumo de laranja', 'cerveja', 'vinho tinto',
  'café em cápsulas', 'café descafeinado', 'café descafeinado em cápsulas', 'café solúvel descafeinado', 'papel higiénico', 'detergente da loiça', 'detergente roupa', 'lixívia', 'sacos do lixo', 'pasta de dentes', 'champô', 'guardanapos', 'rolo de cozinha',
  'creme de leite', 'carne moída', 'abobrinha', 'muçarela', 'xampu', 'água sanitária', 'papel toalha', 'sorvete',
  'congelados', 'pizza', 'gelado', 'ervilhas congeladas',
];

const pool = getPool();
const entradas = [];
const hab = await generalizar(pool, await produtos_habituais(pool, { min_idas: 2 }), 'produto'); // mais largo do que /api/lista/habituais (que só traz o frequente)
for (const h of hab.slice(0, 40)) entradas.push({ fonte: 'hab', digitado: h.produto, nome: h.produto });

// autocomplete: a mesma query da rota (sem HTTP)
async function autocomplete(q) {
  const limpa = (t) => t.replace(/[^a-z0-9áàâãéêíóôõúüç]/gi, '');
  const toks = paraTalao(q).toLowerCase().split(/\s+/).map(limpa).filter(Boolean).slice(0, 6);
  if (!toks.length) return [];
  // última palavra: PREFIXO como escrita OU a forma SINGULAR como palavra inteira ('cereais' → +(cereais* cereal)
  // apanha o genérico 'Cereal'; inteira e não prefixo p/ 'maçãs'→'maca' não trazer 'macarrão')
  const singular = (t) => singularizar(normAlfa(t));
  const bool = toks.map((t, i) => (i < toks.length - 1 ? `+${t}` : (singular(t) && singular(t) !== normAlfa(t) ? `+(${t}* ${singular(t)})` : `+${t}*`))).join(' ');
  const last = toks[toks.length - 1];
  const [rows] = await pool.query(
    `SELECT generico, nome, marca, tamanho, ean,
            ( (nome REGEXP ?)*100 + (LOWER(nome) LIKE CONCAT(?, '%'))*40 + generico*1000 + (product_type='food')*30 + LEAST(popularidade, 50) + (LOWER(nome) = ? OR LOWER(nome) = ?)*300 - LEAST(CHAR_LENGTH(nome), 60) ) AS score
       FROM produto_busca WHERE MATCH(nome, marca) AGAINST(? IN BOOLEAN MODE) AND (generico = 1 OR popularidade > 0)
      ORDER BY score DESC, MATCH(nome, marca) AGAINST(? IN BOOLEAN MODE) DESC LIMIT 8`,
    [`\\b${last}\\b`, last, q.toLowerCase().trim(), normAlfa(q).split(' ').map(singularizar).join(' '), bool, bool]);
  return juntarSugestoes([], rows.map((r) => (r.generico ? { ...r, nome: semDetalheNaLista(r.nome) } : r)));
}
for (const q of ESCRITOS) {
  entradas.push({ fonte: 'esc', digitado: q, nome: q.charAt(0).toUpperCase() + q.slice(1) });
  const ac = await autocomplete(q);
  if (ac[0]) entradas.push({ fonte: 'ac1', digitado: q, nome: ac[0].nome, ean: ac[0].ean || null, ac: ac.slice(0, 4).map((x) => (x.generico ? '*' : '') + x.nome).join(' | ') });
}

const itens = entradas.map((e, i) => ({ id: -(i + 1), nome: e.nome, ean: e.ean || null, quantidade: 1, estado: 'ativo', categoria: null }));
// --mercado=Continente: a lista feita para esse mercado. Confere que nada vem de outro.
const mercado = process.argv.find((a) => a.startsWith('--mercado='))?.slice(10) || null;
await resolverItensLista(pool, itens, mercado, { soMercado: !!mercado });
if (mercado) {
  const fora = itens.filter((i) => (i.melhor_loja && i.melhor_loja !== mercado && !i.preco_outro) || (i.promo && i.promo.loja !== mercado) || (!i.preco_outro && i.preco_ref_loja && i.preco_ref_loja !== mercado.toLowerCase().replace(/ /g, '')));
  const la = itens.filter((i) => i.la), com = itens.filter((i) => i.melhor_preco != null || i.preco_ref != null);
  console.error(`${mercado}: ${itens.length} linhas, ${la.length} já compradas lá, ${com.length} com preço (${itens.filter((i) => i.preco_outro).length} de outro mercado), ${itens.filter((i) => i.promo).length} com promoção, ${fora.length} com dados de OUTRO mercado`);
  for (const i of fora) console.error('  ', i.nome, i.melhor_loja, i.promo?.loja, i.preco_ref_loja);
}

const linhas = itens.map((it, i) => {
  const e = entradas[i];
  const sub = [it.marca && limparMarca(it.marca), fmtTamanho(it.tamanho), precoLista(it)].filter(Boolean).join(' · ');
  return {
    fonte: e.fonte, digitado: e.digitado, seccao: secDe(it), nome: nomeTalao(it.nome), sub, qtd: qtdTxt(it),
    grupo: it.grupo, marca: it.marca, unidade: it.unidade, qtd_medida: it.qtd_medida, melhor: it.melhor_preco, ub: it.unidade_base,
    pago: it.preco_pago, mercado: it.preco_mercado, ref: it.preco_ref, ref_tipo: it.preco_ref_tipo, outro: it.preco_outro || '', la: it.la ? `${it.la.vezes}x ${it.la.data} ${it.la.nome} · ${it.la.marca || ''} · ${it.la.tamanho || ''}${it.la.pago ? ` pago ${it.la.pago}` : ''}` : it.la === null ? '-' : '', hab: it.qtd_habitual, var: it.variantes_n, promo: it.promo ? `${it.promo.loja}: ${it.promo.marca || ''} ${it.promo.nome} ${it.promo.tamanho || ''} ${it.promo.preco} (antes ${it.promo.antes}) ${it.promo.condicao || ''} ${it.promo.de}..${it.promo.ate}` : '', ac: e.ac || '',
  };
});
if (process.argv.includes('--json')) console.log(JSON.stringify(linhas, null, 1));
else {
  const cols = Object.keys(linhas[0]);
  console.log(cols.join('\t'));
  for (const l of linhas) console.log(cols.map((c) => (l[c] == null ? '' : String(l[c]))).join('\t'));
}
await closePool();
process.exit(0);
