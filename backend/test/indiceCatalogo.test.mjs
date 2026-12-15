// O índice do catálogo é só velocidade: tem de dar EXATAMENTE as linhas da varredura completa.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { indexarTokens, linhasCandidatas, pontuarBusca } from '../src/normaliza/resolverProduto.js';

test('índice = varredura completa (catálogo sintético, 400 buscas)', () => {
  let x = 7;
  const rnd = (n) => { x = (x * 1103515245 + 12345) % 2147483648; return x % n; };
  const voc = ['leite', 'lei', 'leitinho', 'meio', 'gordo', 'gord', 'com', 'sem', 'sal', 'bolacha', 'bolachas', 'bol', 'aveia',
    'digestive', 'manteiga', 'mant', 'queijo', 'que', 'flamengo', 'fatias', 'fati', 'azeite', 'azei', 'virgem', 'extra'];
  const frase = (n) => Array.from({ length: 1 + rnd(n) }, () => voc[rnd(voc.length)]);
  const linhas = Array.from({ length: 3000 }, () => ({ t: frase(6) }));
  const df = new Map();
  for (const l of linhas) for (const t of new Set(l.t)) df.set(t, (df.get(t) || 0) + 1);
  const idf = { w: new Map([...df].map(([t, d]) => [t, Math.log(3001 / (d + 1))])), max: Math.log(3001) };
  const idx = indexarTokens(linhas);
  for (let k = 0; k < 400; k++) {
    const q = frase(5);
    for (const min of [0.45, 0.5]) {
      const cheia = linhas.flatMap((l, i) => (pontuarBusca(q, l.t, idf) >= min ? [i] : []));
      const rapida = [...linhasCandidatas(q, idx, idf, min)].filter((i) => pontuarBusca(q, linhas[i].t, idf) >= min);
      assert.deepEqual(rapida, cheia, q.join(' '));
    }
  }
});
