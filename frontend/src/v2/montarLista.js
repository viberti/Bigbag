// "O que falta?" (2026-12-23): montar a lista tocando. O que a casa compra com frequência, por seção do mercado
// (dono, 2026-12-23) e em cada seção o mais comprado à frente, com estrela. O que se toca SOBE para a lista, que está em cima
// na mesma tela; o lugar fica vazio até sair da tela, para nenhum quadro fugir do dedo. O que já estava na lista ao abrir (`jaEstavam`) nem aparece.
// Puro, testado em backend/test/montarLista.test.mjs.
import { NOME_GERAL, grupoGeral, pedidoGeral, secaoGeral } from '../../../backend/src/normaliza/gruposLista.js';
import { grupoDeNome, normAlfa } from '../../../backend/src/normaliza/categoria.js';
import { agruparSec } from '../listaFormato.js';
export const MAX_HABITUAIS = 120; // quem decide é a frequência (ritmoCompra.js); isto é só um teto de segurança

// A seção do quadro sai SÓ do nome: não muda quando o servidor responde, senão o quadro mudava de sítio depois do toque.
// Nomes curtos que o vocabulário geral não conhece. Revisão: dono, 2026-12-23.
const SECAO_DO_NOME = [['lacticinios', /\b(parmesao|parmigiano|grana padano|creme fraiche|achocolatado|kefir)\b/], ['higiene', /\b(fio dental|dentario|interdental)\b/], ['padaria', /\btacos?\b/]];
export function secaoDoQuadro(nome) {
  const g = grupoGeral(nome); if (g) return secaoGeral(g);
  const s = grupoDeNome(nome); if (s !== 'outros') return s;
  const n = normAlfa(nome); return SECAO_DO_NOME.find(([, re]) => re.test(n))?.[0] || s;
}

// → { secoes: [{ s, itens }], produtos }. Uma coisa só (dono, 2026-12-24): já não há "deve estar acabando" à parte. Os MAIS_COMPRADOS levam
// a estrela (`estrela`); as sugestões só dizem quantos se levam de cada vez (6 leites).
export const MAIS_COMPRADOS = 15; // revisão: dono, 2026-12-24
export function gruposParaMontar({ sugestoes = [], habituais = [], itens = [], jaEstavam = new Set(), chave: chaveDe }) {
  if (!habituais.length) return { secoes: [], produtos: [] };
  // "Alcatra", "Bife" e "Carne" são o mesmo quadro, "Carne"; o mesmo para "Fruta" (gruposLista.js). Os dois aparecem sempre que há habituais.
  const chave = (n) => { const g = grupoGeral(n); return g ? `g:${g}` : chaveDe(n); };
  const naLista = new Map();
  for (const it of itens) { const k = chave(it.nome); if (!naLista.has(k)) naLista.set(k, []); naLista.get(k).push(it); }
  const quantos = new Map(sugestoes.map((s) => [chave(s.nome), s.quantidade]));
  const vezes = new Map(); // "Fruta" soma as suas frutas
  for (const h of habituais) { const k = chave(h.produto); vezes.set(k, (vezes.get(k) || 0) + (Number(h.vezes) || 0)); }
  const comEstrela = new Set([...vezes].filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]).slice(0, MAIS_COMPRADOS).map(([k]) => k));
  const vistos = new Set();
  const quadro = (nome) => {
    const k = chave(nome);
    if (!k || vistos.has(k)) return null;
    vistos.add(k);
    const seus = naLista.get(k) || [], geral = grupoGeral(nome), estrela = comEstrela.has(k);
    if (seus.some((x) => jaEstavam.has(x.id) && (x.estado !== 'carrinho' || !geral || pedidoGeral(x.nome)))) return null;
    // com a maçã no carrinho ainda se pode pedir fruta: só fica fechado se foi o próprio "Fruta" que se apanhou
    if (geral) return { chave: k, geral, estrela, grupo: secaoGeral(geral), nome: NOME_GERAL[geral], quantidade: 1, ativos: seus.filter((x) => x.estado !== 'carrinho'), noCarrinho: seus.length > 0 && seus.every((x) => x.estado === 'carrinho' && pedidoGeral(x.nome)) };
    return { chave: k, nome, estrela, grupo: secaoDoQuadro(nome), quantidade: quantos.get(k) || 1, ativos: seus.filter((x) => x.estado !== 'carrinho'), noCarrinho: seus.some((x) => x.estado === 'carrinho') };
  };
  const quadros = [...habituais, ...Object.values(NOME_GERAL).map((produto) => ({ produto }))]
    .sort((a, b) => !!grupoGeral(b.produto) - !!grupoGeral(a.produto)).map((h) => quadro(h.produto)).filter(Boolean).slice(0, MAX_HABITUAIS);
  const secoes = agruparSec(quadros);
  return { secoes, produtos: secoes.flatMap((s) => s.itens) };
}
