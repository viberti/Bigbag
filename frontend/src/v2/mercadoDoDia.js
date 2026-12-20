// LISTA PARA UM MERCADO: a escolha vale neste telefone e só hoje (amanhã a ida é outra); não muda a lista
// dos outros. Dia = calendário local do telefone.
const K = 'bb_v2_lista_mercado';
const hoje = (d = new Date()) => `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
export function lerMercado(agora) {
  try { const m = JSON.parse(localStorage.getItem(K)); return m?.dia === hoje(agora) && m.loja ? m.loja : null; } catch { return null; }
}
export function gravarMercado(loja) {
  try { if (loja) localStorage.setItem(K, JSON.stringify({ loja, dia: hoje() })); else localStorage.removeItem(K); } catch { /* sem espaço: vale até fechar */ }
}
