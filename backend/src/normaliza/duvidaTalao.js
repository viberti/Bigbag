// Porque é que a leitura de um talão ficou por confirmar, dito a quem o fotografou. Puro: calcula-se do que
// já está guardado (a leitura original em `extracao_json`), sem coluna própria. As regras que MARCAM o talão
// estão em ingest/processarNota.js (`needsReview`); aqui só se explicam.
import { validarLinhas } from '../ingest/reconcile.js';
import { parseDia } from './dia.js';

const dia = (v) => (v ? String(v).slice(0, 10) : null);

// f = { data, total, total_reconciliado, discrepancia }, leitura = extracao_json, itens = [{ id }] pela ordem do
// talão (com os que não são produto). → { soma: { itens, total, falta }|null, total, data, linhas: [ids] }
export function duvidaTalao(f, leitura, itens = []) {
  const d = { soma: null, total: false, data: false, linhas: [] };
  const dif = Math.round((Number(f.discrepancia) || 0) * 100) / 100;
  if (Math.abs(dif) >= 0.015) d.soma = { itens: Number(f.total_reconciliado), total: Number(f.total), falta: -dif };
  if (!leitura) return d;
  d.total = leitura.total_impresso == null;
  // data ilegível ou implausível: guardou-se o dia do envio em vez do que se leu
  d.data = !leitura.data_compra || dia(leitura.data_compra) !== dia(f.data);
  const lidos = leitura.itens || [];
  if (lidos.length === itens.length) d.linhas = itens.filter((_, i) => validarLinhas([lidos[i]]).length).map((x) => x.id);
  return d;
}

// Dia escrito por uma pessoa: existe no calendário, não é futuro nem absurdo → 'YYYY-MM-DD' ou null
export function diaCorrigido(v, hoje) {
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v) || v < '2010-01-01' || v > hoje) return null;
  const p = parseDia(v);
  return p && p.getDate() === Number(v.slice(8)) ? v : null;
}
