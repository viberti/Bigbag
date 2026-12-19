// Onde está o talão na foto (puro, testado em backend/test/talaoRecorte.test.mjs). O que distingue um
// talão de tudo o resto não é ser claro (mesas, calças e reflexos também são): é ter TEXTO — muitos
// traços escuros e finos sobre fundo liso e sem cor. Numa miniatura, marca-se essa "tinta", acha-se a
// faixa de colunas onde ela se concentra e devolve-se a caixa com margem.
// Pensado para ERRAR PARA O LADO DE GUARDAR, porque um recorte a mais perdia linhas: só se cortam os
// LADOS (é a largura que limita a nitidez), abrangendo todas as colunas com texto, e só quando sobra
// muito fundo; senão devolve x=0, w=1. Sem OpenCV (9 MB). Medido em 132 fotos reais: nenhuma perdeu
// texto, com folga nos limiares vizinhos (Conceito §4.9).

export const LARGURA_MINI = 480;

// Limiares medidos (revisto 2026-12-19, dono: Gustavo).
const COR_PAPEL = 40;       // papel é quase neutro; madeira clara passa disto
const CONTRASTE = 28;       // escuro do traço face ao papel à volta
const CORTE_COLUNA = 0.18;  // fração do pico de traços para uma coluna ser "texto"
const LARGURA_MAX = 0.75;   // faixa maior do que isto: cortar não compensa o risco
const BLOCO = 12;           // px da grelha onde se mede a cor do papel

// Máximo numa janela de ±r, por linhas e depois por colunas (claridade do papel à volta de cada ponto).
function maximoLocal(v, w, h, r) {
  const a = new Uint8Array(w * h), b = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let m = 0; for (let k = Math.max(0, x - r); k <= Math.min(w - 1, x + r); k++) if (v[y * w + k] > m) m = v[y * w + k];
    a[y * w + x] = m;
  }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let m = 0; for (let k = Math.max(0, y - r); k <= Math.min(h - 1, y + r); k++) if (a[k * w + x] > m) m = a[k * w + x];
    b[y * w + x] = m;
  }
  return b;
}

// Claridade que separa as duas populações da foto, papel e fundo (Otsu).
function limiarOtsu(v) {
  const hist = new Uint32Array(256); for (const x of v) hist[x]++;
  let soma = 0; for (let i = 0; i < 256; i++) soma += i * hist[i];
  let nB = 0, sB = 0, melhor = -1, lim = 127;
  for (let i = 0; i < 256; i++) {
    nB += hist[i]; if (!nB) continue;
    const nF = v.length - nB; if (!nF) break;
    sB += i * hist[i];
    const d = sB / nB - (soma - sB) / nF, q = nB * nF * d * d;
    if (q > melhor) { melhor = q; lim = i; }
  }
  return lim;
}

const suavizar = (p, r) => p.map((_, i) => {
  let s = 0, n = 0; for (let k = Math.max(0, i - r); k <= Math.min(p.length - 1, i + r); k++) { s += p[k]; n++; }
  return s / n;
});

// rgba: miniatura w×h×4 (LARGURA_MINI de largura).
// → { x, w (frações da largura, com margem; 0 e 1 = não cortar), tocaFundo } | null (não parece um talão)
export function localizarTalao(rgba, w, h) {
  const n = w * h;
  if (!n || rgba.length < n * 4) return null;
  const v = new Uint8Array(n), cor = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    const r = rgba[i * 4], g = rgba[i * 4 + 1], b = rgba[i * 4 + 2];
    v[i] = (r * 77 + g * 150 + b * 29) >> 8;
    cor[i] = Math.max(r, g, b) - Math.min(r, g, b);
  }
  const claro = maximoLocal(v, w, h, Math.max(3, Math.round(w / 60)));
  const papel = limiarOtsu(claro);
  // `forte`: traço escuro sobre papel bem claro → decide os lados (madeira e tecido escuros não contam).
  // `fraca`: também à sombra → serve para ver se há texto até ao fundo da foto.
  const forte = new Uint8Array(n), fraca = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    const d = claro[i] - v[i];
    if (cor[i] < 70 && claro[i] > 50 && d > claro[i] * 0.1) { fraca[i] = 1; if (claro[i] > papel && d > CONTRASTE) forte[i] = 1; }
  }
  // traço sobre fundo com cor (madeira, tecido) não é talão
  const bw = Math.ceil(w / BLOCO), bh = Math.ceil(h / BLOCO);
  const soma = new Float64Array(bw * bh), conta = new Float64Array(bw * bh);
  const bloco = (i) => Math.floor(Math.floor(i / w) / BLOCO) * bw + Math.floor((i % w) / BLOCO);
  for (let i = 0; i < n; i++) if (claro[i] - v[i] < 12) { const k = bloco(i); soma[k] += cor[i]; conta[k]++; }
  for (let i = 0; i < n; i++) if (forte[i]) { const k = bloco(i); if (conta[k] && soma[k] / conta[k] > COR_PAPEL) forte[i] = 0; }
  const col = new Array(w).fill(0);
  // conta os traços SEPARADOS em cada coluna: um texto dá dezenas, a borda do papel ou de um telefone dá um
  for (let x = 0; x < w; x++) for (let y = 1; y < h; y++) if (forte[y * w + x] && !forte[(y - 1) * w + x]) col[x]++;
  const dens = suavizar(col, Math.round(w * 0.03));
  const pico = Math.max(...dens);
  if (pico < 8) return null; // menos de 8 linhas escritas: não é um talão reconhecível
  // da primeira à última coluna com texto a sério: se o fundo também parece texto, guarda-se a mais
  const corte = pico * CORTE_COLUNA;
  const x0 = dens.findIndex((d) => d >= corte); let x1 = w - 1; while (dens[x1] < corte) x1--;
  if (x1 - x0 < w * 0.12) return null;
  const mx = Math.max(w * 0.04, (x1 - x0) * 0.1);
  const bx0 = Math.max(0, x0 - mx), bx1 = Math.min(w, x1 + 1 + mx);

  // há texto até à borda de baixo? (o talão continua fora da foto)
  let fundo = 0;
  for (let y = Math.floor(h * 0.975); y < h && !fundo; y++) {
    let t = 0; for (let x = x0; x <= x1; x++) t += fraca[y * w + x];
    if (t >= (x1 - x0) * 0.03) fundo = 1;
  }
  const larg = (bx1 - bx0) / w;
  return { ...(larg > LARGURA_MAX ? { x: 0, w: 1 } : { x: bx0 / w, w: larg }), tocaFundo: !!fundo };
}
