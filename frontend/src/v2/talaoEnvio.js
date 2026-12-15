// Envio de talões que não se perde: a foto fica guardada no telefone (Cache API) até o servidor
// confirmar que a recebeu. Se falhar (sem rede, servidor em baixo, app fechada a meio), aparece
// como "Não enviado" em Minhas compras, com Repetir e Descartar.
import { enviarFatura } from '../api.js';

const CACHE = 'bigbag-talao-envio';
const url = (id) => `/__talao_envio/${id}`;
const vivos = new Map(); // id → { file, estado, erro } nesta sessão
const abrir = async () => ('caches' in window ? caches.open(CACHE) : null);

export async function enviarTalao(file, origem, id = `local-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`) {
  vivos.set(id, { file, estado: 'em_analise' });
  try {
    await (await abrir())?.put(url(id), new Response(file, {
      headers: { 'Content-Type': file.type || 'image/jpeg', 'X-Nome': encodeURIComponent(file.name || 'talao') },
    }));
  } catch { /* sem espaço/sem cache → segue só em memória */ }
  try {
    const r = await enviarFatura(file, origem);
    if (!r?.job_id) throw new Error(r?.erro || 'falha');
    await descartarTalao(id);
    return true;
  } catch {
    vivos.set(id, { file, estado: 'falhou' });
    return false;
  }
}

export async function repetirTalao(id, origem) {
  const file = vivos.get(id)?.file || await lerGuardado(id);
  if (file) return enviarTalao(file, origem, id);
  await descartarTalao(id);
  return false;
}

async function lerGuardado(id) {
  try {
    const r = await (await abrir())?.match(url(id));
    if (!r) return null;
    const b = await r.blob();
    return new File([b], decodeURIComponent(r.headers.get('X-Nome') || 'talao'), { type: r.headers.get('Content-Type') || b.type });
  } catch { return null; }
}

export async function descartarTalao(id) {
  vivos.delete(id);
  try { await (await abrir())?.delete(url(id)); } catch { /* noop */ }
}

// Cartões do que ainda não chegou ao servidor (inclui os de uma sessão anterior).
export async function taloesPorEnviar() {
  const ids = new Set(vivos.keys());
  try {
    for (const req of await (await abrir())?.keys() || []) ids.add(new URL(req.url).pathname.split('/').pop());
  } catch { /* noop */ }
  return [...ids].map((id) => ({ id, local: true, estado: vivos.get(id)?.estado || 'falhou' }));
}
