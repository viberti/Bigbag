// Pipeline de ingestão de UMA nota, reutilizável fora do request HTTP. Foi movido
// (intacto) do handler síncrono de POST /api/faturas para aqui, para o WORKER
// assíncrono (ingest/filaNotas.js) o poder correr em fundo sobre um ficheiro já
// guardado. Recebe o BUFFER da imagem/PDF + o caminho onde foi gravado; faz
// extração (VLM/PDF) com auto-correção → reconciliação → persistência → as camadas
// de normalização/verificação/lista. Devolve um RESUMO (não escreve no HTTP).
import { config } from '../config.js';
import { extrairFatura, extrairFaturaDeTexto } from './extract.js';
import { extrairTextoPdf } from './pdf.js';
import { preProcessarImagem } from './imagem.js';
import { distribuirDesconto, pistaCirurgica, validarLinhas, problemasLeitura } from './reconcile.js';
import { persistirFatura } from './persist.js';
import { extrairFormato, precoPorBase } from '../normaliza/formato.js';
import { normalizarItensFatura, mergeNomesIdenticos } from '../normaliza/matcher.js';
import { recomputarPpbFatura } from '../normaliza/ppb.js';
import { autoCorrigirOutliers } from '../normaliza/autoCorrige.js';
import { guardarMensagem } from '../historico.js';
import { enriquecerEansFatura } from './enriquecer.js';
import { reconciliarListaComFatura } from './reconciliarLista.js';
import { verificarNomesFatura } from './verificarNomes.js';
import { talaoSemValores, MSG_TALAO_SEM_VALORES } from './talaoValores.js';
import { dataCompraSuspeita, hojeEm } from '../normaliza/dia.js';

export async function processarNotaDeFicheiro(
  pool,
  { buffer, mime, originalname = null, ficheiroOriginal, origemCaptura = null, userId = null } = {},
) {
  const ehPdf = mime === 'application/pdf' || /\.pdf$/i.test(originalname || ficheiroOriginal || '');

  // 1) extração — PDF (texto+LLM) OU imagem (VLM), com loop de auto-correção
  let metodo;
  let reextrair;
  if (ehPdf) {
    const texto = await extrairTextoPdf(buffer);
    metodo = 'ocr_llm';
    reextrair = (correcao) => extrairFaturaDeTexto(texto, { correcao });
  } else {
    const img = await preProcessarImagem(buffer);
    const imageBase64 = img.buffer.toString('base64');
    metodo = 'vlm';
    reextrair = (correcao) => extrairFatura({ imageBase64, mime: img.mime, correcao });
  }
  const reconciliar = (d) =>
    distribuirDesconto(d.itens, {
      descontoGlobal: Number(d.desconto_global) || 0,
      totalImpresso: d.total_impresso,
      iva: Number(d.iva) || 0,
    });
  const hintLinhas = (linhas) => {
    if (!linhas?.length) return '';
    const l = linhas[0];
    return ` ATENÇÃO À LINHA "${l.descricao}": quantidade ${l.quantidade} × unitário ${l.preco_unitario} = ${l.esperado}, mas o "valor" lido foi ${l.valor}. O "valor" é o TOTAL da linha — corrige para ${l.esperado} (ou relê a quantidade/unitário).`;
  };

  let dados = await reextrair();
  let rec = reconciliar(dados);
  let linhasInc = validarLinhas(dados.itens);

  for (let i = 0; i < config.openrouter.maxCorrecoes && (!rec.extracaoBate || linhasInc.length) && dados.total_impresso != null; i++) {
    const hint = `A soma dos itens deu ${rec.subtotal} mas o total impresso é ${dados.total_impresso} (diferença ${rec.discrepancia}). Reverifica com atenção: itens a peso (usa o PREÇO IMPRESSO na linha, não kg×€/kg), descontos/promoções, e itens em falta ou a mais.${pistaCirurgica(rec.itens, rec.discrepancia)}${hintLinhas(linhasInc)} Devolve o JSON corrigido.`;
    let dados2, rec2, linhasInc2;
    try {
      dados2 = await reextrair(hint);
      rec2 = reconciliar(dados2);
      linhasInc2 = validarLinhas(dados2.itens);
    } catch {
      break;
    }
    if (problemasLeitura(rec2, linhasInc2) < problemasLeitura(rec, linhasInc)) {
      dados = dados2;
      rec = rec2;
      linhasInc = linhasInc2;
    } else break;
  }

  const extracaoJson = {
    loja: dados.loja,
    data_compra: dados.data_compra,
    subtotal: dados.subtotal,
    desconto_global: dados.desconto_global,
    iva: dados.iva,
    total_impresso: dados.total_impresso,
    itens: dados.itens,
  };
  dados.itens = rec.itens;
  dados.iva = rec.iva;

  for (const it of dados.itens) {
    if (it.is_non_product) { it.preco_por_base = null; continue; }
    const f = extrairFormato([it.descricao_original, it.linha_peso].filter(Boolean).join(' '));
    it.preco_por_base = precoPorBase({ preco_liquido: it.preco_liquido, quantidade: it.quantidade }, f);
  }

  // Guard: talão SEM valores (resumo LidlPlus de cupões/pontos, cópia de reembolso ou foto
  // cortada) — não criar uma "compra" de 0 € (poluiria o histórico). Falha SEM retry (é
  // determinístico: repetir o VLP daria o mesmo) → o utilizador recebe o aviso e reenvia
  // o talão com os itens e preços.
  if (talaoSemValores(dados)) {
    const err = new Error(MSG_TALAO_SEM_VALORES);
    err.semRetry = true;
    throw err;
  }

  // Total ILEGÍVEL (rodapé cortado): guardar 0,00 € escondia a compra dos gastos. Vale a soma
  // das linhas, marcada para revisão (extracaoBate=false); o null original fica no extracaoJson.
  if (dados.total_impresso == null) dados.total_impresso = rec.totalReconciliado;

  // 2) persistir (com deduplicação) — a imagem já foi gravada pelo chamador
  // Data implausível (ano/dia mal lido numa foto cortada) → NÃO aceitar em silêncio: a
  // compra ficaria arquivada no passado e sumia do histórico. Marca para revisão.
  const hoje = hojeEm(); // dia em Portugal, não o dia UTC
  // data ILEGÍVEL (o VLM devolveu null, como o prompt manda) também vai para revisão — antes passava
  // calada (gravava 'hoje' sem aviso), contra a regra documentada "data suspeita/null → captura + revisão".
  const dataSusp = dados.data_compra ? dataCompraSuspeita(dados.data_compra, hoje, metodo) : 'data ilegível no talão';
  if (dataSusp) {
    console.warn(`[nota] data suspeita: ${dados.data_compra} — ${dataSusp} → uso a data da captura`);
    // NÃO basta marcar para revisão: gravada com a data errada, a compra afunda no
    // histórico e o utilizador não a encontra (foi o bug relatado). Uma data implausível
    // numa FOTO trata-se como data ILEGÍVEL — vale a da captura, que erra no máximo um
    // dia. O valor lido pelo VLM não se perde: fica no extracaoJson para a revisão.
    dados.data_compra = hoje;
  }
  const needsReview = !rec.extracaoBate || linhasInc.length > 0 || !!dataSusp;
  const resultado = await persistirFatura(pool, dados, {
    ficheiroOriginal,
    metodo,
    origemCaptura,
    modelo: ehPdf ? config.openrouter.model : config.openrouter.modelExtracao,
    totalReconciliado: rec.totalReconciliado,
    discrepancia: rec.discrepancia,
    needsReview,
    extracaoJson,
  });
  if (resultado.duplicada) {
    return {
      duplicada: true,
      fatura_id: resultado.fatura_id,
      loja: dados.loja,
      data_compra: dados.data_compra,
      total_impresso: dados.total_impresso,
      needs_review: false,
    };
  }
  const { fatura_id, loja_id, n_itens } = resultado;

  // 3) camadas pós-persistência (best-effort, idênticas à ingestão síncrona)
  const { verificacao, listaRec } = await posPersistencia(pool, fatura_id, { cadeia: dados.loja?.cadeia });

  // registo na conversa (contexto do assistente), só com utilizador conhecido
  if (userId) {
    const dataCurta = String(dados.data_compra || '').slice(0, 10);
    await guardarMensagem(
      userId, 'assistant',
      `📄 ${dados.loja?.cadeia || dados.loja?.nome}, ${dataCurta}, total ${Number(dados.total_impresso).toFixed(2).replace('.', ',')} €, ${n_itens} itens.${rec.extracaoBate ? '' : ' (em revisão — diferença a confirmar)'}`,
    ).catch(() => {});
  }

  return {
    duplicada: false,
    fatura_id,
    loja_id,
    metodo_extracao: metodo,
    loja: dados.loja,
    data_compra: dados.data_compra,
    total_impresso: dados.total_impresso,
    needs_review: needsReview,
    n_itens,
    lista_comprados: listaRec?.comprados || [],
    nomes_corrigidos: verificacao?.corrigidos || [],
    verificacao_nomes: verificacao?.estado || null,
  };
}

// Passos DEPOIS de a fatura estar gravada (canonicalização, verificação de nomes, €/base,
// EANs, reconciliação com a lista). Exportado para o worker RETOMAR uma fatura cujo
// processamento foi interrompido depois de gravar (reinício do serviço a meio): sem isto a
// nova tentativa via-a como duplicada e estes passos nunca corriam (itens sem produto, lista
// por riscar). Best-effort: cada passo falha sozinho.
export async function posPersistencia(pool, fatura_id, { cadeia } = {}) {
  await normalizarItensFatura(pool, fatura_id, { cadeia }).catch((e) =>
    console.error('[nota] canonicalização:', e.message));
  let verificacao = null;
  try {
    verificacao = await verificarNomesFatura(pool, fatura_id);
    if (verificacao?.corrigidos?.length)
      console.log(`[nota] nomes corrigidos: ${verificacao.corrigidos.map((c) => `"${c.de}"→"${c.para}"`).join(', ')}`);
  } catch (e) {
    console.error('[nota] verificar nomes:', e.message);
    verificacao = { estado: 'nao_verificado', corrigidos: [], erro: String(e.message || e).slice(0, 200) };
  }
  try {
    const [skuRows] = await pool.query(
      'SELECT DISTINCT s.nome_canonico FROM item i JOIN sku_normalizado s ON s.id = i.sku_id WHERE i.fatura_id = ?',
      [fatura_id]);
    await mergeNomesIdenticos(pool, new Set(skuRows.map((r) => r.nome_canonico)));
  } catch (e) { console.error('[nota] merge idênticos:', e.message); }
  // DEPOIS da fusão: o €/base tem de seguir a unidade do SKU que ficou (senão €/un entra na série €/kg)
  await recomputarPpbFatura(pool, fatura_id).catch((e) => console.error('[nota] recomputar ppb:', e.message));
  await autoCorrigirOutliers(pool, { aplicar: true }).catch((e) => console.error('[nota] auto-correção ppb:', e.message));
  await enriquecerEansFatura(pool, fatura_id).catch((e) => console.error('[nota] enriquecer eans:', e.message));
  let listaRec = null;
  try {
    listaRec = await reconciliarListaComFatura(pool, fatura_id);
    if (listaRec.comprados.length) console.log(`[nota] lista: saíram ${listaRec.comprados.length} (${listaRec.comprados.join(', ')})`);
  } catch (e) { console.error('[nota] reconciliar lista:', e.message); }

  return { verificacao, listaRec };
}
