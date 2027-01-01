// UM DE CADA VEZ, neste processo (2026-12-24). Dois talões enviados juntos decidiam ao mesmo tempo que produto é cada linha nova e
// criavam o mesmo produto em dobro; e cada talão do Continente abre um processo de ~230 MB num servidor sem swap.
// Cada fila tem um nome; um erro não pára a fila e chega a quem pediu.
const filas = new Map();
const PRESO_MS = 10 * 60_000; // um passo preso não pára os seguintes para sempre
export function naVez(fila, fn) {
  let livre; const vez = new Promise((ok) => { livre = ok; }); // acaba o passo, ou o prazo (contado desde que o passo começa)
  const antes = filas.get(fila) || Promise.resolve();
  filas.set(fila, vez);
  return antes.then(async () => {
    const t = setTimeout(livre, PRESO_MS); t.unref?.();
    try { return await fn(); } finally { clearTimeout(t); livre(); }
  });
}

// O MESMO trabalho pedido várias vezes ao mesmo tempo faz-se uma vez só e todos recebem o resultado.
// Nada fica guardado: assim que termina (ou falha), o pedido seguinte volta a fazê-lo.
const aDecorrer = new Map();
export function aMesmaVez(chave, fn) {
  const ja = aDecorrer.get(chave);
  if (ja) return ja;
  const p = (async () => fn())().finally(() => { if (aDecorrer.get(chave) === p) aDecorrer.delete(chave); });
  aDecorrer.set(chave, p);
  return p;
}
