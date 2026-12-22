// Talão digital do site do Lidl (lidl.pt › Talões) → formato `dados` do persist. Puro.
// Entrada, tirada da página por scripts/lidl_site_pagina.js (sem NIF do comprador nem cartão):
//   { instante:'2026-12-16T10:20:44', numero:'FS …', atcud:'…', total:30.7, linhas:['BANANA 1,26 B', '1,136 kg x 1,11 EUR/kg', …] }
// Uma linha que não se reconhece LANÇA: melhor não gravar do que gravar um talão incompleto.
const IVA = { A: 0.23, B: 0.06, C: 0.13, D: 0, F: 0 }; // D = cabaz com IVA zero (2023-04 a 2024-01); F = depósito (não sujeito)
const num = (s) => Number(s.replace(',', '.'));
const cent = (v) => Math.round(v * 100) / 100;

// Linhas da zona dos produtos → itens. As mesmas no site e na imagem partilhada (talaoImagem.js).
export function itensDasLinhas(linhas) {
  const itens = [];
  for (const bruta of linhas || []) {
    const l = String(bruta).replace(/\s+/g, ' ').trim();
    if (!l || l === 'EUR' || /^-+$/.test(l)) continue; // cabeçalho da coluna e separadores
    const ult = itens.at(-1);
    let m;
    if ((m = /^(\d+,\d{3}) kg x (\d+,\d\d) EUR\/kg$/.exec(l)) && ult) ult.linha_peso = `${m[1]} kg x ${m[2]} EUR/kg`;
    else if ((m = /^(\d+) x (\d+,\d\d)$/.exec(l)) && ult) { ult.quantidade = Number(m[1]); ult.preco_unitario = num(m[2]); } // "2 x 0,65" por baixo do nome
    else if ((m = /^(.*\D) ?-(\d+,\d\d)$/.exec(l.replace('%', '% '))) && ult) {
      ult.desconto_direto = cent(ult.desconto_direto + num(m[2]));
      if (/^DESCONTO \d+ ?%/i.test(l)) ult.is_clearance = true; // etiqueta de fim de validade
    } else if ((m = /^(.+?) (?:(\d+,\d\d) x ?(\d+) )?(\d+,\d\d) ([ABCDF])$/.exec(l))) {
      itens.push({
        descricao_original: m[1], linha_peso: null, quantidade: m[3] ? Number(m[3]) : 1, preco_unitario: m[2] ? num(m[2]) : null,
        valor: num(m[4]), taxa_iva: IVA[m[5]], desconto_direto: 0, is_clearance: false,
        is_non_product: m[5] === 'F' || /^(saco (de (papel|pl[aá]stico)|reutiliz[aá]vel)|dep[oó]sito\b)/i.test(m[1]),
      });
    } else throw new Error(`linha não reconhecida: ${l}`);
  }
  return itens;
}

export function talaoDoSite(t) {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(t?.instante || '') || !/^F[STR] \S+\/\d+$/.test(t?.numero || '') || !(t.total > 0)) {
    throw new Error('cabeçalho incompleto');
  }
  const itens = itensDasLinhas(t.linhas);
  const soma = cent(itens.reduce((s, i) => s + i.valor - i.desconto_direto, 0));
  if (!itens.length || Math.abs(soma - t.total) > 0.005) throw new Error(`a soma (${soma}) não bate com o total (${t.total})`);
  return {
    loja: { cadeia: 'Lidl', nome: 'Lidl', nif: '503340855' }, data_compra: t.instante, numero_fatura: t.numero,
    atcud: /^[A-Z0-9]{8}-\d+$/.test(t.atcud || '') ? t.atcud : null, total_impresso: t.total, desconto_global: 0, iva: 0, itens,
  };
}
