// Envio de talões que não se perde: a foto fica guardada no telefone (Cache API) até o servidor
// confirmar que a recebeu. Se falhar (sem rede, servidor em baixo, app fechada a meio), aparece como
// "Talão por enviar" em Minhas compras e vai sozinha assim que der, com a app aberta (2026-12-22).
// O id do envio segue em todas as tentativas: se a 1.ª chegou e só a resposta se perdeu, o servidor
// devolve a mesma leitura em vez de fazer outra.
import { enviarFatura } from '../api.js';
import { cabecalhoDoQr } from './taloesLocais.js';

const CACHE = 'bigbag-talao-envio';
const url = (id) => `/__talao_envio/${id}`;
const vivos = new Map(); // id → { file, qr, estado, recusado } nesta sessão
const abrir = async () => ('caches' in window ? caches.open(CACHE) : null);

const ouvintes = new Set(); // a tela de Compras, para mostrar o que o reenvio automático mudou
export const aoMudarEnvio = (f) => { ouvintes.add(f); return () => { ouvintes.delete(f); }; };
const avisar = () => ouvintes.forEach((f) => f());

// O ficheiro em si não serve (grande demais, tipo errado): repetir daria o mesmo. O resto é passageiro.
const recusa = (e) => e?.status >= 400 && e.status < 500 && ![401, 403, 408, 429].includes(e.status);

const novoId = () => `local-${Date.now()}-${Math.random().toString(36).slice(2, 12).padEnd(10, '0')}`;
async function guardar(id, file, qr) {
  try {
    await (await abrir())?.put(url(id), new Response(file, {
      headers: { 'Content-Type': file.type || 'image/jpeg', 'X-Nome': encodeURIComponent(file.name || 'talao'), 'X-Qr': encodeURIComponent(qr || '') },
    }));
  } catch { /* sem espaço/sem cache → segue só em memória */ }
}
// A foto acabada de tirar, antes de se recortar e ler o QR → id. Nesta sessão não aparece como "por enviar" nem é reenviada
// (`preparando`); se o app fechar, na próxima vez é uma foto guardada como as outras e segue sozinha.
export async function guardarTalao(file) {
  const id = novoId();
  vivos.set(id, { file, qr: null, estado: 'preparando' });
  await guardar(id, file, null);
  return id;
}
export async function enviarTalao(file, origem, qr = null, id = novoId(), guardada = false) {
  vivos.set(id, { file, qr, estado: 'em_analise' });
  if (!guardada) await guardar(id, file, qr);
  try {
    const r = await enviarFatura(file, origem, qr, id);
    if (!r?.job_id) throw new Error(r?.erro || 'falha');
    await descartarTalao(id);
    return true;
  } catch (e) {
    if (vivos.has(id)) vivos.set(id, { file, qr, estado: 'falhou', recusado: recusa(e) }); // descartada entretanto: não volta
    return false;
  }
}

export async function repetirTalao(id, origem) {
  if (vivos.get(id)?.estado === 'em_analise') return false; // já vai a caminho
  let g = vivos.get(id);
  if (g) vivos.set(id, { ...g, estado: 'em_analise' });
  else {
    vivos.set(id, { estado: 'em_analise' });
    try { g = await lerGuardado(id); } catch { vivos.delete(id); return false; } // não se conseguiu ler agora: a foto fica
  }
  if (g && vivos.has(id)) return enviarTalao(g.file, origem, g.qr, id, true);
  await descartarTalao(id);
  return false;
}

async function lerGuardado(id) {
  const r = await (await abrir())?.match(url(id));
  if (!r) return null;
  const b = await r.blob();
  const file = new File([b], decodeURIComponent(r.headers.get('X-Nome') || 'talao'), { type: r.headers.get('Content-Type') || b.type });
  return { file, qr: decodeURIComponent(r.headers.get('X-Qr') || '') || null };
}

export async function descartarTalao(id) {
  vivos.delete(id);
  try { await (await abrir())?.delete(url(id)); } catch { /* noop */ }
}

async function idsGuardados() {
  const ids = new Set(vivos.keys());
  try {
    for (const req of await (await abrir())?.keys() || []) ids.add(new URL(req.url).pathname.split('/').pop());
  } catch { /* noop */ }
  return [...ids];
}

// Cartões do que ainda não chegou ao servidor (inclui os de uma sessão anterior).
export async function taloesPorEnviar() {
  return (await idsGuardados()).filter((id) => vivos.get(id)?.estado !== 'preparando').map((id) => {
    const v = vivos.get(id);
    return { id, local: true, estado: v?.estado || 'falhou', recusado: !!v?.recusado, ...cabecalhoDoQr(v?.qr) };
  });
}

// Reenvia, um de cada vez, o que está parado. → true se não ficou nada à espera
let aReenviar = null;
export function reenviarPendentes(origem) {
  aReenviar ||= (async () => {
    for (const id of await idsGuardados()) {
      const v = vivos.get(id);
      if (v?.estado === 'em_analise' || v?.estado === 'preparando' || v?.recusado) continue;
      const envio = repetirTalao(id, origem);
      avisar(); // "enviando…"
      const ok = await envio;
      avisar();
      if (!ok && vivos.has(id) && !vivos.get(id).recusado) return false; // continua sem rede: os outros também não iam
    }
    return true;
  })().finally(() => { aReenviar = null; });
  return aReenviar;
}

// Liga o reenvio automático: ao abrir a app, ao voltar a ela, ao voltar a rede, e de tempos a tempos (o
// "online" do telefone não diz se o servidor responde). Devolve a função que o desliga.
const ESPERAS_S = [15, 30, 60, 120, 300];
export function reenvioAutomatico(origem) {
  let falhas = 0, timer = null, parado = false;
  const tentar = async () => {
    clearTimeout(timer);
    if (parado) return;
    if (document.visibilityState === 'visible' && navigator.onLine !== false) {
      const ok = await reenviarPendentes(origem).catch(() => false);
      falhas = ok ? 0 : falhas + 1;
    }
    clearTimeout(timer);
    if (!parado) timer = setTimeout(tentar, 1000 * ESPERAS_S[Math.min(Math.max(falhas - 1, 0), ESPERAS_S.length - 1)]);
  };
  const ja = () => { if (document.visibilityState === 'visible') { falhas = 0; tentar(); } };
  tentar();
  window.addEventListener('online', ja); document.addEventListener('visibilitychange', ja);
  return () => { parado = true; clearTimeout(timer); window.removeEventListener('online', ja); document.removeEventListener('visibilitychange', ja); };
}
