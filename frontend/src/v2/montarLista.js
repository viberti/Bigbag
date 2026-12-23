// "O que falta?" (2026-12-23): montar a lista tocando. Primeiro o que já deve estar acabando (ritmo de compra), depois o que a casa mais
// compra, no fim o que está na lista e não é habitual. A ordem não depende do que está marcado: um quadro nunca foge do dedo.
// Puro, testado em backend/test/montarLista.test.mjs.
export const MAX_HABITUAIS = 36;

export function gruposParaMontar({ sugestoes = [], habituais = [], itens = [], chave }) {
  const naLista = new Map();
  for (const it of itens) { const k = chave(it.nome); if (!naLista.has(k)) naLista.set(k, []); naLista.get(k).push(it); }
  const vistos = new Set();
  const quadro = (nome, quantidade) => {
    const k = chave(nome);
    if (!k || vistos.has(k)) return null;
    vistos.add(k);
    const seus = naLista.get(k) || [];
    return { chave: k, nome, quantidade: quantidade || 1, ativos: seus.filter((x) => x.estado !== 'carrinho'), noCarrinho: seus.some((x) => x.estado === 'carrinho') };
  };
  const acabando = sugestoes.map((s) => quadro(s.nome, s.quantidade)).filter(Boolean);
  const mais = habituais.map((h) => quadro(h.produto)).filter(Boolean).slice(0, MAX_HABITUAIS);
  for (const k of [...vistos]) if (!acabando.some((x) => x.chave === k) && !mais.some((x) => x.chave === k)) vistos.delete(k); // cortados pelo limite
  const outros = itens.filter((it) => it.estado !== 'carrinho').map((it) => quadro(it.nome, it.quantidade)).filter(Boolean);
  return [['acabando', acabando], ['mais', mais], ['outros', outros]].filter(([, xs]) => xs.length).map(([id, produtos]) => ({ id, produtos }));
}
