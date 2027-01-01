// O QUE FALTA? sem esperar pelo servidor (2027-01-01): a última resposta fica no telefone e os quadros aparecem logo, também sem rede.
// A resposta nova guarda-se para a abertura seguinte da tela: trocá-la com os quadros à vista fazia-os fugir do dedo.
const K = 'bb_v2_montar';
const lista = (x) => (Array.isArray(x) ? x : []);
export function lerMontar() {
  try { const m = JSON.parse(localStorage.getItem(K)); return { habituais: lista(m?.habituais), sugestoes: lista(m?.sugestoes) }; } catch { return { habituais: [], sugestoes: [] }; }
}
// `parte` = { habituais } ou { sugestoes }. Sem habituais não há quadros: uma resposta vazia não apaga os que já se conhecem.
export function gravarMontar(parte) {
  if (parte.habituais && !parte.habituais.length) return;
  try { localStorage.setItem(K, JSON.stringify({ ...lerMontar(), ...parte })); } catch { /* sem espaço: pede-se na próxima vez */ }
}
export function esquecerMontar() { try { localStorage.removeItem(K); } catch { /* privado */ } }
