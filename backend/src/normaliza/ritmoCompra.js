// COM QUE FREQUÊNCIA a casa compra um produto, só pelos últimos meses (dono, 2026-12-23: "gelo e caju frito compramos só eventualmente;
// sugere pela frequência nos últimos meses"). Alimenta "O que falta?". Puro. `dias` = datas 'AAAA-MM-DD' das compras, sem repetir.
// Tabela de juízo humano. Revisão: dono, 2026-12-23.
export const JANELA_DIAS = 120;    // 4 meses: o que se comprou antes (o gelo do verão) já não conta
const MESES = 4;                   // a janela em blocos de 30 dias
const ACABA = { idas: 4, meses: 3, ate: 2 };  // compra regular: 4 vezes, em 3 dos 4 meses; passado o dobro do ritmo já não é falta, é hábito deixado
const HABITUAL = { idas: 3, meses: 2 };       // "o que vocês mais compram": mais largo, mas nunca duas compras de ocasião
const CEDO = 0.85;                 // sugere quando já passou 85% do intervalo habitual

const entre = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);
function recentes(dias, hoje) {
  const ds = [...new Set(dias)].filter((d) => { const n = entre(d, hoje); return n >= 0 && n < JANELA_DIAS; }).sort();
  return { ds, meses: new Set(ds.map((d) => Math.min(MESES - 1, Math.floor(entre(d, hoje) / 30)))).size };
}
export function ehHabitual(dias, hoje) {
  const { ds, meses } = recentes(dias, hoje);
  return ds.length >= HABITUAL.idas && meses >= HABITUAL.meses;
}
// → { dias (desde a última), intervalo (ritmo), urgencia } | null
export function deveEstarAcabando(dias, hoje) {
  const { ds, meses } = recentes(dias, hoje);
  if (ds.length < ACABA.idas || meses < ACABA.meses) return null;
  const gaps = ds.slice(1).map((d, i) => entre(ds[i], d)).sort((a, b) => a - b);
  const intervalo = Math.max(2, gaps[Math.floor(gaps.length / 2)]);
  const desde = entre(ds.at(-1), hoje), urgencia = desde / intervalo;
  return urgencia >= CEDO && urgencia <= ACABA.ate ? { dias: desde, intervalo, urgencia } : null;
}
