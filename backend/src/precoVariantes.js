// PREÇOS COMPARÁVEIS na folha "N formas" (dono, 2026-12-16: "o ruim é dois serem por unidade e um por
// kg"). Uma folha = UMA medida sempre que possível:
//   · nada vendido solto → preço de UMA embalagem em todas, com o tamanho ao lado quando o talão o diz;
//   · há fruta/carne a peso → €/kg em todas as que o têm (a embalada sem peso conhecido fica no preço
//     da embalagem: não se inventa o €/kg).
// Puro. `linhas`: [{ ppb, ppb_kg, pu (1 peça), unidade, inf, solto, duzia }] → [{ preco, unidade, tamanho }].
const n = (v) => (v == null || !(Number(v) > 0) ? null : Number(v));
const cent = (v) => (v == null ? null : Math.round(v * 100) / 100);

function tamanhoDe(l) {
  const ppb = n(l.ppb); const pu = n(l.pago_peca) ?? n(l.pu); // o €/base sai do valor PAGO (com desconto)
  if (!ppb || !pu || Number(l.inf) || (l.unidade !== 'kg' && l.unidade !== 'L')) return null;
  const base = Math.round((pu / ppb) * 200) * 5; // g ou ml, ao múltiplo de 5
  if (base < 5 || base === 1000) return base === 1000 ? `1 ${l.unidade}` : null;
  return base > 1000 ? `${String(base / 1000).replace('.', ',')} ${l.unidade}` : `${base} ${l.unidade === 'kg' ? 'g' : 'ml'}`;
}

export function precosComparaveis(linhas) {
  const aPeso = linhas.some((l) => l && l.solto);
  return linhas.map((l) => {
    if (!l) return { preco: null, unidade: null, tamanho: null };
    const ppb = n(l.ppb_kg) ?? n(l.ppb);
    if (ppb && aPeso && l.unidade === 'kg') return { preco: cent(ppb), unidade: 'kg', tamanho: null };
    if (l.duzia) return { preco: cent(n(l.pu)), unidade: 'dúzia', tamanho: null };
    return { preco: cent(n(l.pu) ?? null), unidade: null, tamanho: n(l.pu) ? tamanhoDe(l) : null };
  });
}
