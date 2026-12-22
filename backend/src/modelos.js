// Modelos de IA: RESERVA automática + vigia de retirada.
// Porquê: o google/gemini-2.5-flash foi retirado pelo fornecedor e a voz, as perguntas e as
// traduções ficaram paradas sem ninguém dar por isso (2026-12).
// Tabela curada — revisão: 2026-12-22 · dono: Gustavo.
import { config } from './config.js';

// Reserva = MESMA família do titular (o verificador e o 2.º voto têm de continuar de outra
// família que o gemini) e aceita os mesmos tipos de entrada (áudio/imagem).
export const RESERVAS = {
  'google/gemini-3.1-flash-lite': 'google/gemini-3.5-flash-lite',
  'google/gemini-3.8-flash': 'google/gemini-3.5-flash',
  'google/gemini-3.7-flash': 'google/gemini-3.8-flash',
  'anthropic/claude-sonnet-5': 'anthropic/claude-sonnet-5.5',
  'anthropic/claude-haiku-5.5': 'anthropic/claude-haiku-4.5',
  'openai/gpt-4o-mini': 'openai/gpt-6-luna',
};

// Campos do pedido: `models` = ordem de tentativa do OpenRouter (salta o titular se ele
// estiver retirado ou em baixo).
export function comReserva(model) {
  const r = RESERVAS[model];
  return r ? { models: [model, r] } : { model };
}

// Devolve o modelo a registar no custo: o pedido, ou a RESERVA se foi ela que respondeu
// (o OpenRouter acrescenta datas ao id: "x/y-20260101").
export function registrarModeloServido(pedido, servido) {
  const r = RESERVAS[pedido];
  if (!r || !servido || !servido.startsWith(r) || servido.startsWith(pedido)) return pedido;
  console.warn(`[modelos] ${pedido} não respondeu; usada a reserva ${r}`);
  return r;
}

export function modelosEmUso() {
  const o = config.openrouter;
  return [...new Set([o.model, o.modelConsulta, o.modelExtracao, o.modelTraducaoAlt, o.modelVerificacao, o.modelConfirma, o.sttModel,
    process.env.OPENROUTER_MODEL_MESTRE].filter(Boolean))];
}

// Puro: avisos para os modelos que sumiram da lista ou têm fim marcado para breve.
export function avaliarModelos(emUso, lista, hoje = new Date(), diasAviso = 60) {
  if (!lista?.length) return []; // lista vazia = falha da consulta, não modelos retirados
  const porId = new Map(lista.map((m) => [m.id, m]));
  const avisos = [];
  for (const id of emUso) {
    const m = porId.get(id);
    if (!m) { avisos.push({ modelo: id, motivo: 'retirado', reserva: RESERVAS[id] || null }); continue; }
    if (!m.expiration_date) continue;
    const dias = Math.ceil((Date.parse(m.expiration_date) - hoje.getTime()) / 86400000);
    if (dias <= diasAviso) avisos.push({ modelo: id, motivo: 'expira', ate: m.expiration_date, dias, reserva: RESERVAS[id] || null });
  }
  return avisos;
}

let _avisos = [];
export const avisosModelos = () => _avisos;

export async function verificarModelos() {
  const r = await fetch('https://openrouter.ai/api/v1/models', { signal: AbortSignal.timeout(20000) });
  if (!r.ok) throw new Error(`lista de modelos: HTTP ${r.status}`);
  const { data } = await r.json();
  _avisos = avaliarModelos(modelosEmUso(), data);
  for (const a of _avisos) console.warn(`[modelos] AVISO: ${a.modelo} ${a.motivo}${a.ate ? ` em ${a.ate}` : ''} — trocar (reserva: ${a.reserva || 'nenhuma'})`);
  return _avisos;
}
