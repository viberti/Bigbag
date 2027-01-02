// Camada 1 — extrair formato/quantidade da descrição e calcular preco_por_base.
// Determinístico e testável. preco_por_base (€/kg, €/L, €/un) é o que torna a
// comparação entre lojas correta (itens a peso e formatos diferentes).

const num = (s) => Number(String(s).replace(',', '.'));

// Converte (valor, unidade) → { unidade_base, valor } na base kg/L.
function paraBase(valor, unidade) {
  const u = unidade.toLowerCase();
  if (u === 'kg' || u === 'k' || u === 'kgs') return { unidade_base: 'kg', valor }; // "2K" = 2 kg (arroz, feijão…)
  if (u === 'g' || u === 'gr' || u === 'grs') return { unidade_base: 'kg', valor: valor / 1000 };
  if (u === 'l' || u === 'lt') return { unidade_base: 'L', valor };
  if (u === 'ml') return { unidade_base: 'L', valor: valor / 1000 };
  if (u === 'cl') return { unidade_base: 'L', valor: valor / 100 };
  return { unidade_base: 'un', valor };
}

// Extrai o formato a partir da descrição. Tenta os padrões do mais específico
// ao mais geral. Devolve { unidade_base, formato_valor, quantidadeKg?, precoKg? }.
// Sem tamanho escrito devolve "1 un": no talão a linha é mesmo uma unidade comprada. Num CATÁLOGO isso
// seria um tamanho inventado → lá usa-se `formatoEscrito` (null quando não está escrito).
export const extrairFormato = (descricao) => formatoEscrito(descricao) || { unidade_base: 'un', formato_valor: 1 };

export function formatoEscrito(descricao) {
  // Gralhas de impressão/leitura: "1OUN" (letra O) = 10 un; "025 LT" (sem vírgula) = 0,25 L.
  const s = String(descricao || '')
    .replace(/(\d)O(?=\s*UN)/gi, '$10')
    .replace(/(^|[^\d.,])0(\d{2})(?=\s*(?:lt|l|kg)\b)/gi, '$10,$2');
  const f = formatoDe(s);
  if (!f) return null;
  // "SACOS LIXO 30L 20UN", "SABONETE 90G 3UN": o tamanho manda, mas a contagem não se perde.
  if (f.unidade_base !== 'un') {
    const n = num(s.match(/(\d+)\s*uni?(?:d(?:ades?)?)?\b/i)?.[1] ?? 0);
    if (n > 1) f.contagem = n;
  }
  return f;
}

// Comparam-se À UNIDADE mesmo que a linha traga peso/volume: o "53-63G" do ovo é o calibre, o
// "90G" do sabonete o peso da barra, os "30L" do saco do lixo a capacidade. "Massa com ovo",
// "ovo líquido" e "sabonete líquido" são a peso/volume, por isso ficam de fora.
// Nos talões a preposição cai ("CREME OVO", "CLARA OVO"): no singular, só conta no início do nome.
const OVOS = /^\s*ovo\b(?!\s+l[ií]quid)|(?<!\b(?:com|c\/|de|e)\s*)\bovos\b(?!\s+l[ií]quid)|\bd[uú]zias?\b/i;
const CAPSULAS = /(?<![\wà-ú])c[aá]psulas?\b|\bcaps\b/i;
const SACOS_LIXO = /\bsacos?\b.*\blixo\b|\blixo\b.*\bsacos?\b/i;
const SABONETE = /\bsabonetes?\b(?!\s+l[ií]quid)/i;
// Papel higiénico e rolos de cozinha vendem-se em pacotes de N rolos (as toalhitas húmidas não são rolos).
const ROLOS = /\bpap(?:el)?\.?\s*hig(?!.*h[uú]mid)|^\s*ph\b|\b(?:rolos?|rl)\s+(?:de\s+)?coz/i;
// Vendidos em caixas de N: sem saber o N, o preço da caixa NÃO é o preço da unidade.
export const vendidoEmCaixa = (nome) => [OVOS, CAPSULAS, SACOS_LIXO, ROLOS].some((r) => r.test(String(nome || '')));
// O petisco do cachorro compra-se por pacote: o preço por kg não diz nada (dono, 2027-01-02). A ração continua por kg.
const PETISCO = /\b(?:sticks?|snacks?|palitos?)\s+dent[aá](?:l|is|rios?)(?![a-zà-ú])|\bdental\s+sticks?\b|\b(?:biscoitos?|petiscos?|snacks?)\s+(?:de|para|p\/)\s*(?:c[aã]o|c[aã]es|cachorros?|gatos?)(?![a-zà-ú])/i;
export const comparaPorUnidade = (nome) => vendidoEmCaixa(nome) || SABONETE.test(String(nome || '')) || PETISCO.test(String(nome || ''));

function formatoDe(s) {

  // 1) Item a peso, com €/kg impresso: "0,540 kg x 6,19 EUR/kg" ou "… 1,20 €/kg"
  // (o "x" pode faltar; aceita "EUR/kg" e "€/kg").
  let m = s.match(/(\d+[.,]\d+)\s*kg\s*[x×X]?\s*(\d+[.,]\d+)\s*(?:eur|€)\s*\/\s*kg/i);
  if (m) {
    const quantidadeKg = num(m[1]);
    return { unidade_base: 'kg', formato_valor: quantidadeKg, quantidadeKg, precoKg: num(m[2]) };
  }

  // 1b) Peso SEM unidades explícitas (VLM às vezes omite): "1,170 X 1,29" =
  // kg × €/kg. Exige vírgula decimal em ambos (distingue de multipacks "4X115G").
  m = s.match(/(\d+,\d{2,3})\s*[x×X]\s*(\d+,\d{1,2})(?!\d)/);
  if (m) {
    const quantidadeKg = num(m[1]);
    return { unidade_base: 'kg', formato_valor: quantidadeKg, quantidadeKg, precoKg: num(m[2]) };
  }

  // 1c) €/kg ou €/L IMPRESSO explicitamente, em QUALQUER ordem (a fonte mais
  // fiável: o preço unitário vem impresso). Apanha leituras mal formadas onde o
  // peso ficou desordenado e os padrões 1/1b falham — ex.: Lidl mal-lido
  // "BANANA B kg x1,056 1,19 EUR/kgEUR".
  m = s.match(/(\d+[.,]\d+)\s*(?:eur|€)\s*\/\s*(kgs?|lt?)/i);
  if (m) {
    if (/^l/i.test(m[2])) return { unidade_base: 'L', formato_valor: null, precoL: num(m[1]) };
    return { unidade_base: 'kg', formato_valor: null, precoKg: num(m[1]) };
  }

  // 2) Multipack: "4X115G", "2 x 1L", "6*1L" e "3*200ML" (Continente usa "*").
  m = s.match(/(\d+)\s*[x×X*]\s*(\d+(?:[.,]\d+)?)\s*(kgs|kg|k|grs|gr|g|ml|cl|lt|l)\b/i);
  if (m) {
    const n = num(m[1]);
    const base = paraBase(num(m[2]), m[3]);
    return { unidade_base: base.unidade_base, formato_valor: round3(n * base.valor) };
  }

  // 2b) Multipack ao contrário: "1LT*6", "200ML X4". Só contagem inteira (o "x 6,59" é um preço).
  m = s.match(/(\d+(?:[.,]\d+)?)\s*(kgs|kg|grs|gr|g|ml|cl|lt|l)\s*[x×X*]\s*(\d{1,2})(?![\d.,]|\s*(?:eur|€|cm|mm|kg|g|ml|cl|l)\b)/i);
  if (m && num(m[3]) >= 2) {
    const base = paraBase(num(m[1]), m[2]);
    return { unidade_base: base.unidade_base, formato_valor: round3(num(m[3]) * base.valor) };
  }

  // 2c) Embalagem com oferta: "120+30G" = 150 g
  m = s.match(/(\d+)\s*\+\s*(\d+)\s*(grs|gr|g|ml|cl)\b/i);
  if (m) {
    const base = paraBase(num(m[1]) + num(m[2]), m[3]);
    return { unidade_base: base.unidade_base, formato_valor: round3(base.valor) };
  }

  // 3) Formato simples: "425GR", "250G", "1,5L", "330 ML", "2K" (=2 kg, arroz/feijão).
  m = s.match(/(\d+(?:[.,]\d+)?)\s*(kgs|kg|k|grs|gr|g|ml|cl|lt|l)\b/i);
  if (m) {
    const base = paraBase(num(m[1]), m[2]);
    return { unidade_base: base.unidade_base, formato_valor: round3(base.valor) };
  }

  // 4) Unidades: "16UN"
  m = s.match(/(\d+)\s*uni?(?:d(?:ades?)?)?\b/i);
  if (m) return { unidade_base: 'un', formato_valor: num(m[1]) };

  // 4a) Contagens próprias do produto: "10 CAP" (cápsulas); rolos "9R", "4R 2F" e compactos
  // "2=4" (2 compactos valem 4 normais: conta-se o equivalente, como em "3=9 UN");
  // wraps "6X25 CM" (6 de 25 cm); bebida "LATA 33" / "TP 25" (cl).
  m = s.match(/\b(\d{1,3})\s*c[aá]p(?:s|sulas?)?\b/i);
  if (m && num(m[1]) > 1) return { unidade_base: 'un', formato_valor: num(m[1]) };
  if (ROLOS.test(s)) {
    m = s.match(/\bpack\s*(\d{1,2})\b/i); // "PACK 18-36": o talão cobra 18 × 0,383
    if (m && num(m[1]) > 1) return { unidade_base: 'un', formato_valor: num(m[1]) };
    m = s.match(/\b(\d{1,2})\s*[=-]\s*(\d{1,2})\b/);
    if (m && num(m[2]) > num(m[1])) return { unidade_base: 'un', formato_valor: num(m[2]) };
    m = s.match(/\b(\d{1,2})\s*(?:r|rolos?)\b/i);
    if (m && num(m[1]) > 1) return { unidade_base: 'un', formato_valor: num(m[1]) };
  }
  m = /\b(?:wraps?|tortil\w*)\b/i.test(s) && s.match(/\b(\d{1,2})\s*[xX×]\s*\d{2}\s*cm\b/i);
  if (m) return { unidade_base: 'un', formato_valor: num(m[1]) };
  m = s.match(/\b(?:lata|tp)\s*(20|25|33|50)\s*$/i);
  if (m) return { unidade_base: 'L', formato_valor: num(m[1]) / 100 };

  // 4b) Pacotes por CONTAGEM (ovos, dúzias) → normaliza a €/unidade, para
  // comparar pacotes de 6/12/18/24 entre lojas de forma justa.
  m = s.match(/(\d+)\s*dz\b/i);
  if (m) return { unidade_base: 'un', formato_valor: num(m[1]) * 12 }; // "2DZ" = 24
  if (/meia\s*d[uú]zia/i.test(s)) return { unidade_base: 'un', formato_valor: 6 };
  if (/\bd[uú]zia\b/i.test(s)) return { unidade_base: 'un', formato_valor: 12 };
  m = s.match(/(\d+)\s*ovos?\b/i) || s.match(/\bovos?\s+(\d+)\b/i); // "24 OVOS", "OVOS 18"
  if (m) {
    const n = num(m[1]);
    if (n >= 4 && n <= 60) return { unidade_base: 'un', formato_valor: n };
  }

  // "OVO L EMB DZ" (dúzia sem número) e "OVOS … GEMA 18" (contagem no fim, longe de "ovos")
  if (/\bovos?\b/i.test(s)) {
    if (/\bdz\b/i.test(s)) return { unidade_base: 'un', formato_valor: 12 };
    m = s.match(/\bovos\b.*\s(6|10|12|15|18|20|24|30)\s*$/i);
    if (m) return { unidade_base: 'un', formato_valor: num(m[1]) };
  }

  // 5) Sem formato
  return null;
}

// Calcula preco_por_base a partir do item (preco_liquido, quantidade) e formato.
// `unidadeAlvo` = a unidade de comparação AUTORITATIVA do SKU. Sem ela, usa a do
// formato (retrocompatível). Com ela, TODOS os itens do mesmo produto comparam na
// MESMA base — e se o alvo é peso/volume mas a descrição não traz peso/volume,
// devolve null (incomputável honesto) em vez de um €/embalagem enganador.
export function precoPorBase({ preco_liquido, quantidade = 1 }, formato, unidadeAlvo) {
  const liq = Number(preco_liquido);
  if (!Number.isFinite(liq)) return null;
  const q = Number(quantidade) || 1;
  const alvo = unidadeAlvo || formato.unidade_base;

  if (alvo === 'kg' || alvo === 'L') {
    // Preço por base IMPRESSO (€/kg ou €/L) → usa o valor da fatura (mais fiável).
    if (formato.precoKg != null && alvo === 'kg') return round4(formato.precoKg);
    if (formato.precoL != null && alvo === 'L') return round4(formato.precoL);
    // Peso/volume NO FORMATO (ex.: "250G", "900G"): €/base. `quantidade` é o nº de
    // EMBALAGENS — mas extrações antigas gravaram o peso lá (q=0,25 p/ 250g); um q
    // fracionário não é nº de embalagens, por isso conta como 1 (evita dupla contagem).
    if (formato.unidade_base === alvo && formato.formato_valor > 0) {
      const embalagens = q >= 1 ? q : 1;
      return round4(liq / (formato.formato_valor * embalagens));
    }
    // Sem peso no formato mas `quantidade` fracionária = PESO de balcão na própria
    // quantidade (ex.: "ALPERCE" 0,514 kg) → €/base = preço / peso.
    if (q > 0 && q < 1) return round4(liq / q);
    return null;
  }
  // alvo 'un': se o formato traz contagem do pacote (ex. 16UN), €/unidade
  // individual; senão, €/unidade comprada.
  // Várias embalagens iguais (2 × "OVOS 12UN") multiplicam a contagem; quando a própria contagem foi
  // lida como quantidade ("24 OVOS" → q=24) não se conta duas vezes.
  const pack = contagemDoFormato(formato);
  const n = pack ? pack * (Number.isInteger(q) && q > 1 && q < pack ? q : 1) : q;
  return n > 0 ? round4(liq / n) : null;
}

// "LEITE 6*1L", "1LT*6", "AGUA 6X1,5L": a linha é UMA embalagem, mas quem compra leva 6 garrafas —
// cada uma é o próprio produto, que também se vende solto. (As minis "6X200ML" não: ali o produto é
// o pacote.) Devolve quantas vêm na embalagem, ou 1.
export function pecasSoltas(descricao) {
  const s = String(descricao || '');
  let m = s.match(/\b(\d{1,2})\s*[x×X*]\s*(\d(?:[.,]\d+)?)\s*(?:lt|l)\b/i);
  let n = m && num(m[1]), litros = m && num(m[2]);
  if (!m) {
    m = s.match(/\b(\d(?:[.,]\d+)?)\s*(?:lt|l)\s*(?:[x×X*]\s*(\d{1,2})|\s(6))(?![\d.,])\b/i);
    n = m && num(m[2] || m[3]); litros = m && num(m[1]);
  }
  return m && n >= 2 && n <= 24 && litros >= 0.9 ? n : 1;
}

// Igual, mas também quando o talão só diz "LEITE MEIO GORDO 5,16" e a auto-correção já deduziu que são
// 6 L (ppb_inferido). `pago` = preço de UMA embalagem, com IVA. Só líquidos em garrafa/pacote de ~1 L.
export function pecasDaLinha({ descricao, pago, ppb, inferido, unidade, formato }) {
  const n = pecasSoltas(descricao);
  if (n > 1 || !Number(inferido) || unidade !== 'L' || !(Number(ppb) > 0)) return n;
  const fv = Number(formato) || 1;
  const q = Number(pago) / Number(ppb) / fv;
  const r = Math.round(q);
  return fv >= 0.9 && fv <= 2 && r >= 2 && r <= 24 && Math.abs(q - r) < 0.03 ? r : 1;
}

// Nº de peças da embalagem que a própria linha declara (ou null).
export function contagemDoFormato(f) {
  if (f.unidade_base === 'un') return f.formato_valor > 1 ? f.formato_valor : null;
  return f.contagem ?? null;
}

const round3 = (v) => Math.round(v * 1000) / 1000;
const round4 = (v) => Math.round(v * 10000) / 10000;

// Peso (kg) de uma linha pesada ("1,185 kg x 1,19 EUR/kg"), para MOSTRAR no talão. Com €/kg impresso, a conta tem de
// bater com o valor pago (antes ou depois do desconto): se não bate, o peso foi mal lido e não se mostra.
const N_PESO = '(\\d+(?:[.,]\\d+)?)';
const RE_PESADA = [new RegExp(`^\\s*${N_PESO}\\s*kg\\s*[x×*]?\\s*${N_PESO}`, 'i'), new RegExp(`^\\s*${N_PESO}\\s*[x×*]\\s*${N_PESO}`, 'i'),
  new RegExp(`\\bkg\\s*[x×*]?\\s*${N_PESO}\\s+${N_PESO}\\s*(?:eur|€)`, 'i')];
export function pesoDaLinha({ linha_peso, preco, desconto, unidade }) {
  const l = String(linha_peso || ''); const num = (x) => Number(x.replace(',', '.'));
  if (!l || (unidade && unidade !== 'kg')) return null; // "15 kg x 0,15" no pão são 15 pães
  const so = l.match(new RegExp(`^\\s*${N_PESO}\\s*kg\\s*$`, 'i'));
  if (so) return num(so[1]) || null;
  for (const re of RE_PESADA) {
    const m = l.match(re); if (!m) continue;
    const kg = num(m[1]), conta = kg * num(m[2]);
    if (kg > 0 && [0, Number(desconto) || 0].some((d) => Math.abs(conta - (Number(preco) + d)) < 0.02)) return kg;
  }
  return null;
}
