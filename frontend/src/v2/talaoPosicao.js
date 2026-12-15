// Onde mostrar um talão que ainda está a ser lido (puro, testado em backend/test/talaoCedo.test.mjs).
// O servidor sabe a loja, a data e o total em ~2 s: a partir daí o talão já é uma linha na sua
// data, com os itens por ler. Antes disso, ou se falhou, é um cartão no topo.

export const semCabecalho = (j) => j.estado === 'em_analise' && !(j.loja_nome && j.data_compra);

// → { linhas: [compras por data, com as que estão a ser lidas], topo: [jobs que ficam em cartão] }
export function posicionarTaloes(notas, jobs, filtro = 'todas') {
  const ids = new Set((notas || []).map((n) => n.id));
  const aLer = [], topo = [];
  for (const j of jobs || []) {
    const acabou = j.estado === 'pronto' || j.estado === 'precisa_revisao';
    if (j.estado === 'falhou' || semCabecalho(j)) { topo.push(j); continue; }
    if (j.duplicada) { if (acabou) topo.push(j); continue; }
    // já está na lista (ou foi lido e depois apagado: só se segura enquanto a lista não chega)
    if (j.fatura_id && ids.has(j.fatura_id)) continue;
    if (!j.loja_nome || !j.data_compra) continue;
    if (filtro !== 'todas' && j.loja_nome !== filtro) { if (!acabou) topo.push(j); continue; }
    aLer.push({ id: `job-${j.id}`, loja: j.loja_nome, data: String(j.data_compra).slice(0, 10), total: j.total, aLer: true });
  }
  const guardadas = (notas || []).filter((n) => filtro === 'todas' || (n.loja || n.mercado || 'Outro') === filtro);
  const dia = (n) => String(n.data || '').slice(0, 10);
  // sort estável: no mesmo dia, o que está a ser lido fica primeiro (é o mais recente)
  return { linhas: [...aLer, ...guardadas].sort((a, b) => (dia(a) < dia(b) ? 1 : dia(a) > dia(b) ? -1 : 0)), topo };
}
