// Cópia, no telefone, da lista de talões da casa (2026-12-19, dono: "o telefone faz o máximo e
// libera o servidor"). Serve para reconhecer um talão repetido pelo QR sem enviar a foto, para
// saber a loja pelo NIF, e para as Compras abrirem já (e sem rede). A verdade continua no servidor,
// que volta a conferir o QR de tudo o que lá chega: outra pessoa da casa pode ter lido o mesmo
// talão, e esta cópia ainda não o saber.
import { listarNotas } from '../api.js';
import { lerQrFiscal, acharTalao, lojaPeloNif } from '../../../backend/src/normaliza/qrFiscal.js';

const K = 'bigbag_taloes';

// → a última lista conhecida, ou null se ainda não há
export function notasGuardadas() {
  try { const n = JSON.parse(localStorage.getItem(K)); return Array.isArray(n) ? n : null; } catch { return null; }
}
export function esquecerNotas() { try { localStorage.removeItem(K); } catch { /* noop */ } }

export async function atualizarNotas() {
  const n = await listarNotas();
  try { localStorage.setItem(K, JSON.stringify(n)); } catch { esquecerNotas(); /* sem espaço: antes nada do que uma cópia velha */ }
  return n;
}

// O talão deste QR já está na cópia? → a nota, ou null
export const talaoGuardado = (qrTexto) => acharTalao(lerQrFiscal(qrTexto), notasGuardadas() || []);

// Cabeçalho para mostrar o talão na sua data antes de o servidor responder (nos mesmos campos dos jobs)
export function cabecalhoDoQr(qrTexto) {
  const q = lerQrFiscal(qrTexto);
  return q ? { loja_nome: lojaPeloNif(q.nif, notasGuardadas() || []), data_compra: q.dia, total: q.total } : {};
}
