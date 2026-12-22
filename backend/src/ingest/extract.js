// Extração de fatura por VLM direto (Abordagem A). Manda a imagem ao modelo
// multimodal e pede JSON estruturado. (Abordagem B — OCR+LLM — entra depois,
// trocável, para comparar; metodo_extracao na fatura regista qual gerou cada
// registo.)
import { visionPrompt, chatCompletion } from '../openrouter.js';
import { normalizarItens } from './normalize.js';
import { config } from '../config.js';
import { lerPdf } from './pdf.js';
import { lerTalaoPdf } from './talaoPdf.js';
import { lerTalaoImagem } from './talaoImagem.js';
import { preProcessarImagem } from './imagem.js';

const PROMPT = `És um extrator de faturas de supermercado português (Continente, Pingo Doce, Mercadona, Aldi, Lidl).
Lê a imagem da fatura (talão térmico, pode estar amassado) e devolve SÓ um objeto JSON, sem texto à volta, sem markdown.

Esquema exato:
{
  "loja": { "cadeia": string, "nome": string, "nif": string|null, "localizacao": string|null }, // localizacao = endereço da LOJA física (topo, logo abaixo da marca), NÃO o da sede fiscal

  "numero_fatura": string|null,     // nº do DOCUMENTO FISCAL do talão — ver regra "NÚMERO DO DOCUMENTO"; null SÓ se mesmo ilegível
  "data_compra": string,            // ISO 8601, ex. "2026-05-22T18:02:00"
  "subtotal": number|null,          // SUBTOTAL antes do desconto global
  "desconto_global": number,        // ex. "Desconto Cartão Utilizado"; 0 se não houver
  "iva": number,                    // IVA ADICIONADO no fim: 0 nos talões normais (o preço já inclui IVA); >0 SÓ em cash-and-carry/grossista (ex. Makro), onde os preços das linhas são SEM IVA e o IVA é somado até ao total
  "total_impresso": number,         // "TOTAL A PAGAR" / "Valor Total" (o valor final pago)
  "nif_comprador": string|null,     // NIF do CLIENTE/consumidor SE impresso ("Contribuinte", "NIF do adquirente", "NIF Cliente" — normalmente junto ao total ou no fim). NÃO é o NIF da loja (esse vai em loja.nif). null se a compra não tem NIF de cliente.
  "forma_pagamento": string|null,   // como foi pago, do rodapé: "dinheiro" | "cartao" | "mbway" | "outro". Rótulos: Numerário/Dinheiro→dinheiro; Multibanco/Cartão/Débito/Crédito/TPA/CARTAO BANCARIO→cartao; MB WAY→mbway. null se não aparecer.
  "itens": [
    {
      "descricao_original": string, // SÓ O NOME do produto, como impresso (ex. "BOL DIGESTIVE AVEIA CNT 425GR"). NÃO incluas aqui peso, preço, €/kg, quantidade nem código de IVA — esses vão nos campos próprios.
      "ean": string|null,           // EAN-13 do artigo SE a linha o trouxer (ver regra "CÓDIGO DE ARTIGO"). Tipicamente cash-and-carry (Makro): a PRIMEIRA coluna "Nº Código Artigo". null se a linha não tiver um EAN.
      "quantidade": number,         // unidades faturadas nesta linha: "24 OVOS"→24, "6 IOGURTES"→6; 1 se não indicado. Item a peso → 1 (o peso vai em peso_kg).
      "peso_kg": number|null,       // (item A PESO) o peso em QUILOS impresso na linha: "0,505 kg x 6,19 EUR/kg" → 0.505. null para itens contados (vendidos à unidade).
      "preco_base_impresso": number|null, // (item A PESO) o PREÇO POR KG impresso: "0,505 kg x 6,19 EUR/kg" → 6.19. null se a linha não mostrar €/kg.
      "preco_unitario": number|null,// preço POR UNIDADE quando a linha o mostra explicitamente: "2 X 0,59"→0,59; coluna "Preço U.V." do grossista. null se não houver multiplicador (compra de 1). NUNCA pôr aqui o total da linha.
      "valor": number,              // TOTAL impresso nessa linha (a coluna à direita). Em "2 X 0,59 … 1,18" o valor é 1,18, NÃO 0,59.
      "taxa_iva": number|null,      // TAXA de IVA deste produto em DECIMAL (0.06, 0.13, 0.23). Resolve-a pelo código no fim da linha + a legenda no corpo da fatura (ver regra). null se não der.
      "desconto_direto": number,    // "Poupança" impressa SOB este item; 0 se não houver
      "is_clearance": boolean,      // true se a linha "Aprox. fim prazo validade" estiver associada a este item
      "is_non_product": boolean     // true SÓ para: saco de TRANSPORTE da caixa (o saco que se paga para levar as compras), taxa/depósito/tara/arredondamento. FALSE para sacos que SÃO o produto comprado — sacos do lixo, de congelação, doggybag, ziplock, etc. são produtos NORMAIS (is_non_product=false)
    }
  ]
}

Regras:
- O NIF da LOJA é o do estabelecimento/vendedor (perto do nome no topo), NÃO o NIF do cliente.
- ENDEREÇO DA LOJA (localizacao): muitos talões têm DOIS endereços. Usa SEMPRE o da LOJA física — o que aparece no TOPO, logo abaixo do nome da marca (ex. na Mercadona: "AV. ANTÓNIO PALHA, 5 …"). NÃO uses o endereço da sociedade/sede fiscal, que aparece mais abaixo, junto ao NIF/"Capital Social"/"S.A."/"Unipessoal, Lda" (ex. "Av. Padre Jorge Duarte 123") — esse é o da empresa, não o da loja.
- CÓDIGO DE ARTIGO POR LINHA ("ean"): alguns talões — sobretudo cash-and-carry como o MAKRO — têm o CÓDIGO DE ARTIGO (um EAN-13, 13 dígitos) como a PRIMEIRA coluna de cada linha de produto (cabeçalho "Nº Código Artigo"). Quando existir, copia-o EXATO para "ean" desse item (só os 13 dígitos). Lê dígito a dígito com atenção. Nos talões normais de supermercado (Continente, Lidl, Pingo Doce, Mercadona, Aldi) as linhas NÃO trazem o EAN do produto (trazem um código interno curto) → "ean": null.
- NÚMERO DO DOCUMENTO ("numero_fatura"): TODO o talão tem um número de documento fiscal — PROCURA-O SEMPRE (no topo ou no rodapé) e quase nunca devolvas null. Rótulos comuns: "Fatura Simplificada", "FS", "Fatura/Recibo", "FR", "Nr.", "Nº", "No:", "Nro:", "Doc:", "Documento". O número costuma ter o formato SÉRIE/NÚMERO (ex.: "FS ARQ214/141059", "FS 70060122026001/053682") ou um código alfanumérico longo junto ao ATCUD/QR no fundo. COPIA-O TAL COMO aparece (com a série e a barra). Só devolve null se a zona estiver mesmo cortada/ilegível.
- DATA DA COMPRA ("data_compra"): usa a data do DOCUMENTO — rótulos "Data de Venda", "Data de emissão", "Data". CUIDADO com a linha do TERMINAL de pagamento (Multibanco/SIBS), que imprime **AA-MM-DD** (ano com 2 dígitos PRIMEIRO, ex.: "26-08-07" = 7 de agosto de 2026) — NÃO a leias como DD-MM-AA. Se a única data visível estiver CORTADA, desfocada ou ilegível (sobretudo o ANO), devolve **null** — NÃO inventes nem adivinhes o ano. Um null é tratado (assume-se a data da captura); um ano errado arquiva a compra anos no passado e desaparece do histórico.
- "Aprox. fim prazo validade" aparece NA LINHA ABAIXO do produto — associa ao item imediatamente acima (is_clearance=true).
- CABEÇALHOS DE SECÇÃO NÃO são parte do nome: alguns talões (Pingo Doce) imprimem o nome da SECÇÃO da loja (MERCEARIA, MERCEARIA + PET FOOD, CONGELADOS, TAKE-AWAY, PADARIA, TALHO, PEIXARIA, FRUTAS E VEGETAIS, LACTICÍNIOS, BEBIDAS, HIGIENE…) numa linha própria ANTES dos itens dessa secção. NUNCA coles esse cabeçalho ao nome do item seguinte.
- Linhas de desconto sob um produto ("Poupança", "Promoção", "Promoção Lidl Plus", "Desconto") pertencem a esse produto: soma a magnitude (positiva) no desconto_direto desse item. NUNCA cries um item separado para um desconto. O "valor" do item é o preço impresso na linha do produto (tal como aparece, mesmo que haja desconto por baixo).
- desconto_global é SÓ a linha de desconto que reduz o SUBTOTAL até ao TOTAL A PAGAR — tipicamente "Desconto Cartão Utilizado"/"Desconto Cartão" (Continente). NÃO contes aqui as poupanças por linha (já vão no desconto_direto do item) NEM a linha-resumo "Total de descontos e poupanças" (é só o somatório das poupanças, informativo) — senão o desconto fica contado a dobrar e o total não fecha. Regra de verificação: SUBTOTAL − desconto_global deve dar o TOTAL A PAGAR; se não der, o desconto_global está errado (provavelmente devia ser 0).
- ITENS A PESO ("0,505 kg x 6,19 EUR/kg"): põe o peso e o €/kg nos CAMPOS PRÓPRIOS — "peso_kg"=0.505 e "preco_base_impresso"=6.19 — e o NOME limpo em "descricao_original" (ex. "MAÇÃ ROYAL GALA", SEM o peso). O "valor" é o PREÇO IMPRESSO na linha do produto (a coluna à direita), e NÃO o resultado de kg × €/kg, que pode diferir por arredondamento. Ex.: linha diz 2,29 € e por baixo "0,618 kg x 3,59 €/kg" → valor=2,29 (não 2,22), peso_kg=0.618, preco_base_impresso=3.59.
- ITEM A PESO EM DUAS LINHAS (comum na Mercadona): o NOME está numa linha e "X,XXX kg  Y,YY EUR/kg" na linha SEGUINTE — são o MESMO item, não dois. Junta-os num só: "descricao_original"=NOME (limpo), "peso_kg"=X,XXX, "preco_base_impresso"=Y,YY, "valor"=total impresso à direita. NUNCA emitas um item cuja descrição seja só "X kg … EUR/kg" sem nome.
- MULTIPACK "N X preço": quando a linha mostra "2 X 0,59" (N unidades ao preço unitário, comum no Continente), o "valor" do item é o TOTAL da linha (a coluna à direita, ex.: 1,18 = 2×0,59) e a "quantidade" é N. NUNCA uses o preço unitário (0,59) sozinho como valor.
- CONTEÚDO DO PACK no NOME ("6*", "4*200", "PACK 18", "1LT*6", "2KG") ≠ quantidade comprada. É o que vem DENTRO da embalagem. Se compraste UMA embalagem, quantidade=1 e preco_unitario=null. Só uma linha de MULTIPLICADOR EXPLÍCITO ("N X preço") ou a coluna "Quant" do grossista significa N embalagens compradas. Ex.: "SUMO … 6* … 2,49" → quantidade=1, valor=2,49 (NÃO quantidade=6).
- COLUNA DE QUANTIDADE (grossistas como o Makro têm uma coluna "Quant"/"Quantidade"): LÊ-A SEMPRE. O "valor" é o TOTAL da linha ("Valor total") e a "quantidade" é o que está na coluna Quant. Ex.: "PASSATA … Preço U.V. 2,59 … Quant 3 … Valor total 7,77" → quantidade=3, valor=7,77. NUNCA deixes "quantidade" a null — se não houver coluna nem indicação, é 1.
- IVA EM GROSSISTAS (cash-and-carry, ex. Makro): nesses talões os preços das linhas são SEM IVA; aparece um "Total s/IVA" (= soma das linhas) e o IVA é somado a seguir até ao "Valor Total". Põe o IVA somado no campo "iva" (ex.: 7,77) e o "Valor Total" em total_impresso. Em talões NORMAIS de supermercado (Continente, Lidl, Pingo Doce, Mercadona, Aldi…) o preço JÁ inclui IVA → iva = 0, MESMO que haja uma tabela "Resumo IVA"/"Taxa … %" no rodapé (é só informativa — decompõe o IVA já incluído; NÃO a somes ao campo iva). VERIFICAÇÃO OBRIGATÓRIA antes de pôr iva>0: se Σ(valores das linhas) − desconto_global JÁ dá o "TOTAL A PAGAR", então iva=0. Só põe iva>0 quando a soma das linhas é MENOR que o total e falta exatamente o IVA para lá chegar (acontece SÓ em cash-and-carry como o Makro, que mostra "Total s/IVA").
- TAXA DE IVA POR PRODUTO ("taxa_iva"): cada linha de produto traz um código de escalão de IVA — pode estar no INÍCIO ou no FIM da linha (VARIA por cadeia). O CORPO/rodapé do talão tem uma LEGENDA/tabela de IVA que mapeia cada código à sua TAXA. Devolve "taxa_iva" por item em DECIMAL (6%→0.06, 13%→0.13, 23%→0.23), resolvendo SEMPRE pela legenda DESTE talão. CRÍTICO: o mesmo símbolo significa taxas diferentes entre cadeias — NÃO uses um mapa fixo. Formatos conhecidos: Continente "(A)"=6% / "(C)"=23% (no início); Lidl letra no FIM, A=23% / B=6%; Mercadona letra no FIM, B=6% / D=23%; Pingo Doce letra no INÍCIO, C=6% / E=23%; Aldi número no FIM, 1=6% / 3=23%; Makro código 4=6% / 2=23%. Em Portugal alimentos básicos (leite, pão, fruta, legumes, ovos) costumam ser 6%, alguns intermédios 13%, não-alimentar 23% — usa isto só como sanidade, a fonte é a legenda. Se não conseguires mapear pela legenda, usa null (NÃO inventes).
- Extrai TODOS os produtos — NÃO saltes nenhuma linha de produto, mesmo que a imagem esteja pouco nítida.
- Não inventes itens nem valores. Se um valor não for legível, usa null no campo numérico desse item e mantém a descrição.
- Ignora a numeração de cabeçalho/rodapé; extrai só as linhas de produto e os totais.
- IGNORA o rodapé de fidelização/cartão e descontos instantâneos: "ACUMULOU NO SEU CARTAO", "DESCONTO CUPAO", "SALDO NO CARTAO", "Saldo de selos", "Selos ganhos", "Já ganhou com o cartão", "PINGO DIRETO"/"Uni PINGO DIRETO" (desconto instantâneo Pingo Doce), cupões lidos/emitidos, pontos. NÃO são itens nem descontos desta compra — não os contes em desconto_global nem em desconto_direto.

FORMATO DA SAÍDA (obrigatório): JSON numa SÓ linha, sem espaços nem quebras de linha. Em cada item escreve SEMPRE "descricao_original" e "valor"; os outros campos do item só quando o valor NÃO é o normal — OMITE o campo se for null, false, 0, ou quantidade 1. Não omitas nenhum ITEM e mantém a ordem impressa: cada nome com o valor da SUA linha. Os campos de fora dos itens escrevem-se todos.`;

// SAÍDA COMPACTA (2026-12-15): o tempo de leitura é quase todo a ESCREVER a resposta. Omitir os
// campos vazios reduziu-o a metade com a mesma qualidade (105 talões, Conceito §4.8). Aqui
// repõem-se os campos omitidos, para o resto do código ver sempre o item completo.
const ITEM_VAZIO = {
  ean: null, quantidade: 1, peso_kg: null, preco_base_impresso: null, preco_unitario: null,
  taxa_iva: null, desconto_direto: 0, is_clearance: false, is_non_product: false,
};
export const completarItens = (itens) => itens.map((it) => ({ ...ITEM_VAZIO, ...it, quantidade: it?.quantidade ?? 1 }));

// Reexportado para o harness de comparação (head-to-head) usar EXATAMENTE o
// mesmo prompt/parser que a ingestão real — comparação justa.
export const PROMPT_EXTRACAO = PROMPT;

export function parseJsonLoose(txt) {
  let s = String(txt).trim();
  // remove cercas de código se vierem
  const fence = s.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fence) s = fence[1].trim();
  // recorta do primeiro { ao último }
  const a = s.indexOf('{');
  const b = s.lastIndexOf('}');
  if (a >= 0 && b > a) s = s.slice(a, b + 1);
  try { return JSON.parse(s); }
  catch (e) {
    // endurecimento: vírgulas finais antes de } ou ] (erro comum de LLM). Se mesmo assim falhar,
    // re-lança (o chamador faz retry — o VLM é não-determinístico e a 2.ª resposta costuma ser válida).
    const limpo = s.replace(/,\s*([}\]])/g, '$1');
    if (limpo !== s) return JSON.parse(limpo);
    throw e;
  }
}

// O modelo escreve primeiro a loja, a data e o total, e só depois os itens. Devolve o cabeçalho
// assim que o total está escrito (o texto pode estar a meio), ou null se ainda não chegou.
export function cabecalhoParcial(texto) {
  const m = /"total_impresso"\s*:\s*(?:null|-?\d+(?:\.\d+)?)\s*(?=[,}])/.exec(texto);
  const ini = texto.indexOf('{');
  if (!m || ini < 0) return null;
  try {
    const d = JSON.parse(`${texto.slice(ini, m.index + m[0].length)}}`);
    return 'itens' in d ? null : d; // itens antes do total: já não há nada a adiantar
  } catch { return null; }
}

// Liga `aoCabecalho` ao fluxo de texto: chama-o UMA vez. Só o erro `duplicada` (talão já
// guardado) interrompe a leitura; outra falha do aviso não pode estragar a leitura.
function avisarCabecalho(aoCabecalho) {
  if (!aoCabecalho) return null;
  let feito = false;
  return async (texto) => {
    if (feito) return;
    const cab = cabecalhoParcial(texto);
    if (!cab) return;
    feito = true;
    try { await aoCabecalho(cab); } catch (e) {
      if (e.duplicada) throw e;
      console.error('[extrair] cabeçalho:', e.message);
    }
  };
}

export async function extrairFatura({ imageBase64, mime, model, timeoutMs, correcao, aoCabecalho }) {
  const aoTexto = avisarCabecalho(aoCabecalho);
  const prompt = correcao ? `${PROMPT}\n\nATENÇÃO — a tua extração anterior não fechou. ${correcao}` : PROMPT;
  const pedir = () =>
    visionPrompt({
      prompt,
      imageBase64,
      mime,
      model: model || config.openrouter.modelExtracao, // imagem → modelo forte
      timeoutMs: timeoutMs || config.openrouter.timeoutExtracaoMs, // fundo: generoso (ver config)
      responseFormat: { type: 'json_object' },
      esforco: correcao ? config.openrouter.esforcoCorrecao : config.openrouter.esforcoExtracao,
      contexto: 'extracao_imagem',
      aoTexto,
    });
  let dados;
  try {
    dados = parseJsonLoose(await pedir());
  } catch (e) {
    if (e.duplicada) throw e;
    dados = parseJsonLoose(await pedir()); // nova tentativa em caso de JSON malformado
  }
  if (!dados || !Array.isArray(dados.itens)) {
    throw new Error('Extração VLM não devolveu itens válidos');
  }
  dados.itens = normalizarItens(completarItens(dados.itens));
  return dados;
}

// A 1.ª leitura é a das regras, se as houve; a IA lê o resto e é quem relê quando há uma correção a pedir.
const comRegras = (regras, ia) => ({
  porRegras: !!regras,
  ler: async (correcao, aoCabecalho) => {
    if (!regras || correcao) return ia(correcao, aoCabecalho);
    try { await aoCabecalho?.(regras); } catch (e) { if (e.duplicada) throw e; console.error('[extrair] cabeçalho:', e.message); }
    return structuredClone(regras);
  },
});

// Leitor de UMA imagem: talão digital do Lidl por regras (talaoImagem.js); tudo o resto pelo VLM.
export async function leitorDeImagem(buffer) {
  let regras = null, img = null;
  try { regras = await lerTalaoImagem(buffer); } catch (e) { console.error('[extrair] regras da imagem:', e.message); }
  return comRegras(regras, async (correcao, aoCabecalho) => {
    img ??= await preProcessarImagem(buffer);
    return extrairFatura({ imageBase64: img.buffer.toString('base64'), mime: img.mime, correcao, aoCabecalho });
  });
}

// Leitor de UM PDF: as regras (talaoPdf.js, sem IA) se conhecerem o formato e as contas fecharem; senão a IA,
// que é também quem relê quando há uma correção a pedir. `porRegras` diz quem leu a 1.ª vez.
export async function leitorDePdf(buffer) {
  const { texto, linhas } = await lerPdf(buffer);
  let regras = null;
  try { regras = lerTalaoPdf(linhas); } catch (e) { console.error('[extrair] regras do PDF:', e.message); }
  return comRegras(regras, (correcao, aoCabecalho) => extrairFaturaDeTexto(texto, { correcao, aoCabecalho }));
}

// Abordagem B — OCR/texto + LLM. Para faturas digitais em PDF (texto já
// extraído). Mesmo esquema/regras; só muda a entrada (texto em vez de imagem).
export async function extrairFaturaDeTexto(texto, { model, timeoutMs, correcao, aoCabecalho } = {}) {
  const atencao = correcao ? `\n\nATENÇÃO — a tua extração anterior não fechou. ${correcao}` : '';
  const bruto = await chatCompletion({
    messages: [
      { role: 'user', content: `${PROMPT}${atencao}\n\nEis o TEXTO de uma fatura (já extraído do PDF):\n"""\n${texto}\n"""` },
    ],
    model,
    timeoutMs: timeoutMs || config.openrouter.timeoutExtracaoMs, // fundo: generoso (ver config)
    responseFormat: { type: 'json_object' },
    contexto: 'extracao_texto',
    aoTexto: avisarCabecalho(aoCabecalho),
  });
  const dados = parseJsonLoose(bruto);
  if (!dados || !Array.isArray(dados.itens)) {
    throw new Error('Extração (texto) não devolveu itens válidos');
  }
  dados.itens = normalizarItens(completarItens(dados.itens));
  return dados;
}
