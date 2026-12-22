// Talão digital do Lidl Plus partilhado como IMAGEM, lido sem IA (2026-12-22): letras.js dá as letras, lidlSite.js
// percebe as linhas, e aqui só se aceita o resultado se nenhuma letra for duvidosa e as contas impressas fecharem
// (cada linha, total, pagamento, IVA por taxa, poupança). As contas não protegem os NOMES: para esses vale a FOLGA.
// À mínima dúvida → null, e o talão vai para a IA. Imagem encolhida (<~7 px por letra) dá dúvida: o telefone
// envia estas imagens no tamanho original (v2/talaoFoto.js).
import { readFileSync } from 'node:fs';
import sharp from 'sharp';
import { abrirModelo, lerLetras } from './letras.js';
import { itensDasLinhas } from './lidlSite.js';
import { normalizarItens } from './normalize.js';

// JUÍZO (revisto 2026-12-22, dono: Gustavo). Medido nos 22 talões guardados, cada um lido sem usar as suas próprias
// letras: com estes valores, nenhuma letra errada aceite. Baixar só com nova medição.
export const REGRAS = { folgaMin: 0.12, folgaContexto: 0.25, semelhancaMin: 0.78, proporcaoMin: 2.2 };

let modelo; const oModelo = () => (modelo ??= abrirModelo(JSON.parse(readFileSync(new URL('./letrasLidl.json', import.meta.url), 'utf8'))));

class Duvida extends Error {}
const exigir = (ok, porque) => { if (!ok) throw new Duvida(porque); };
const c100 = (s) => Math.round(Number(String(s).replace(/\./g, '').replace(',', '.')) * 100);
const semAcento = (c) => c.normalize('NFD')[0];
const maiuscula = (c) => c !== c.toLowerCase(), digito = (c) => /\d/.test(c);

// Letras de desenho quase igual (O/0, I/l/1, S/5…) decidem-se pela palavra: só dígitos → o algarismo; sem dígitos →
// a letra, maiúscula ou minúscula como as outras. Palavra mista ("6U", "70GR") não decide nada.
const GEMEAS = ['0O', '1Il', '5S', '8B', '2Z', '1T'];
export function resolverPalavra(letras) {
  const certas = letras.filter((l) => l.folga >= REGRAS.folgaContexto && /[\p{L}\d]/u.test(l.c)).map((l) => l.c);
  const algum = (f) => certas.some(f);
  return letras.map((l) => {
    // "i" ou "í": o acento não muda o produto (os nomes comparam-se sem acentos) → fica sem ele
    if (l.folga < REGRAS.folgaContexto && semAcento(l.c) === semAcento(l.rival)) return { ...l, c: semAcento(l.c), folga: 1 };
    if (l.folga >= REGRAS.folgaContexto || !GEMEAS.some((g) => g.includes(l.c) && g.includes(l.rival))) return l;
    let serve = null;
    if (algum(digito) && !algum((c) => !digito(c))) serve = digito;
    else if (!algum(digito) && algum(maiuscula) && !algum((c) => !maiuscula(c))) serve = maiuscula;
    else if (!algum(digito) && certas.length > 1 && certas.slice(1).every((c) => !maiuscula(c)) && l !== letras[0]) serve = (c) => !digito(c) && !maiuscula(c);
    if (!serve) return l;
    const [a, b] = [serve(l.c), serve(l.rival)];
    return a === b ? l : { ...l, c: a ? l.c : l.rival, folga: 1 };
  });
}
// Uma linha → { txt, duvida }: a primeira letra em que não se confia, se houver.
export function fecharLinha({ txt, letras }) {
  // mancha do JPEG: não se parece com sinal nenhum e está solta, ou passaria por pontuação
  const ocupada = new Set(letras.map((l) => l.i));
  const ls = letras.filter((l) => !(l.s < 0.3 && ('.,:-'.includes(l.c) || (!ocupada.has(l.i - 1) && !ocupada.has(l.i + 1)))));
  const palavras = []; let ant = -9;
  for (const l of ls) { if (l.i !== ant + 1) palavras.push([]); palavras.at(-1).push(l); ant = l.i; }
  const out = Array(txt.length).fill(' '); let duvida = null;
  for (const l of palavras.flatMap(resolverPalavra)) {
    out[l.i] = l.c;
    if (!duvida && (l.folga < REGRAS.folgaMin || l.s < REGRAS.semelhancaMin)) duvida = `"${l.c}" ou "${l.rival}" na casa ${l.i}`;
  }
  return { txt: out.join('').replace(/\s+/g, ' ').trim(), duvida };
}

const iguais = (a, b) => { let n = 0; for (let i = 0; i < Math.max(a.length, b.length); i++) n += a[i] === b[i]; return n / Math.max(a.length, b.length); };
const DESCONTOS = ['Promoção Lidl Plus', 'Promoção'];
// Nas linhas de rótulo fixo (promoção, peso) as letras não contam, só os números: repõe o rótulo e perdoa-lhe as dúvidas.
function linhaDeProduto(l) {
  const f = fecharLinha(l);
  const numeros = (re) => { const x = fecharLinha({ txt: l.txt, letras: l.letras.filter((k) => re(k)) }); exigir(!x.duvida, `${x.duvida}: ${f.txt}`); };
  let m = /^(.+?) ?(-\d+,\d\d)$/.exec(f.txt);
  if (m) {
    const ini = l.txt.trimEnd().length - m[2].length; const rot = DESCONTOS.find((r) => iguais(r, m[1]) >= 0.75);
    if (rot) { numeros((k) => k.i >= ini); return `${rot} ${m[2]}`; }
  }
  m = /^(\d+,\d{3}) \S{2} x (\d+,\d\d) \S{3}\/\S{2}$/.exec(f.txt);
  if (m) { numeros((k) => digito(k.c) || k.c === ','); return `${m[1]} kg x ${m[2]} EUR/kg`; }
  exigir(!f.duvida, `${f.duvida}: ${f.txt}`);
  return f.txt;
}

const NIF = (n) => { const s = [...n].slice(0, 8).reduce((t, d, i) => t + d * (9 - i), 0) % 11; return Number(n[8]) === (s < 2 ? 0 : 11 - s); };

// Linhas de letras → os mesmos campos que a IA devolve. Lança Duvida.
export function talaoDasLinhas(linhas) {
  const ls = linhas.map((l) => ({ l, ...fecharLinha(l) }));
  const certa = (re, porque) => { const x = ls.find((k) => re.test(k.txt)); exigir(x && !x.duvida, `${porque}${x ? `: ${x.duvida}` : ''}`); return re.exec(x.txt); };
  const cab = certa(/^No : (F[STR] \d{9}\/\d{6})$/, 'nº do documento');
  const dia = certa(/Data de Venda: (\d{4})-(\d\d)-(\d\d)$/, 'data');
  const fim = certa(/^\d{4} \d{6}\/\d\d (\d\d)\.(\d\d)\.(\d\d) (\d\d):(\d\d)$/, 'hora');
  exigir(`20${fim[3]}-${fim[2]}-${fim[1]}` === `${dia[1]}-${dia[2]}-${dia[3]}` && +fim[4] < 24 && +fim[5] < 60, 'as duas datas não coincidem');
  const a = ls.findIndex((k) => k.txt === 'EUR'), t = ls.findIndex((k, i) => i > a && /^Total \d/.test(k.txt)), v = ls.findIndex((k, i) => i > t && /Val\.IVA$/.test(k.txt));
  exigir(a > 0 && t > a && v > t, 'zona dos produtos');
  const itens = itensDasLinhas(ls.slice(a + 1, t).map((k) => linhaDeProduto(k.l)));
  exigir(itens.length, 'sem produtos');

  for (const i of itens) {
    const p = /^([\d,]+) kg x ([\d,]+)/.exec(i.linha_peso || '');
    if (p) exigir(Math.abs(Number(p[1].replace(',', '.')) * c100(p[2]) - i.valor * 100) < 1.01, `peso não bate: ${i.descricao_original}`);
    if (i.quantidade > 1) exigir(Math.abs(i.quantidade * i.preco_unitario - i.valor) < 0.005, `quantidade não bate: ${i.descricao_original}`);
    if (p) { i.peso_kg = Number(p[1].replace(',', '.')); i.preco_base_impresso = c100(p[2]) / 100; }
  }
  const liquido = (l) => l.reduce((s, i) => s + Math.round(i.valor * 100) - Math.round(i.desconto_direto * 100), 0);
  const total = c100(certa(/^Total (\d+,\d\d)$/, 'total')[1]);
  exigir(liquido(itens) === total, `soma ${liquido(itens) / 100} ≠ total ${total / 100}`);

  // entre o total e a tabela do IVA: vasilhame devolvido e como se pagou
  let devolvido = 0, pago = 0;
  for (const k of ls.slice(t + 1, v).filter((q) => q.l.letras.length && !/^(.)\1{5,}$/.test(q.txt))) {
    const m = /^(DEPOSITO|MULTIBANCO) (\d+,\d\d)$/.exec(k.txt); exigir(m && !k.duvida, `pagamento: ${k.txt}`);
    if (m[1] === 'DEPOSITO') devolvido += c100(m[2]); else pago += c100(m[2]);
  }
  exigir(pago === total - devolvido, 'pago ≠ total');
  const taxas = ls.slice(v + 1).map((k) => /^([A-F]) (\d+)% \d+,\d\d (\d+,\d\d) \d+,\d\d$/.exec(k.txt)).filter(Boolean);
  exigir(taxas.length && taxas.reduce((s, m) => s + c100(m[3]), 0) === total, 'tabela do IVA');
  for (const m of taxas) exigir(liquido(itens.filter((i) => Math.round(i.taxa_iva * 100) === Number(m[2]))) === c100(m[3]), `IVA ${m[1]} não bate`);

  if (devolvido) itens.push({ descricao_original: 'DEPOSITO', quantidade: 1, preco_unitario: null, valor: -devolvido / 100, taxa_iva: 0, desconto_direto: 0, is_clearance: false, is_non_product: true });
  const nif = ls.find((k) => /^NIF\.{3}: \d{9}$/.test(k.txt) && !k.duvida)?.txt.slice(-9);
  return {
    loja: { cadeia: 'Lidl', nome: 'Lidl', nif: '503340855', localizacao: null },
    numero_fatura: cab[1], data_compra: `${dia[1]}-${dia[2]}-${dia[3]}T${fim[4]}:${fim[5]}:00`,
    subtotal: total / 100, desconto_global: 0, iva: 0, total_impresso: (total - devolvido) / 100,
    nif_comprador: nif && NIF(nif) ? nif : null, forma_pagamento: 'cartao', atcud: null,
    itens: normalizarItens(itens.map(({ linha_peso, ...i }) => ({ ean: null, peso_kg: null, preco_base_impresso: null, ...i }))),
  };
}

export async function lerTalaoImagem(buffer, { aviso = console.warn, letras = oModelo() } = {}) {
  const { width, height } = await sharp(buffer).metadata().catch(() => ({}));
  if (!(height / width >= REGRAS.proporcaoMin)) return null; // uma foto não tem esta forma
  let lidl = false;
  const linhas = await lerLetras(buffer, letras, { parar: (txt, n) => {
    if (/503340855/.test(txt.replace(/O/g, '0'))) lidl = true;
    return (n >= 14 && !lidl) || /\d\d\.\d\d\.\d\d +\d\d:\d\d/.test(txt); // não é um talão do Lidl; ou já se leu a hora, que fecha o que interessa
  } });
  if (!lidl) return null;
  try { return talaoDasLinhas(linhas); } catch (e) {
    aviso(`[talaoImagem] vai para a IA: ${e.message}`); // Duvida, ou linha que lidlSite.js não conhece
    return null;
  }
}
