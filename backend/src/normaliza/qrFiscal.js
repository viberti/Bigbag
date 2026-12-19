// QR FISCAL dos talões portugueses (Portaria 195/2020): "A:503340855*B:999999990*C:PT*D:FS*E:N*
// F:20260710*G:FS 042009226/005833*H:J6M7ZK42-005833*…*N:2.52*O:24.78*Q:…*R:…". Traz, exatos, o NIF
// da loja, o dia, o nº do documento e o total — sem IA. Puro, partilhado front/back: o telefone lê o
// QR e manda o texto; o servidor volta a interpretá-lo (nunca confia em campos já mastigados).
// A hora NÃO vem no QR.
const COMPRA = new Set(['FS', 'FT', 'FR']); // fatura simplificada, fatura, fatura-recibo (NC = devolução)

export function lerQrFiscal(texto) {
  const s = String(texto || '').trim();
  if (s.length > 1000 || !/^A:\d{9}\*/.test(s)) return null;
  const c = {};
  for (const p of s.split('*')) { const i = p.indexOf(':'); if (i > 0) c[p.slice(0, i)] = p.slice(i + 1).trim(); }
  const d = /^(\d{4})(\d{2})(\d{2})$/.exec(c.F || '');
  const total = Number(c.O);
  if (!COMPRA.has(c.D) || !d || !c.G || !/^\d+(\.\d+)?$/.test(c.O || '') || !(total > 0)) return null;
  const dia = `${d[1]}-${d[2]}-${d[3]}`;
  const dt = new Date(`${dia}T00:00:00Z`);
  if (Number.isNaN(dt.getTime()) || dt.toISOString().slice(0, 10) !== dia) return null;
  // "0" = documento sem código de validação: não identifica nada
  const atcud = /^[A-Z0-9]{6,}-\d+$/i.test(c.H || '') ? c.H.toUpperCase().slice(0, 70) : null;
  return { nif: c.A, dia, numero: c.G.slice(0, 60), atcud, total, texto: s };
}

const cent = (a, b) => Math.abs(Number(a) - Number(b)) < 0.005;

// Aplica o QR a uma leitura do VLM: o dia, o nº e o NIF do QR são exatos e ganham. O TOTAL não:
// o do QR é o da fatura, e o valor pago pode ser menor (depósito devolvido, abatido depois) — só
// entra quando o VLM não leu nenhum. Devolve uma CÓPIA; { usado:false } se o QR parece de outro papel
// (dois talões na foto): dia E total lidos, e nenhum deles coincide.
export function aplicarQr(dados, qr) {
  if (!qr || !dados) return { dados, usado: false };
  const lidoDia = /^\d{4}-\d{2}-\d{2}/.exec(String(dados.data_compra || ''))?.[0] || null;
  const temTotal = dados.total_impresso != null && Number(dados.total_impresso) > 0;
  if (lidoDia && temTotal && lidoDia !== qr.dia && !cent(dados.total_impresso, qr.total)) return { dados, usado: false };
  const hora = /[T ](\d{2}:\d{2}(?::\d{2})?)/.exec(String(dados.data_compra || ''))?.[1];
  return {
    usado: true,
    dados: {
      ...dados,
      data_compra: hora ? `${qr.dia}T${hora}` : qr.dia,
      numero_fatura: qr.numero,
      total_impresso: temTotal ? dados.total_impresso : qr.total,
      loja: { ...(dados.loja || {}), nif: qr.nif },
    },
  };
}

const soLetras = (n) => String(n || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
// O candidato guardado é ESTE talão? Mesmo código de validação, ou (talões anteriores ao QR) o mesmo
// nº de documento — ou só o nº sequencial (depois da "/") com o total igual, porque a IA troca
// letras da série ("B0J201" por "BOJ201"). A loja, e no segundo caso o dia, já vêm filtrados pelo chamador.
export function mesmoDocumento(qr, cand) {
  if (qr.atcud && cand.atcud) return qr.atcud === String(cand.atcud).toUpperCase();
  const a = soLetras(qr.numero), b = soLetras(cand.numero_fatura);
  if (a && a === b) return true;
  const seq = (n) => /\/\s*(\d{3,})\s*$/.exec(String(n || ''))?.[1] || null;
  return !!seq(qr.numero) && seq(qr.numero) === seq(cand.numero_fatura) && cand.total_impresso != null && cent(cand.total_impresso, qr.total);
}

const soNif = (n) => String(n || '').replace(/^PT/i, '').trim();
// Procura o talão do QR entre os guardados ({ nif, data, numero_fatura, atcud, total }): mesma loja e
// mesmo dia (ou mesmo código único). A MESMA regra decide no telefone e no servidor.
export function acharTalao(qr, guardados) {
  if (!qr) return null;
  return (guardados || []).find((g) => soNif(g.nif) === qr.nif
    && (String(g.data || '').slice(0, 10) === qr.dia || (qr.atcud && g.atcud))
    && mesmoDocumento(qr, { atcud: g.atcud, numero_fatura: g.numero_fatura, total_impresso: g.total })) || null;
}
// Nome da loja de um NIF: o mais usado nos talões já guardados.
export function lojaPeloNif(nif, guardados) {
  const n = {};
  for (const g of guardados || []) if (g.loja && soNif(g.nif) === nif) n[g.loja] = (n[g.loja] || 0) + 1;
  return Object.keys(n).sort((a, b) => n[b] - n[a])[0] || null;
}
