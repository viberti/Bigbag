// Reconhecer um nome de talão entre os PRODUTOS QUE A CASA JÁ TEM, antes de criar um novo.
// O sku_normalizado é brand-free por decisão (Normalizacao.md §1), mas o matcher procurava só na
// mesma marca+unidade e a IA nunca via os produtos existentes → duplicados.
//   1) mesmo nome, só muda tamanho/pontuação → o mesmo produto, sem IA (reconhecerSemTamanho)
//   2) candidatos por semelhança de texto com TODOS os nomes já ligados a cada produto (candidatosDaCasa)
//   3) a IA escolhe um candidato ou diz "nenhum"; na dúvida, 2.ª opinião (reconhecerNaCasa)
// Limiares medidos em scripts/avaliar_reconhecimento.mjs — revisto 2026-12-20, dono: Gustavo.
import { chatCompletion } from '../openrouter.js';
import { config } from '../config.js';
import { compararFacetas } from './facetas.js';
import { normalizarNome } from './similaridade.js';
import { mesmoDetalhe } from './detalheCompra.js';

export const REGRAS = { candidatos: 12, minimo: 0.2, exemplos: 4, razaoTamanho: 1.5 };

const TAMANHO = /(?:(\d+)\s*x\s*)?(\d+(?:[.,]\d+)?)\s*(kg|grs?|g|lt|l|cl|ml|un(?:id?|d|i)?|dz)\b/g;
const base = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
export const semTamanho = (s) => base(s).replace(TAMANHO, ' ').replace(/[^a-z0-9%]+/g, ' ').trim();
const FATOR = { kg: ['p', 1000], g: ['p', 1], gr: ['p', 1], grs: ['p', 1], l: ['v', 1000], lt: ['v', 1000], cl: ['v', 10], ml: ['v', 1], dz: ['n', 12] };
export function tamanhoDe(s) {
  const m = [...base(s).matchAll(TAMANHO)][0];
  if (!m) return null;
  const [tipo, f] = FATOR[m[3]] || ['n', 1];
  return { tipo, v: (Number(m[1]) || 1) * Number(m[2].replace(',', '.')) * f };
}
// Feijão 500 g (seco) ≠ feijão 260 g (cozido): tamanhos conhecidos e muito diferentes → decide a IA.
const tamanhoProximo = (a, b) => !a || !b || (a.tipo === b.tipo && Math.max(a.v, b.v) / Math.min(a.v, b.v) <= REGRAS.razaoTamanho);

const trigramas = (s) => {
  const r = new Set();
  for (const t of s.split(' ')) { const x = `^${t}$`; for (let i = 0; i + 3 <= x.length; i++) r.add(x.slice(i, i + 3)); }
  return r;
};

// nomes: [{ sku_id, nome_canonico, descricao }] — descricao = nome de talão já ligado (null = só o canónico)
export function indiceDaCasa(nomes) {
  const docs = []; const skus = new Map(); const porChave = new Map();
  for (const n of nomes) {
    if (!skus.has(n.sku_id)) {
      skus.set(n.sku_id, { id: n.sku_id, nome: n.nome_canonico });
      docs.push({ sku: n.sku_id, texto: null, t: trigramas(semTamanho(n.nome_canonico)) });
    }
    if (!n.descricao) continue;
    const k = semTamanho(n.descricao);
    docs.push({ sku: n.sku_id, texto: n.descricao, t: trigramas(k) });
    if (k) (porChave.get(k) || porChave.set(k, []).get(k)).push({ sku: n.sku_id, tam: tamanhoDe(n.descricao) });
  }
  const df = new Map();
  for (const d of docs) for (const x of d.t) df.set(x, (df.get(x) || 0) + 1);
  const peso = (x) => Math.log(1 + docs.length / (df.get(x) || 0.5)) ** 2;
  for (const d of docs) d.n = Math.sqrt([...d.t].reduce((a, x) => a + peso(x), 0));
  return { docs, skus, porChave, peso };
}

export function reconhecerSemTamanho(indice, desc) {
  const iguais = indice.porChave.get(semTamanho(desc));
  if (!iguais || new Set(iguais.map((i) => i.sku)).size !== 1) return null; // a casa já os separou → não adivinhar
  const tam = tamanhoDe(desc);
  return iguais.some((i) => tamanhoProximo(tam, i.tam)) ? iguais[0].sku : null;
}

export function candidatosDaCasa(indice, desc, nomeCanonico = '') {
  const melhor = new Map();
  for (const texto of new Set([semTamanho(desc), semTamanho(nomeCanonico)])) {
    const q = trigramas(texto);
    if (!q.size) continue;
    const nq = Math.sqrt([...q].reduce((a, x) => a + indice.peso(x), 0));
    for (const d of indice.docs) {
      let s = 0;
      for (const x of q) if (d.t.has(x)) s += indice.peso(x);
      s /= nq * d.n || 1;
      if (s < REGRAS.minimo) continue;
      const m = melhor.get(d.sku) || melhor.set(d.sku, { score: 0, ex: new Map() }).get(d.sku);
      m.score = Math.max(m.score, s);
      if (d.texto) m.ex.set(d.texto, Math.max(m.ex.get(d.texto) || 0, s));
    }
  }
  return [...melhor].map(([id, m]) => ({
    id, nome: indice.skus.get(id).nome, score: m.score,
    exemplos: [...m.ex].sort((a, b) => b[1] - a[1]).slice(0, REGRAS.exemplos).map(([t]) => t),
  })).filter((c) => compararFacetas(`${desc} ${nomeCanonico}`, c.nome) !== 'conflito' && mesmoDetalhe(desc, c.nome))
    .sort((a, b) => b.score - a.score).slice(0, REGRAS.candidatos);
}

// O rótulo da lista é a posição (1..n), não o id: a IA não pode devolver um produto que não viu.
export async function escolherDaCasa({ desc, cadeia, nomeCanonico, candidatos }, { model, timeoutMs, esforco, contexto = 'escolher_produto' } = {}) {
  if (!candidatos.length) return null;
  const lista = candidatos.map((c, i) => `${i + 1}. ${c.nome}${c.exemplos.length ? ` — no talão: ${c.exemplos.join(' · ')}` : ''}`).join('\n');
  const txt = await chatCompletion({
    model, timeoutMs, esforco, maxTokens: 1000, responseFormat: { type: 'json_object' }, contexto,
    messages: [{ role: 'user', content: `Uma família agrupa as compras por TIPO de produto, para comparar preços entre marcas, lojas e tamanhos.
Linha nova do talão${cadeia ? ` (${cadeia})` : ''}: "${desc}"${nomeCanonico ? `\nLeitura provável (pode estar errada): ${nomeCanonico}` : ''}

Produtos que a família já tem, com exemplos de como aparecem nos talões:
${lista}

Qual deles é o MESMO tipo de produto?
- Marca, loja, tamanho da embalagem e abreviaturas NÃO separam produtos.
- Separam: outro alimento ou corte, outro sabor, outro teor de gordura, com/sem lactose, açúcar ou sal, light, proteína, biológico, outro preparo (fresco, congelado, cozido, em conserva, fumado, fatiado, moído, cápsulas), outra classe de ovo, outro número de folhas do papel, outra % de cacau, outra variedade indicada no nome.
- Um produto genérico da lista só serve se a linha não disser uma variedade que a lista não cobre.
- Na dúvida, 0: juntar dois produtos diferentes é pior do que criar um a mais.
Responda SÓ o JSON, sem explicação: {"n": número da lista, ou 0 se nenhum}` }],
  });
  const n = Number(/"n"\s*:\s*"?(\d+)/.exec(txt)?.[1]);
  if (!Number.isInteger(n)) throw new Error('escolha sem número');
  return candidatos[n - 1]?.id ?? null;
}

export async function carregarIndice(db) {
  const [r] = await db.query('SELECT k.id AS sku_id, k.nome_canonico, a.descricao_original AS descricao FROM sku_normalizado k LEFT JOIN sku_alias a ON a.sku_id = k.id');
  return indiceDaCasa(r);
}

// Decisão completa. → { sku_id, confianca } · { sku_id: null } = nenhum serve, é produto novo · LANÇA se a IA falhar.
// O modelo barato acha o produto mas junta demais quando ele é mesmo novo; por isso, se escolher um nome
// DIFERENTE do que leu, um modelo de outra família responde à mesma pergunta, sem saber da 1.ª resposta.
export async function reconhecerNaCasa({ indice, desc, cadeia, nomeCanonico }, { escolher = escolherDaCasa, model, modelConfirma = config.openrouter.modelConfirma, esforcoConfirma = config.openrouter.esforcoConfirma } = {}) {
  const candidatos = candidatosDaCasa(indice, desc, nomeCanonico);
  const chave = candidatos.map((c) => c.id).sort((a, b) => a - b).join(',');
  if (!candidatos.length) return { sku_id: null, chave };
  const pergunta = { desc, cadeia, nomeCanonico, candidatos };
  const sku_id = await escolher(pergunta, { model });
  if (!sku_id) return { sku_id: null, chave };
  if (normalizarNome(indice.skus.get(sku_id).nome) === normalizarNome(nomeCanonico)) return { sku_id, confianca: 90, chave };
  const segundo = await escolher(pergunta, { model: modelConfirma, esforco: esforcoConfirma, timeoutMs: 30000 });
  return segundo === sku_id ? { sku_id, confianca: 80, chave } : { sku_id: null, chave };
}
