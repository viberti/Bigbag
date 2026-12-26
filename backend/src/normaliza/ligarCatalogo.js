// Ligar um nome de talão ao PRODUTO EXATO da loja online da mesma cadeia (código de barras).
//   1) ordena os produtos do catálogo por nome + PREÇO + tamanho;
//   2) só é "segura" a proposta com preço igual a um que o site já teve e bem à frente da 2.ª;
//   3) quem chama confirma com a IA, que vê os candidatos SEM saber qual a regra escolheu.
// O preço aqui decide QUAL produto é; nunca entra no histórico de preços (esse é só dos talões).
// Juízo em REGRAS — medido em scripts/ligar_catalogo.mjs --avaliar; revisto 2026-12-20, dono: Gustavo.
import { chatCompletion } from '../openrouter.js';
import { config } from '../config.js';
import { expandirAbreviaturas } from './abreviaturas.js';
import { compararFacetas } from './facetas.js';
import { tamanhoDe } from './produtosDaCasa.js';
import { mesmoDetalhe } from './detalheCompra.js';

export const REGRAS = { nomeMinimo: 0.4, nomeSeguro: 0.55, margemSegura: 0.1, candidatosIA: 8, precoIgual: 0.004, precoLinha: 0.4 };
// SKUs que nenhum script liga sozinho: leite enriquecido Continente, à espera do dono conferir a embalagem (2026-12-20)
export const NAO_LIGAR = new Set([1197]);
// Só cadeias com o catálogo da PRÓPRIA loja, com código de barras e preço; as outras, só depois de medidas.
export const FONTE_DA_CADEIA = { Continente: { fonte: 'continente', noTalao: /\bcnt\b|continente|\bcont\b/i, noCatalogo: /continente|mylabel/i } };

const STOP = new Set('de da do das dos com em e a o para sem un emb kg gr ml cl lt uni ao cnt'.split(' '));
const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const singular = (t) => (t.length > 4 ? t.replace(/(oes|aes)$/, 'ao').replace(/s$/, '') : t);
export const palavras = (s) => [...new Set(norm(s)
  .replace(/(\d+)\s*[x*]\s*\d+\s*(un|l|ml|g|gr)?/g, ' ').replace(/\d+([.,]\d+)?\s*(kg|grs?|g|lt|l|cl|ml|un|uni|dz|m)\b/g, ' ')
  .replace(/[^a-z0-9%]+/g, ' ').split(' ').filter((t) => t.length > 1 && !STOP.has(t) && !/^\d+$/.test(t)).map(singular))];
// O talão abrevia cortando ("CULIN" → culinária); o nome da loja raramente.
const casa = (a, b) => (a === b ? 1 : a.length >= 3 && b.startsWith(a) ? 0.85 : b.length >= 4 && a.startsWith(b) ? 0.8 : 0);

// linhas: [{ ean, nome, marca, preco, preco_por_base, unidade_base }] · historico: [{ ean, preco }]
export function indiceDoCatalogo(linhas, historico = [], regraCadeia = FONTE_DA_CADEIA.Continente) {
  const precos = new Map();
  const junta = (ean, preco) => { if (Number(preco) > 0) (precos.get(ean) || precos.set(ean, new Set()).get(ean)).add(Number(preco)); };
  for (const l of linhas) junta(l.ean, l.preco);
  for (const h of historico) junta(h.ean, h.preco);
  const produtos = [], idx = new Map();
  for (const l of linhas) {
    if (/^2/.test(l.ean)) continue; // código de balança: não é um produto embalado
    // preço por unidade igual ao preço, sem ser kg/L = a loja não disse o tamanho
    const temBase = l.preco > 0 && l.preco_por_base > 0 && (/^(kg|l)$/i.test(l.unidade_base || '') || Math.abs(l.preco - l.preco_por_base) > 0.001);
    const p = { ean: l.ean, nome: l.nome, marca: l.marca, t: palavras(l.nome), propria: regraCadeia.noCatalogo.test(`${l.nome} ${l.marca || ''}`),
      precos: [...(precos.get(l.ean) || [])], tamanho: temBase ? l.preco / l.preco_por_base : null };
    for (const t of p.t) (idx.get(t) || idx.set(t, []).get(t)).push(produtos.length);
    produtos.push(p);
  }
  const max = Math.log(produtos.length + 1);
  return { produtos, idx, vocab: [...idx.keys()], regraCadeia, peso: (t) => Math.min(8, max - Math.log((idx.get(t)?.length || 0) + 1)) };
}

const distPreco = (a, b) => Math.abs(Math.log(a / b));

// precos: os que o talão pode significar por embalagem (com e sem desconto, dividido pela quantidade).
export function candidatosDoCatalogo(ind, { desc, nome = '', precos = [] }) {
  const doTalao = new Set(palavras(expandirAbreviaturas(desc)));
  const q = [...new Set([...doTalao, ...palavras(nome)])].filter((t) => t !== 'continente');
  if (!q.length) return [];
  const propria = ind.regraCadeia.noTalao.test(desc);
  const acertos = new Map();
  for (const t of q) for (const v of ind.vocab) {
    const k = casa(t, v);
    if (k) for (const i of ind.idx.get(v)) { const m = acertos.get(i) || acertos.set(i, new Map()).get(i); m.set(t, Math.max(m.get(t) || 0, k)); }
  }
  const pq = (t) => ind.peso(t) * (doTalao.has(t) ? 1 : 0.5);
  const total = q.reduce((s, t) => s + pq(t), 0) || 1;
  const tam = tamanhoDe(desc);
  const out = [];
  for (const [i, m] of acertos) {
    const p = ind.produtos[i];
    let sNome = [...m].reduce((s, [t, k]) => s + pq(t) * k, 0) / total;
    if (sNome < REGRAS.nomeMinimo || compararFacetas(desc, p.nome) === 'conflito') continue;
    const aMais = p.t.filter((t) => t !== 'continente' && !q.some((z) => casa(z, t) || casa(t, z))).length;
    sNome += -0.04 * Math.min(aMais, 6) + (propria ? (p.propria ? 0.12 : -0.25) : p.propria ? -0.08 : 0);
    const d = Math.min(9, ...precos.flatMap((a) => p.precos.map((b) => distPreco(a, b))));
    const precoIgual = d < REGRAS.precoIgual;
    const sPreco = precoIgual ? 0.3 : d < 0.05 ? 0.14 : d < 0.2 ? 0.06 : d < 0.5 ? 0 : d < 0.9 ? -0.1 : -0.25;
    let sTam = 0, tamanhoIgual = null;
    if (tam && p.tamanho) {
      const r = distPreco(tam.tipo === 'n' ? tam.v : tam.v / 1000, p.tamanho);
      tamanhoIgual = r < 0.06;
      sTam = tamanhoIgual ? 0.2 : r < 0.2 ? -0.05 : -0.4;
    }
    out.push({ ean: p.ean, nome: p.nome, marca: p.marca, precos: p.precos, score: sNome + sPreco + sTam, sNome, precoIgual, tamanhoIgual });
  }
  return out.sort((a, b) => b.score - a.score);
}

// → { escolha, margem, gemeo, segura }. gemeo = outro código com o MESMO nome (embalagem diferente ou
// código trocado pela loja): o nome não os distingue, por isso nunca é seguro.
export function decidir(desc, cands) {
  const escolha = cands[0] || null;
  if (!escolha) return { escolha: null, margem: 0, gemeo: false, segura: false };
  const margem = escolha.score - (cands[1]?.score ?? 0);
  const gemeo = cands.some((c) => c !== escolha && norm(c.nome) === norm(escolha.nome));
  const boa = escolha.precoIgual && escolha.tamanhoIgual !== false && escolha.sNome > REGRAS.nomeSeguro && mesmoDetalhe(desc, escolha.nome);
  return { escolha, margem, gemeo, boa, segura: boa && !gemeo && margem >= REGRAS.margemSegura };
}

// A linha foi paga a um preço compatível com este produto? (o mesmo nome a metade ou ao dobro pode ser outra embalagem)
export const precoCompativel = (precosLinha, precosProduto) =>
  precosLinha.some((a) => precosProduto.some((b) => distPreco(a, b) < REGRAS.precoLinha));

// A IA escolhe às cegas: lista por ordem alfabética, sem dizer qual a regra preferiu. → ean | null · LANÇA se falhar.
export async function escolherNoCatalogo({ desc, cadeia, precos, cands }, { model = config.openrouter.modelConfirma, esforco = config.openrouter.esforcoConfirma } = {}) {
  const l = cands.slice(0, REGRAS.candidatosIA).sort((a, b) => a.nome.localeCompare(b.nome) || a.ean.localeCompare(b.ean));
  if (!l.length) return null;
  const eur = (v) => `${Number(v).toFixed(2).replace('.', ',')} €`;
  const txt = await chatCompletion({
    model, esforco, timeoutMs: 45000, maxTokens: 2000, responseFormat: { type: 'json_object' }, contexto: 'ligar_catalogo',
    messages: [{ role: 'user', content: `Linha de um talão do supermercado ${cadeia} (nome abreviado e às vezes com letras trocadas pela leitura): "${desc}"
Preço pago: ${[...new Set(precos)].map(eur).join(' ou ')}

Produtos da loja online do ${cadeia}, com os preços que já tiveram:
${l.map((c, i) => `${i + 1}. ${c.nome}${c.marca ? ` [marca: ${c.marca}]` : ''} — ${c.precos.map(eur).join(', ')}`).join('\n')}

Qual é EXATAMENTE o produto comprado?
- Têm de coincidir o produto, a marca, a variedade, o sabor, o teor de gordura ou açúcar e o preparo. "CNT" e "CONT" = marca Continente.
- O talão omite palavras; isso é normal. Mas se o nome do talão diz algo que o produto contraria, não é esse.
- Se uma outra opção da lista servir igualmente bem, ou se for fruta, legume, carne ou peixe a granel, responde 0.
- Na dúvida, 0: uma ligação errada é pior do que nenhuma.
Responda SÓ o JSON, sem explicação: {"n": número da lista, ou 0 se nenhum}` }],
  });
  const n = Number(/"n"\s*:\s*"?(\d+)/.exec(txt)?.[1]);
  if (!Number.isInteger(n)) throw new Error('escolha sem número');
  return l[n - 1]?.ean ?? null;
}

// Preços por embalagem que uma linha pode significar.
export function precosDaLinha({ desc, quantidade, preco_liquido, preco_unitario, desconto_direto }) {
  const n = Math.max(Number(quantidade) || 1, 1), liq = Number(preco_liquido), uni = Number(preco_unitario);
  const v = [liq / n, (liq + Math.abs(Number(desconto_direto) || 0)) / n, uni, uni / n];
  const pack = /\b(\d{1,2})\s*[*x]\s*1?\s*l\b/i.exec(desc || ''); // "6*1L": o site mostra o preço de 1 L
  if (pack) v.push(...v.map((x) => x / Number(pack[1])));
  return [...new Set(v.filter((x) => x > 0).map((x) => Math.round(x * 100) / 100))];
}
