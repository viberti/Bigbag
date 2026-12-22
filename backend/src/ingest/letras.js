// Leitura de talões DIGITAIS em imagem (sem papel, sem câmara) por comparação de letras, sem IA (2026-12-22).
// O talão do Lidl Plus é compartilhado como JPEG, sempre com a mesma letra de largura fixa: cada letra cai numa
// casa de uma grelha e compara-se com a média das letras já vistas (letrasLidl.json, tirada de 22 talões).
// Cada letra traz a FOLGA para a segunda mais parecida: quem usa isto recusa o talão se houver uma letra duvidosa.
import sharp from 'sharp';

// Janela de uma letra, em px, com a imagem à largura-padrão. O modelo guarda-se com estas medidas.
export const LARG = 792, P = 16, ALT = 28, COLUNAS = 48;
const D = P * ALT, ENTRELINHA = 31.4;
const RAPIDO = []; for (let j = 0; j < ALT; j += 2) for (let i = 0; i < P; i += 2) RAPIDO.push(j * P + i);

function norma(v) {
  let m = 0; for (const x of v) m += x; m /= v.length;
  let s = 0; for (const x of v) s += (x - m) ** 2; s = Math.sqrt(s) || 1;
  return v.map((x) => (x - m) / s);
}
const semelhanca = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * b[i]; return s; };

// amostras: { letra: [Float32Array normalizado, …] } → modelo que cabe em JSON (média e variação de cada ponto)
export function aprender(amostras) {
  const fora = {};
  for (const [c, l] of Object.entries(amostras)) {
    const m = new Float64Array(D), q = new Float64Array(D);
    for (const v of l) for (let i = 0; i < D; i++) { m[i] += v[i] / l.length; q[i] += v[i] ** 2 / l.length; }
    const b = Buffer.alloc(D * 2);
    for (let i = 0; i < D; i++) {
      b[i] = Math.max(0, Math.min(255, Math.round((m[i] + 0.15) * 500)));
      b[D + i] = Math.min(255, Math.round(Math.sqrt(Math.max(0, q[i] - m[i] * m[i])) * 2000));
    }
    fora[c] = [l.length, b.toString('base64')];
  }
  return fora;
}
export function abrirModelo(json) {
  return Object.entries(json).map(([c, [, b64]]) => {
    const b = Buffer.from(b64, 'base64'); const m = new Float32Array(D), va = new Float32Array(D);
    for (let i = 0; i < D; i++) { m[i] = b[i] / 500 - 0.15; va[i] = (b[D + i] / 2000) ** 2; }
    return { c, m, va, n: norma(m), r: norma(Float32Array.from(RAPIDO, (i) => m[i])) };
  });
}

// +0,5 = igual à média de `a`; −0,5 = igual à de `b`. Pesa os pontos onde as duas diferem mesmo.
function desempate(v, a, b) {
  let t = 0, d = 0;
  for (let i = 0; i < D; i++) { const x = a.m[i] - b.m[i], w = x / (a.va[i] + b.va[i] + 0.25); t += w * (v[i] - (a.m[i] + b.m[i]) / 2); d += w * x; }
  return t / d;
}
function reconhecer(v, modelo) {
  const s = modelo.map((m) => [semelhanca(v, m.n), m]).sort((x, y) => y[0] - x[0]);
  let a = s[0][1], rival = s[1][1], folga = 1;
  for (const [q, m] of s.slice(1, 6)) {
    if (q < s[0][0] - 0.12) break;
    const p = desempate(v, a, m);
    if (p < 0) { rival = a; a = m; folga = Math.min(folga, -p); } else if (p < folga) { folga = p; rival = m; }
  }
  return { c: a.c, rival: rival.c, folga, s: s.find((x) => x[1] === a)[0] };
}

async function preparar(buffer) {
  const { data, info } = await sharp(buffer).rotate().flatten({ background: '#fff' }).grayscale()
    .resize({ width: LARG, kernel: 'cubic' }).raw().toBuffer({ resolveWithObject: true });
  const h = info.height, a = new Float32Array(LARG * h);
  for (let i = 0; i < a.length; i++) a[i] = 255 - data[i * info.channels];
  // faixas pretas do telefone (barra de estado, margens)
  for (let y = 0; y < h; y++) { let s = 0; for (let x = 0; x < LARG; x++) s += a[y * LARG + x]; if (s / LARG > 110) a.fill(0, y * LARG, (y + 1) * LARG); }
  return { a, h };
}
// linhas do talão = faixas com tinta entre faixas em branco
function faixas({ a, h }) {
  const r = []; let t = -1;
  for (let y = 0; y <= h; y++) {
    let tinta = false;
    if (y < h) for (let x = 0; x < LARG; x++) if (a[y * LARG + x] > 60) { tinta = true; break; }
    if (tinta && t < 0) t = y;
    if (!tinta && t >= 0) { r.push([t, y]); t = -1; }
  }
  return r;
}
// passo e origem das letras: onde a tinta entre elas é mínima
function acharGrelha({ a }, fs) {
  const soma = new Float32Array(LARG);
  for (const [t, b] of fs) if (b - t >= 12 && b - t <= 30) for (let y = t; y < b; y++) for (let x = 0; x < LARG; x++) soma[x] += Math.min(a[y * LARG + x], 160);
  let melhor = [Infinity];
  for (let p = 15.6; p <= 16.8; p += 0.02) for (let o = 0; o < p; o += 0.5) {
    let s = 0, n = 0;
    for (let x = o; x < LARG - 1; x += p) { const i = Math.floor(x), f = x - i; s += soma[i] * (1 - f) + soma[i + 1] * f; n++; }
    if (s / n < melhor[0]) melhor = [s / n, p, o];
  }
  return { p: melhor[1], o: melhor[2] };
}
function casa({ a, h }, g, c, y0, dx) {
  const v = new Float32Array(D), x0 = g.o + c * g.p + dx, e = g.p / P;
  for (let j = 0; j < ALT; j++) {
    const y = y0 + j; if (y < 0 || y >= h) continue;
    for (let i = 0; i < P; i++) {
      const x = x0 + (i + 0.5) * e - 0.5, k = Math.floor(x), f = x - k;
      if (k >= 0 && k < LARG - 1) v[j * P + i] = a[y * LARG + k] * (1 - f) + a[y * LARG + k + 1] * f;
    }
  }
  return v;
}
// tinta no miolo da casa: a letra do lado (o "%" é largo) entorna para a borda e não conta
const tintaDe = (v) => { let q = 0; for (let i = 0; i < D; i++) if (i % P > 2 && i % P < 13 && v[i] > q) q = v[i]; return q; };

// → linhas [{ txt, letras: [{ c, rival, folga, s, i, v }] }], de cima para baixo. `parar(txt, n)` corta a leitura.
export async function lerLetras(buffer, modelo, { parar = () => false } = {}) {
  const im = await preparar(buffer), fs = faixas(im), g = acharGrelha(im, fs);
  const topos = [];
  for (const [t, b] of fs) {
    if (b - t < 10 || b - t > 200) continue; // tracejado; logótipo
    const n = Math.max(1, Math.round((b - t + 6) / ENTRELINHA));
    for (let k = 0; k < n; k++) topos.push(Math.round(t + k * ENTRELINHA));
  }
  const linhas = [];
  for (const t of topos) {
    await new Promise((r) => { setImmediate(r); }); // não prende o servidor
    const bruto = []; for (let c = 0; c < COLUNAS; c++) bruto.push(tintaDe(casa(im, g, c, t - 4, 0)));
    const max = Math.max(...bruto), cheias = bruto.map((q, i) => (q > max * 0.4 ? i : -1)).filter((i) => i >= 0);
    if (!cheias.length || max < 40) continue;
    const passo = Math.max(1, Math.floor(cheias.length / 8)), am = cheias.filter((_, i) => i % passo === 0);
    const nota = (dy, dx) => am.reduce((s, c) => {
      const v = casa(im, g, c, t - 4 + dy, dx), w = norma(Float32Array.from(RAPIDO, (i) => v[i]));
      let q = -1; for (const m of modelo) q = Math.max(q, semelhanca(w, m.r)); return s + q;
    }, 0) / am.length;
    let y = [-9, 0]; for (let dy = -7; dy <= 7; dy++) { const s = nota(dy, 0); if (s > y[0]) y = [s, dy]; }
    if (y[0] < 0.7) { linhas.push({ txt: '?', letras: [] }); continue; }
    let x = [-9, 0]; for (const dx of [-1, -0.5, 0, 0.5, 1]) { const s = nota(y[1], dx); if (s > x[0]) x = [s, dx]; }
    const casas = []; for (let c = 0; c < COLUNAS; c++) { const v = casa(im, g, c, t - 4 + y[1], x[1]); casas.push([v, tintaDe(v)]); }
    const base = casas.map((k) => k[1]).sort((p, q) => q - p)[Math.floor(cheias.length / 2)];
    let txt = ''; const letras = [];
    for (const [v, q] of casas) {
      if (q < base * 0.42) { txt += ' '; continue; }
      const n = norma(v), r = reconhecer(n, modelo);
      if (q < base * 0.62 && (r.s < 0.75 || '.,:'.includes(r.c))) { txt += ' '; continue; } // mancha do JPEG
      letras.push({ ...r, tinta: q / base, i: txt.length, v: n }); txt += r.c;
    }
    linhas.push({ txt, letras });
    if (parar(txt, linhas.length)) break;
  }
  return linhas;
}
