// Reconciliação determinística da fatura.
// Lida com duas convenções de "valor" (auto-detetadas pelo TOTAL A PAGAR):
//   A) valor já é LÍQUIDO de linha (ex. Continente: a "Poupança" é informativa,
//      já refletida no valor). total ≈ Σ valor − desconto_global.
//   B) valor é BRUTO e o desconto_direto é REAL (ex. Lidl "Promoção -0,20",
//      subtraída de facto). total ≈ Σ(valor − desconto_direto) − desconto_global.
// O preço por item é SEMPRE o impresso na linha; o desconto_global (cartão) NÃO
// é espalhado pelos itens — é um desconto da NOTA, registado à parte. A soma dos
// itens (subtotal líquido) − desconto_global tem de bater com o total impresso.
//
// Entrada: itens[{ valor, desconto_direto?, ... }], { descontoGlobal, totalImpresso }
// Saída:  { itens (com preco_unitario e preco_liquido), subtotal, convencao,
//           totalReconciliado, discrepancia, extracaoBate }

// CUPÃO DA COMPRA espalhado pelas linhas (Lidl Plus "-10€ numa compra mín. de 30€", 2026-12-16): a
// caixa baixa TODAS as linhas na mesma proporção até perfazer o valor do cupão. Não é promoção de
// nenhum produto: o queijo de 7,99 € não passou a custar 6,03 €. É o mesmo caso do Desconto Cartão
// (desconto da NOTA), só que impresso linha a linha → separa-se e vai para o desconto_global.
// Reconhece-se pela TAXA IGUAL em quase todas as linhas (promoções reais têm taxas diferentes e
// só em alguns produtos). Uma linha com desconto MAIOR tem também promoção própria, que fica nela.
// Limiares (juízo): 4 linhas e 80% à mesma taxa. Revisão: 2026-12-16, dono.
const CUPAO_MIN_LINHAS = 4;
const CUPAO_MIN_FRACAO = 0.8;
const cent = (x) => Math.round(x * 100) / 100;
// Puro: linhas [{ valor, desconto }] → { cupao, proprios: [promoção própria por linha] } | null
export function separarCupao(linhas) {
  const uteis = linhas.map((l, i) => ({ i, v: Number(l.valor) || 0, d: Math.abs(Number(l.desconto) || 0) })).filter((l) => l.v > 0);
  const comDesc = uteis.filter((l) => l.d > 0);
  if (comDesc.length < CUPAO_MIN_LINHAS) return null;
  const taxas = comDesc.map((l) => l.d / l.v).sort((a, b) => a - b);
  const mediana = taxas[Math.floor(taxas.length / 2)];
  // a taxa exata sai da soma das linhas típicas (cada uma, sozinha, está arredondada ao cêntimo)
  const folga = 0.025; // arredondamentos da caixa (o último cêntimo vai para uma linha qualquer)
  const tipicas = comDesc.filter((l) => Math.abs(l.d - mediana * l.v) <= folga);
  const taxa = tipicas.reduce((s, l) => s + l.d, 0) / tipicas.reduce((s, l) => s + l.v, 0);
  const iguais = new Set(comDesc.filter((l) => Math.abs(l.d - taxa * l.v) <= folga).map((l) => l.i));
  if (iguais.size < CUPAO_MIN_LINHAS || iguais.size / uteis.length < CUPAO_MIN_FRACAO) return null;
  const proprios = linhas.map((l) => Math.abs(Number(l.desconto) || 0));
  let cupao = 0;
  const comPromo = [];
  for (const l of comDesc) {
    if (iguais.has(l.i)) { proprios[l.i] = 0; cupao += l.d; continue; }
    // a caixa pode arredondar uma linha uns cêntimos para baixo (5,99 € levou 3,13 em vez de 3,17): é cupão na mesma
    if (l.d < taxa * l.v && taxa * l.v - l.d <= 0.01 * l.v) { proprios[l.i] = 0; cupao += l.d; continue; }
    if (l.d < taxa * l.v) continue; // abaixo da taxa: não levou o cupão, o desconto é só dela
    // promoção primeiro, cupão sobre o que sobra: d = p + taxa × (v − p)
    const p = cent((l.d - taxa * l.v) / (1 - taxa));
    proprios[l.i] = p; cupao += l.d - p; comPromo.push(l.i);
  }
  cupao = cent(cupao);
  // os cupões são de valor redondo: o cêntimo estimado a mais volta à única linha com promoção
  const acerto = cent(Math.round(cupao * 2) / 2 - cupao);
  if (comPromo.length === 1 && acerto && Math.abs(acerto) <= 0.05) {
    proprios[comPromo[0]] = cent(proprios[comPromo[0]] - acerto);
    cupao = cent(cupao + acerto);
  }
  return { cupao, proprios };
}

export function distribuirDesconto(itens, { descontoGlobal = 0, totalImpresso, iva = 0 }) {
  const valor = (it) => Number(it.valor || 0);
  const descLinha = (it) => Math.abs(Number(it.desconto_direto || 0));

  const subtotalBruto = itens.reduce((s, it) => s + valor(it), 0);
  const somaDescLinha = itens.reduce((s, it) => s + descLinha(it), 0);
  const candA = subtotalBruto - descontoGlobal;
  const candB = subtotalBruto - somaDescLinha - descontoGlobal;

  // IVA SOMADO (grossista/cash-and-carry, ex. Makro): só é REAL se as linhas não
  // fecharem sozinhas com o total. Num supermercado normal os preços já incluem
  // IVA e Σlinhas − desconto = total; a tabela "Resumo IVA" no rodapé é apenas
  // informativa. Se veio um `iva` mas as linhas JÁ batem com o total, é espúrio
  // (a legenda lida como IVA-somado) → ignora-o, senão o total não fecharia e o
  // preço seria inflado. Guarda aritmético, robusto a erros do LLM.
  let ivaAdd = Number(iva) || 0;
  if (ivaAdd > 0 && totalImpresso != null) {
    const t = Number(totalImpresso);
    const matchSemIva = Math.min(Math.abs(candA - t), Math.abs(candB - t));
    const matchComIva = Math.min(Math.abs(candA - (t - ivaAdd)), Math.abs(candB - (t - ivaAdd)));
    // O IVA só é REAL (grossista) se somá-lo aproximar mais as linhas do total.
    // Se as linhas batem melhor SEM o IVA, ele é espúrio (legenda informativa lida
    // como IVA-somado) → zera. Robusto a pequenos erros de extração (não exige
    // batida exata, só compara qual cenário fica mais perto).
    if (matchSemIva <= matchComIva) ivaAdd = 0;
  }

  // Árbitro = TOTAL SEM o IVA somado (as linhas são sem IVA nos grossistas).
  // Escolhe a convenção cujo candidato lhe fica mais perto.
  const alvo = totalImpresso != null ? Number(totalImpresso) - ivaAdd : subtotalBruto - somaDescLinha - descontoGlobal;
  const convencao = Math.abs(candB - alvo) < Math.abs(candA - alvo) ? 'B' : 'A';

  // Cupão da compra espalhado pelas linhas: só se a leitura fecha (senão não se sabe o que falta).
  const fecha = totalImpresso != null && Math.abs(candB - alvo) < 0.015;
  const cup = convencao === 'B' && fecha ? separarCupao(itens.map((it) => ({ valor: valor(it), desconto: descLinha(it) }))) : null;
  if (cup) {
    descontoGlobal += cup.cupao;
    itens = itens.map((it, i) => ({ ...it, desconto_direto: cup.proprios[i] }));
  }

  // Base líquida por item (antes do desconto global).
  const base = itens.map((it) => (convencao === 'B' ? valor(it) - descLinha(it) : valor(it)));
  const baseSubtotal = base.reduce((s, v) => s + v, 0);
  // O preço de cada item é o que está IMPRESSO na linha (a base líquida da
  // convenção: valor, ou valor − desconto da própria linha), NUNCA raspado pelo
  // desconto global. O "Desconto Cartão"/global é um desconto DA NOTA, aplicado
  // no pagamento — não pertence a produtos específicos, por isso espalhá-lo
  // cêntimo a cêntimo distorcia cada preço (um sumo de 2,49 aparecia como 2,37).
  // Fica registado em desconto_global da fatura; o total reconciliado abaixo
  // confirma que (subtotal − desconto_global) bate com o total impresso.
  const out = itens.map((it, i) => ({
    ...it,
    preco_unitario: valor(it),
    preco_liquido: Math.round(base[i] * 100) / 100,
  }));

  const totalReconciliado = Math.round((baseSubtotal - descontoGlobal + ivaAdd) * 100) / 100;

  // Sinal de qualidade HONESTO: base líquida − desconto_global + IVA somado devia
  // bater com o TOTAL A PAGAR. Se não bater, a extração perdeu/inventou/leu mal um
  // item, um desconto ou o IVA. (Nos talões normais ivaAdd=0 → fórmula original.)
  const discrepancia =
    totalImpresso != null
      ? Math.round((baseSubtotal - descontoGlobal + ivaAdd - Number(totalImpresso)) * 100) / 100
      : 0;

  return {
    itens: out,
    subtotal: subtotalBruto,
    convencao,
    descontoGlobal: cent(descontoGlobal), // EFETIVO: o lido + o cupão que vinha espalhado pelas linhas
    iva: ivaAdd, // IVA somado EFETIVO (0 se espúrio) — para precos_com_iva
    totalReconciliado,
    discrepancia,
    // sem total impresso não há com que comparar: NÃO é 'bate certo', é 'por confirmar'
    semTotal: totalImpresso == null,
    extracaoBate: totalImpresso != null && Math.abs(discrepancia) < 0.015,
  };
}

// Nota de qualidade de uma leitura (menor = melhor), para escolher entre a 1.ª leitura e as
// correções. Uma releitura que PERDE o total nunca ganha a uma que o tem.
export const problemasLeitura = (rec, linhas) =>
  Math.abs(rec.discrepancia) + (linhas?.length || 0) + (rec.semTotal ? 1e6 : 0);

// Validação POR LINHA — 2.ª camada de qualidade, INDEPENDENTE do total da nota.
// Quando a linha mostra um multiplicador explícito (preco_unitario != null e
// quantidade ≥ 2), confirma que quantidade × preco_unitario ≈ valor (total da
// linha). Apanha o erro clássico do multipack — o "valor" lido como o preço
// unitário (ex.: "2 X 0,59" gravado como 0,59 em vez de 1,18) — mesmo quando a
// nota inteira por acaso fecha. Só dispara com multiplicador explícito (evita
// falsos positivos em linhas de 1 unidade ou a peso). Devolve as linhas fora.
export function validarLinhas(itens = []) {
  const fora = [];
  for (const it of itens) {
    const q = Number(it.quantidade) || 1;
    const u = it.preco_unitario == null ? null : Number(it.preco_unitario);
    const v = Math.abs(Number(it.valor) || 0);
    if (q >= 2 && u != null && u > 0) {
      const esperado = Math.round(q * u * 100) / 100;
      if (Math.abs(esperado - v) > 0.02) {
        fora.push({ descricao: String(it.descricao_original || '').slice(0, 40), quantidade: q, preco_unitario: u, valor: v, esperado });
      }
    }
  }
  return fora;
}

// Pista CIRÚRGICA para o loop de auto-correção: dado o resultado da reconciliação
// que não bateu, tenta apontar a LINHA que explica a diferença, em vez de mandar
// o modelo procurar às cegas. Determinístico, barato. Estratégia SEGURA — só por
// CASAMENTO com a discrepância (valor de item / desconto de linha), nunca por
// "valor outlier" (o Makro & cash-and-carry têm itens caros legítimos → falsos
// ponteiros). Sem casamento, dá só a DIREÇÃO (acima/abaixo). Devolve '' se bate.
export function pistaCirurgica(itens = [], discrepancia = 0) {
  const d = Math.round(Number(discrepancia) * 100) / 100;
  if (!d) return '';
  const alvo = Math.abs(d);
  const casa = (x) => Math.abs(Math.abs(Number(x) || 0) - alvo) <= 0.02;
  const nome = (it) => String(it.descricao_original || it.descricao || '').trim().slice(0, 40);

  // 1) um item cujo VALOR casa com a diferença → duplicado (d>0) ou em falta (d<0)
  const porValor = itens.find((it) => casa(it.valor));
  if (porValor) {
    return d > 0
      ? ` PISTA: a diferença (${alvo.toFixed(2)}) é igual ao valor do item "${nome(porValor)}" — ele pode estar DUPLICADO/a mais; confirma se não aparece duas vezes.`
      : ` PISTA: a diferença (${alvo.toFixed(2)}) é igual ao valor do item "${nome(porValor)}" — a sua QUANTIDADE pode ser maior que 1, pode FALTAR um item desse valor, ou esse valor foi lido a menos.`;
  }
  // 2) um desconto de LINHA que casa com a diferença → convenção/desconto mal tratado
  const porDesc = itens.find((it) => Number(it.desconto_direto) && casa(it.desconto_direto));
  if (porDesc) {
    return ` PISTA: a diferença (${alvo.toFixed(2)}) é igual ao desconto da linha "${nome(porDesc)}" — verifica se esse desconto foi contado certo (não a dobrar nem em falta).`;
  }
  // 3) sem casamento exato → só a direção
  return d > 0
    ? ` PISTA: a soma está ${alvo.toFixed(2)} ACIMA do total — provável item DUPLICADO/a mais, ou um desconto não subtraído.`
    : ` PISTA: a soma está ${alvo.toFixed(2)} ABAIXO do total — provável item EM FALTA, uma QUANTIDADE/pack lido a menos (em "N X preço" o valor é o TOTAL da linha), ou um valor lido a menos.`;
}
