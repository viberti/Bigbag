// "O que falta?" (2026-12-23): montar a lista tocando. Primeiro o que já deve estar acabando (ritmo de compra), depois o que a casa mais
// compra, por seção do mercado (dono, 2026-12-23) e em cada seção o mais comprado à frente, no fim o que está na lista e não é habitual. A ordem não depende do que está marcado: um quadro nunca foge do dedo.
// Puro, testado em backend/test/montarLista.test.mjs.
import { NOME_GERAL, grupoGeral, pedidoGeral, secaoGeral } from '../../../backend/src/normaliza/gruposLista.js';
import { grupoDeNome, normAlfa } from '../../../backend/src/normaliza/categoria.js';
import { agruparSec } from '../listaFormato.js';
export const MAX_HABITUAIS = 120; // quem decide é a frequência (ritmoCompra.js); isto é só um teto de segurança

// A seção do quadro sai SÓ do nome: não muda quando o servidor responde, senão o quadro mudava de sítio depois do toque.
// Nomes curtos que o vocabulário geral não conhece. Revisão: dono, 2026-12-23.
const SECAO_DO_NOME = [['lacticinios', /\b(parmesao|parmigiano|grana padano|creme fraiche|achocolatado|kefir)\b/], ['higiene', /\b(dental|dentario|interdental)\b/], ['padaria', /\btacos?\b/]];
export function secaoDoQuadro(nome) {
  const g = grupoGeral(nome); if (g) return secaoGeral(g);
  const s = grupoDeNome(nome); if (s !== 'outros') return s;
  const n = normAlfa(nome); return SECAO_DO_NOME.find(([, re]) => re.test(n))?.[0] || s;
}

const porSecao = (quadros) => { const secoes = agruparSec(quadros); return { id: 'mais', secoes, produtos: secoes.flatMap((s) => s.itens) }; };

export function gruposParaMontar({ sugestoes = [], habituais = [], itens = [], chave: chaveDe }) {
  // "Alcatra", "Bife" e "Carne" são o mesmo quadro, "Carne"; o mesmo para "Fruta" (gruposLista.js). Os dois aparecem sempre que há habituais.
  const chave = (n) => { const g = grupoGeral(n); return g ? `g:${g}` : chaveDe(n); };
  const naLista = new Map();
  for (const it of itens) { const k = chave(it.nome); if (!naLista.has(k)) naLista.set(k, []); naLista.get(k).push(it); }
  const vistos = new Set();
  const quadro = (nome, quantidade) => {
    const k = chave(nome);
    if (!k || vistos.has(k)) return null;
    vistos.add(k);
    const seus = naLista.get(k) || [];
    const geral = grupoGeral(nome);
    // com a maçã no carrinho ainda se pode pedir fruta: só fica fechado se foi o próprio "Fruta" que se apanhou
    if (geral) return { chave: k, geral, grupo: secaoGeral(geral), nome: NOME_GERAL[geral], quantidade: 1, ativos: seus.filter((x) => x.estado !== 'carrinho'), noCarrinho: seus.length > 0 && seus.every((x) => x.estado === 'carrinho' && pedidoGeral(x.nome)) };
    return { chave: k, nome, grupo: secaoDoQuadro(nome), quantidade: quantidade || 1, ativos: seus.filter((x) => x.estado !== 'carrinho'), noCarrinho: seus.some((x) => x.estado === 'carrinho') };
  };
  const acabando = sugestoes.map((s) => quadro(s.nome, s.quantidade)).filter(Boolean);
  const mais = (habituais.length ? [...habituais, ...Object.values(NOME_GERAL).map((produto) => ({ produto }))] : [])
    .sort((a, b) => !!grupoGeral(b.produto) - !!grupoGeral(a.produto)).map((h) => quadro(h.produto)).filter(Boolean).slice(0, MAX_HABITUAIS);
  for (const k of [...vistos]) if (!acabando.some((x) => x.chave === k) && !mais.some((x) => x.chave === k)) vistos.delete(k); // cortados pelo limite
  const outros = itens.filter((it) => it.estado !== 'carrinho').map((it) => quadro(it.nome, it.quantidade)).filter(Boolean);
  return [['acabando', acabando], ['mais', mais], ['outros', outros]].filter(([, xs]) => xs.length).map(([id, produtos]) => (id === 'mais' ? porSecao(produtos) : { id, produtos }));
}
