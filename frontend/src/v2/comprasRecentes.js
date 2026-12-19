// Resumo das compras dos últimos N dias para o Início (dono, 2026-12-19): que mercados e quanto,
// não uma linha por talão. Puro — recebe as notas e o "hoje".
import { parseDia } from '../../../backend/src/normaliza/dia.js';

// → { total, compras, lojas: [{ nome, vezes, total }] }, a loja onde se gastou mais primeiro.
// N dias a contar com hoje (30 = último mês, dono 2026-12-19; não é o mês do calendário).
export function comprasRecentes(notas, hoje = new Date(), dias = 30) {
  const desde = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate() - (dias - 1));
  const lojas = new Map();
  let total = 0, compras = 0;
  for (const n of notas || []) {
    const d = parseDia(n.data);
    if (!d || d < desde) continue;
    const nome = n.loja || n.mercado || 'Outro', v = Number(n.total) || 0;
    const l = lojas.get(nome) || { nome, vezes: 0, total: 0 };
    l.vezes += 1; l.total += v; lojas.set(nome, l);
    total += v; compras += 1;
  }
  return { total, compras, lojas: [...lojas.values()].sort((a, b) => b.total - a.total) };
}
