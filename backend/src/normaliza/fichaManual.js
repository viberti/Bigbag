// O que o operador escreve na ficha fica 'manual' em fusao.proveniencia, e a re-fusão das fontes nunca o troca
// (fichaEan.js). Só o que ele MUDOU: o formulário do /admin envia a ficha inteira, e marcar tudo prendia para
// sempre o nome e a nutrição de quem só quis acertar a marca.
import { parseJsonCol } from '../db.js';

const TEXTO = ['nome', 'marca', 'quantidade', 'categoria', 'ingredientes', 'alergenios', 'validade'];
export const limpo = (v) => String(v ?? '').replace(/\r\n/g, '\n').trim() || null;

// Junta à nutrição gravada a que veio do formulário (vazio remove a chave).
export function juntarNutricao(atual, nova) {
  const nut = { ...(parseJsonCol(atual) || {}) };
  for (const [k, v] of Object.entries(nova || {})) {
    if (v === '' || v == null) { delete nut[k]; continue; }
    const num = Number(String(v).replace(',', '.'));
    if (Number.isFinite(num)) nut[k] = num;
  }
  return nut;
}

const igualNut = (a, b) => {
  const x = parseJsonCol(a) || {}, y = b || {};
  return [...new Set([...Object.keys(x), ...Object.keys(y)])].every((k) => (x[k] ?? null) === (y[k] ?? null) || (x[k] != null && y[k] != null && Number(x[k]) === Number(y[k])));
};

// Campos do pedido que diferem do que está gravado → { campo: valor novo }
export function camposMudados(atual, b) {
  const m = {};
  for (const c of TEXTO) if (c in b && limpo(b[c]) !== limpo(atual?.[c])) m[c] = limpo(b[c]);
  if (b.nutricao && typeof b.nutricao === 'object') {
    const nut = juntarNutricao(atual?.nutricao, b.nutricao);
    if (!igualNut(atual?.nutricao, nut)) m.nutricao = Object.keys(nut).length ? nut : null;
  }
  return m;
}

export function comManual(fusao, campos) {
  const f = { ...(parseJsonCol(fusao) || {}) };
  f.proveniencia = { ...(f.proveniencia || {}), ...Object.fromEntries(campos.map((c) => [c, 'manual'])) };
  return f;
}
export const ehManual = (fusao, campo) => parseJsonCol(fusao)?.proveniencia?.[campo] === 'manual';
