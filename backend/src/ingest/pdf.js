// Lê um PDF (faturas digitais, ex. Fatura Cartão Continente).
// Usa unpdf (pdf.js empacotado para Node/serverless, sem dependências nativas).
import { extractText, getDocumentProxy } from 'unpdf';

// Refaz as linhas impressas pela posição: pedaços à mesma altura (±2 pt) são a mesma linha. O texto corrido
// do extractText não serve para as regras, porque junta nome, quantidade e preço de linhas diferentes.
export function linhasPorPosicao(pedacos) {
  const linhas = [];
  for (const p of pedacos) {
    if (!p.str?.trim()) continue;
    const [x, y] = [p.transform[4], p.transform[5]];
    let l = linhas.find((k) => Math.abs(k.y - y) <= 2);
    if (!l) linhas.push(l = { y, p: [] });
    l.p.push({ x, fim: x + (p.width || 0), t: p.str });
  }
  linhas.sort((a, b) => b.y - a.y);
  return linhas.map(({ p }) => {
    let t = ''; let fim = null;
    for (const k of p.sort((a, b) => a.x - b.x)) { t += (fim != null && k.x - fim > 0.8 ? ' ' : '') + k.t; fim = k.fim; }
    return t;
  });
}

// → { texto: corrido (para a IA), linhas: como impressas (para as regras) }
export async function lerPdf(buffer) {
  const pdf = await getDocumentProxy(new Uint8Array(buffer));
  const { text } = await extractText(pdf, { mergePages: true });
  const linhas = [];
  for (let n = 1; n <= pdf.numPages; n++) linhas.push(...linhasPorPosicao((await (await pdf.getPage(n)).getTextContent()).items));
  return { texto: String(text || '').trim(), linhas };
}

export const extrairTextoPdf = async (buffer) => (await lerPdf(buffer)).texto; // bancos de provas da IA (scripts/)
