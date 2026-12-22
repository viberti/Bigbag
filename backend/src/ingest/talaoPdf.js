// Leitura dos talões em PDF por REGRAS, sem IA (2026-12-22). O PDF digital traz o texto exato; cada cadeia
// imprime sempre da mesma maneira. Lê os que conhece (Pingo Doce, Continente, Mercadona 2.ª via) e só devolve
// um resultado se perceber TODAS as linhas da zona dos produtos E as contas impressas no talão fecharem.
// À mínima dúvida devolve null e o talão vai para a IA, como antes. Puro: recebe as linhas (pdf.js).
// Cadeia nova ou formato mudado → um caso em test/talaoPdf.test.mjs (dados inventados: o repo é público).
import { normalizarItens } from './normalize.js';

const VAL = String.raw`(\d{1,3}(?:\.\d{3})*,\d{2})`;
const num = (s) => Number(String(s).replace(/\./g, '').replace(',', '.'));
const cent = (n) => Math.round(n * 100);
const re = (s) => new RegExp(`^${s}$`);
const RE = {
  total: re(String.raw`TOTAL(?: A PAGAR)? ${VAL}`),
  // Pingo Doce: "C MACA GALA KG 0,440 X 1,99 0,88" · "E FIAMBRE 2 X 2,69 5,38" · "E CANELA 0,59"
  pdItem: re(String.raw`([A-Z]) (.+?)(?: (\d+(?:,\d{3})?) X ${VAL})? ${VAL}`),
  pdPoupanca: re(String.raw`Poupança Imediata \(${VAL}\)`),
  pdExtra: re(String.raw`Saldo Pingo Doce \(${VAL}\)`),
  pdIva: re(String.raw`([A-Z]) (\d+)% ${VAL} ${VAL} ${VAL}`),
  // Continente: "(A) SKYR 1,65" · nome sozinho e "3 X 1,69 5,07" na linha de baixo
  coItem: re(String.raw`\(([A-Z])\) (.+?) ${VAL}`),
  coNome: re(String.raw`\(([A-Z])\) (.+)`),
  coQtd: re(String.raw`(\d+(?:,\d{3})?) X ${VAL} ${VAL}`),
  // vale de doação, fora do IVA: "IS VALE BANCO ALIMENTAR 1 EURO 1,00" (sem parênteses)
  coVale: re(String.raw`(IS) (VALE .+?) ${VAL}`),
  coIvaIs: re(String.raw`IS ${VAL} 0,00 ${VAL}`),
  coDesc: re(String.raw`(?:POUPANCA|DESCONTO DIRETO) ${VAL}`),
  coIva: re(String.raw`\(([A-Z])\) (\d+),\d{2}% ${VAL} ${VAL} ${VAL}`),
  // Mercadona: "3 HAMBÚRGUER 4,00 12,00 B" · "1 LARANJA" e "0,566 kg 1,85 €/kg 1,05 B" na linha de baixo
  meItem: re(String.raw`(\d+) (.+?)(?: ${VAL})? ${VAL} ([A-Z])`),
  meNome: re(String.raw`1 (.+)`),
  mePeso: re(String.raw`(\d+,\d{3}) kg ${VAL} €\/kg ${VAL} ([A-Z])`),
};

// Alguns PDFs do Pingo Doce declaram mal o alfabeto: "PĂO", "Distribuiçăo", "Condiçőes", "nş".
const TROCADAS = { ă: 'ã', Ă: 'Ã', ő: 'õ', Ő: 'Õ', ş: 'º', Ş: 'ª' };
const limpar = (l) => String(l).replace(/[ăĂőŐşŞ]/g, (c) => TROCADAS[c]).replace(/\s+/g, ' ').trim();

// Saco da caixa, depósito e taxa não são produtos; saco do lixo é. Outro "SACO …" → null (não se adivinha).
export function ehTaxaOuSaco(nome) {
  if (/^(VALOR DE )?DEP[OÓ]SITO\b|^TARA\b|^TAXA\b/i.test(nome)) return true;
  if (!/^SACOS?\b/i.test(nome)) return false;
  if (/LIXO|CONGEL|DOGGY|HIGI|P[AÃ]O\b/i.test(nome)) return false;
  return /PAPEL|PL[AÁ]S|REUT|RECICL|COMPRAS/i.test(nome) ? true : null;
}

class NaoPercebo extends Error {}
const desisto = (porque) => { throw new NaoPercebo(porque); };
const exigir = (ok, porque) => { if (!ok) desisto(porque); };
const soma = (its, f) => its.reduce((s, i) => s + cent(f(i) || 0), 0);
const acha = (ls, r) => { for (const l of ls) { const m = r.exec(l); if (m) return m; } return null; };

function novoItem(nome, valor, codigo, extra = {}) {
  const np = ehTaxaOuSaco(nome);
  exigir(np !== null, `saco por classificar: ${nome}`);
  // "24 OVOS FRESCOS": compara-se ao ovo (a limpeza do nome tira o 24, que assim não se perde)
  const ovos = /^(\d{1,2}) OVOS\b/i.exec(nome);
  if (ovos) extra = { quantidade: Number(ovos[1]) * (extra.quantidade || 1) };
  return { descricao_original: nome, ean: null, quantidade: 1, peso_kg: null, preco_base_impresso: null, preco_unitario: null,
    valor: num(valor), taxa_iva: null, desconto_direto: 0, is_clearance: false, is_non_product: np, codigo, ...extra };
}
// "2 X 2,69" = 2 unidades. "0,440 X 1,99" = peso × €/kg. "16,000 X 0,15" = 16 peças, não 16 kg.
function multiplicador(qtd, unit, valor, nome) {
  const q = num(qtd); const u = num(unit);
  exigir(q > 0 && Math.abs(q * u - num(valor)) < 0.011, `conta da linha não bate: ${nome}`);
  if (qtd.includes(',') && (!Number.isInteger(q) || /\bKG$/i.test(nome))) return { peso_kg: q, preco_base_impresso: u };
  return q > 1 ? { quantidade: q, preco_unitario: u } : {};
}
// Tabela do IVA: dá a taxa de cada código e, melhor, uma segunda conta independente por taxa.
function aplicarIva(itens, tabela, { conferir, liquido }) {
  exigir(tabela.size > 0, 'sem tabela de IVA');
  for (const it of itens) { exigir(tabela.has(it.codigo), `código de IVA ${it.codigo} fora da tabela`); it.taxa_iva = tabela.get(it.codigo).taxa; }
  if (conferir) for (const [cod, { total }] of tabela) exigir(Math.abs(soma(itens.filter((i) => i.codigo === cod), liquido) - cent(total)) <= 1, `IVA ${cod} não bate`);
}
const lerIva = (ls, r) => new Map(ls.map((l) => r.exec(l)).filter(Boolean).map((m) => [m[1], { taxa: Number(m[2]) / 100, total: num(m[5]) }]));
const instante = (m) => (m ? `${m[1]}-${m[2]}-${m[3]}T${m[4]}:00` : desisto('sem data e hora'));
const atcudDe = (ls) => acha(ls, /^ATCUD: ?([A-Z0-9]{6,}-\d+)$/)?.[1] ?? null;
const nifDe = (m) => (m ? m[1] : null);
const zona = (ls, de, ate) => {
  const a = ls.findIndex((l) => de.test(l)); const b = ls.findIndex((l, i) => i > a && ate.test(l));
  exigir(a >= 0 && b > a, 'não achei a zona dos produtos');
  return [ls.slice(a + 1, b), ls.slice(b)];
};
// Como foi pago: só o que não deixa dúvida; dois meios (cartão + saldo) → o cartão, que é o dinheiro que saiu.
function pagamento(ls) {
  if (ls.some((l) => re(`MB ?WAY ${VAL}`).test(l))) return 'mbway';
  if (ls.some((l) => re(`(?:Multibanco|Cartao Credito|Cartao Debito|CARTÃO BANCÁRIO) ${VAL}`).test(l))) return 'cartao';
  if (ls.some((l) => re(`(?:Numerario|Numerário|Dinheiro|NUMERÁRIO|EFETIVO) ${VAL}`).test(l))) return 'dinheiro';
  return ls.some((l) => re(`(?:Saldo EDP|Parceria EDP) ${VAL}`).test(l)) ? 'outro' : null;
}

function pingoDoce(ls) {
  const [prods, resto] = zona(ls, /^Artigos$/, /^Resumo$/);
  const itens = []; let extra = 0; let aposItem = false;
  for (const l of prods) {
    let m = RE.pdPoupanca.exec(l);
    if (m) { exigir(aposItem, 'poupança sem produto'); itens.at(-1).desconto_direto += num(m[1]); continue; }
    aposItem = false;
    m = RE.pdExtra.exec(l);
    if (m) { extra += cent(num(m[1])); continue; }
    m = RE.pdItem.exec(l);
    if (m) { itens.push(novoItem(m[2], m[5], m[1], m[3] ? multiplicador(m[3], m[4], m[5], m[2]) : {})); aposItem = true; continue; }
    // o resto só pode ser título de secção: tudo em maiúsculas, sem números
    exigir(l === 'Descontos Extra' || (l === l.toUpperCase() && !/\d/.test(l) && !/^[A-Z] /.test(l)), `linha desconhecida: ${l}`);
  }
  const bruto = num(acha(resto, re(`TOTAL ${VAL}`))?.[1] ?? acha(resto, re(`TOTAL A PAGAR ${VAL}`))?.[1] ?? desisto('sem total'));
  const poup = num(acha(resto, re(String.raw`TOTAL POUPANÇA \(${VAL}\)`))?.[1] ?? '0,00');
  const total = num(acha(resto, re(`TOTAL A PAGAR ${VAL}`))?.[1] ?? desisto('sem total a pagar'));
  exigir(soma(itens, (i) => i.valor) === cent(bruto), 'soma das linhas ≠ total');
  exigir(soma(itens, (i) => i.desconto_direto) + extra === cent(poup), 'soma das poupanças ≠ total de poupança');
  exigir(cent(bruto) - cent(poup) === cent(total), 'total − poupança ≠ a pagar');
  aplicarIva(itens, lerIva(resto, RE.pdIva), { conferir: !extra, liquido: (i) => i.valor - i.desconto_direto });
  return {
    loja: { cadeia: 'Pingo Doce', nome: 'Pingo Doce', nif: nifDe(acha(ls, /NIPC: ?(\d{9})$/)), localizacao: ls[0] },
    numero_fatura: acha(ls, /^Fatura(?: Simplificada)? (F[ST] \S+\/\d+)$/)?.[1],
    data_compra: instante(acha(resto, /^\d+ (\d{4})-(\d{2})-(\d{2}) (\d{2}:\d{2})(?: \d+)+$/)),
    subtotal: bruto, desconto_global: extra / 100, total_impresso: total,
    nif_comprador: nifDe(acha(resto, /^N\. Contribuinte: ?(?:PT)?(\d{9})$/)), itens,
  };
}

function continente(ls) {
  const [prods, resto] = zona(ls, /^IVA DESCRICAO VALOR$/, /^(SUBTOTAL|TOTAL A PAGAR) /);
  const itens = []; let pendente = null;
  for (const l of prods) {
    if (pendente) {
      const m = RE.coQtd.exec(l) || desisto(`depois de "${pendente[2]}" esperava a quantidade: ${l}`);
      itens.push(novoItem(pendente[2], m[3], pendente[1], multiplicador(m[1], m[2], m[3], pendente[2]))); pendente = null; continue;
    }
    let m = RE.coItem.exec(l);
    if (m) { itens.push(novoItem(m[2], m[3], m[1])); continue; }
    m = RE.coNome.exec(l);
    if (m) { pendente = m; continue; }
    m = RE.coDesc.exec(l);
    if (m) { exigir(itens.length, 'poupança sem produto'); itens.at(-1).desconto_direto += num(m[1]); continue; }
    m = RE.coVale.exec(l);
    if (m) { itens.push({ ...novoItem(m[2], m[3], m[1]), is_non_product: true }); continue; }
    if (/^Nao sujeito ou nao tributado$/.test(l) && itens.at(-1)?.codigo === 'IS') continue;
    // saldo ganho para a próxima compra: não mexe no preço desta nem entra no total de poupanças
    if (re(`ACUMULA EM CARTAO ${VAL}`).test(l) && itens.length) continue;
    if (re(`L\\dP\\d .+ ${VAL}`).test(l) && itens.length) continue; // "leve 3, pague 2": o que se poupou, já descontado na linha de cima
    if (/^Aprox\. fim prazo validade$/.test(l)) { exigir(itens.length, 'validade sem produto'); itens.at(-1).is_clearance = true; continue; }
    exigir(/^\D+:$/.test(l), `linha desconhecida: ${l}`);
  }
  exigir(!pendente, 'produto sem preço');
  const total = num(acha(resto, re(`TOTAL A PAGAR ${VAL}`))?.[1] ?? desisto('sem total a pagar'));
  const sub = num(acha(resto, re(`SUBTOTAL ${VAL}`))?.[1] ?? acha(resto, re(`TOTAL A PAGAR ${VAL}`))[1]);
  const cartao = num(acha(resto, re(`Desconto Cartao Utilizado ${VAL}`))?.[1] ?? '0,00');
  exigir(soma(itens, (i) => i.valor) === cent(sub), 'soma das linhas ≠ subtotal');
  exigir(cent(sub) - cent(cartao) === cent(total), 'subtotal − desconto ≠ a pagar');
  // aqui o preço da linha já é o final; a poupança é informativa e tem o seu próprio total
  exigir(soma(itens, (i) => i.desconto_direto) === cent(num(acha(resto, re(`Total de descontos e poupancas ${VAL}`))?.[1] ?? '0,00')), 'soma das poupanças não bate');
  const iva = lerIva(resto, RE.coIva);
  const is = acha(resto, RE.coIvaIs);
  if (is) iva.set('IS', { taxa: 0, total: num(is[2]) });
  aplicarIva(itens, iva, { conferir: !cartao, liquido: (i) => i.valor });
  const doc = acha(ls, /^Nro: ?(F[ST] \S+\/\d+) (\d{2})\/(\d{2})\/(\d{4}) (\d{2}:\d{2})(?: ?\| ?NIF: ?(?:PT)?(\d{9}))?$/) || desisto('sem nº e data');
  const cli = ls.findIndex((l) => /^Cliente:/.test(l));
  // até 2024 o NIF de quem compra vinha sozinho, logo abaixo do nº do documento
  const abaixo = /^NIF: ?(?:PT)?(\d{9})$/.exec(ls[ls.indexOf(doc.input) + 1] || '');
  return {
    loja: { cadeia: 'Continente', nome: ls[0], nif: nifDe(acha(ls.slice(0, 8), /^NIF: ?PT(\d{9})(?:\||$)/)), localizacao: ls[2] },
    numero_fatura: doc[1], data_compra: instante([0, doc[4], doc[3], doc[2], doc[5]]),
    subtotal: sub, desconto_global: cartao, total_impresso: total,
    nif_comprador: doc[6] ?? abaixo?.[1] ?? (cli < 0 ? null : nifDe(acha(ls.slice(cli, cli + 3), /^NIF: ?(?:PT)?(\d{9})$/))), itens,
  };
}

function mercadona(ls) {
  const [prods, resto] = zona(ls, /^Descrição P\. Unit Valor/, /^TOTAL /);
  const itens = []; let pendente = null;
  for (const l of prods) {
    if (pendente) {
      const m = RE.mePeso.exec(l) || desisto(`depois de "${pendente}" esperava o peso: ${l}`);
      exigir(Math.abs(num(m[1]) * num(m[2]) - num(m[3])) < 0.011, `peso não bate: ${pendente}`);
      itens.push(novoItem(pendente, m[3], m[4], { peso_kg: num(m[1]), preco_base_impresso: num(m[2]) })); pendente = null; continue;
    }
    let m = RE.meItem.exec(l);
    if (m) {
      exigir(m[3] || m[1] === '1', `quantidade sem preço unitário: ${l}`);
      itens.push(novoItem(m[2], m[4], m[5], m[3] ? multiplicador(m[1], m[3], m[4], m[2]) : {})); continue;
    }
    m = RE.meNome.exec(l) || desisto(`linha desconhecida: ${l}`);
    exigir(!/\d,\d{2}/.test(m[1]), `linha desconhecida: ${l}`);
    pendente = m[1];
  }
  exigir(!pendente, 'produto sem preço');
  const total = num(acha(resto, RE.total)?.[1] ?? desisto('sem total'));
  exigir(soma(itens, (i) => i.valor) === cent(total), 'soma das linhas ≠ total');
  aplicarIva(itens, lerIva(resto, RE.pdIva), { conferir: true, liquido: (i) => i.valor });
  const topo = ls.filter((l) => !/^\*+/.test(l));
  const fimMorada = topo.findIndex((l) => /^TELEFONE/.test(l));
  exigir(fimMorada > 0 && fimMorada < 5, 'sem morada da loja');
  const d = acha(resto, /^Data de emissão: ?(\d{2})-(\d{2})-(\d{4}) (\d{2}:\d{2})$/) || desisto('sem data');
  return {
    loja: { cadeia: 'Mercadona', nome: 'Mercadona', nif: nifDe(acha(ls, /^NIF: ?(\d{9})$/)), localizacao: topo.slice(0, fimMorada).join(' ') },
    numero_fatura: acha(resto, /^(F[ST] \d+\/\d+)$/)?.[1],
    data_compra: instante([0, d[3], d[2], d[1], d[4]]),
    subtotal: total, desconto_global: 0, total_impresso: total,
    nif_comprador: nifDe(acha(resto, /^NIF: ?(\d{9})$/)), itens,
  };
}

const LEITORES = [
  [/^Pingo Doce - Distribuição Alimentar/, pingoDoce],
  [/^(MODELO )?CONTINENTE HIPERMERCADOS/i, continente], // as lojas Modelo e Bom Dia faturam por outra empresa
  [/^IRMÃDONA SUPERMERCADOS/, mercadona],
];

// → os mesmos campos que a IA devolve (e `atcud`, que o PDF traz escrito) | null = vai para a IA.
export function lerTalaoPdf(linhas, { aviso = console.warn } = {}) {
  const ls = (linhas || []).map(limpar).filter(Boolean);
  const leitor = LEITORES.find(([r]) => ls.slice(0, 15).some((l) => r.test(l)))?.[1];
  if (!leitor) return null;
  try {
    const d = leitor(ls);
    exigir(d.itens.length && d.numero_fatura && d.loja.nif, 'falta produto, nº do documento ou NIF da loja');
    d.iva = 0; // o preço já inclui IVA
    d.forma_pagamento = pagamento(ls);
    d.atcud = atcudDe(ls);
    d.itens = normalizarItens(d.itens.map(({ codigo, ...i }) => ({ ...i, desconto_direto: cent(i.desconto_direto) / 100 })));
    return d;
  } catch (e) {
    if (!(e instanceof NaoPercebo)) throw e;
    aviso(`[talaoPdf] vai para a IA: ${e.message}`);
    return null;
  }
}
