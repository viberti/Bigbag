// Pipeline de ingestão de UMA nota, reutilizável fora do request HTTP. Foi movido
// (intacto) do handler síncrono de POST /api/faturas para aqui, para o WORKER
// assíncrono (ingest/filaNotas.js) o poder correr em fundo sobre um ficheiro já
// guardado. Recebe o BUFFER da imagem/PDF + o caminho onde foi gravado; faz
// extração (VLM/PDF) com auto-correção → reconciliação → persistência → as camadas
// de normalização/verificação/lista. Devolve um RESUMO (não escreve no HTTP).
import { config } from '../config.js';
import { leitorDeImagem, leitorDePdf } from './extract.js';
import { distribuirDesconto, pistaCirurgica, validarLinhas, problemasLeitura } from './reconcile.js';
import { persistirFatura, duplicadaPeloCabecalho, duplicadaPeloQr } from './persist.js';
import { aplicarQr } from '../normaliza/qrFiscal.js';
import { substituirLeitura } from './reprocess.js';
import { extrairFormato, precoPorBase } from '../normaliza/formato.js';
import { normalizarItensFatura, mergeNomesIdenticos } from '../normaliza/matcher.js';
import { recomputarPpbFatura, refrescarPpb } from '../normaliza/ppb.js';
import { autoCorrigirOutliers } from '../normaliza/autoCorrige.js';
import { guardarMensagem } from '../historico.js';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { enriquecerEansFatura } from './enriquecer.js';
import { reconciliarListaComFatura } from './reconciliarLista.js';
import { verificarNomesFatura } from './verificarNomes.js';
import { talaoSemValores, MSG_TALAO_SEM_VALORES } from './talaoValores.js';
import { naVez } from '../naVez.js';
import { dataCompraSuspeita, hojeEm } from '../normaliza/dia.js';

export async function processarNotaDeFicheiro(
  pool,
  { buffer, mime, originalname = null, ficheiroOriginal, origemCaptura = null, userId = null, aoGravar = null, aoCabecalho = null, qr = null } = {},
) {
  // QR fiscal lido no telefone: um talão já guardado reconhece-se aqui, sem gastar leitura nenhuma.
  const jaQr = await duplicadaPeloQr(pool, qr).catch((e) => { console.error('[nota] dedup pelo QR:', e.message); return null; });
  if (jaQr) {
    return {
      duplicada: true, fatura_id: jaQr.id, loja: { cadeia: jaQr.cadeia, nome: jaQr.nome },
      data_compra: jaQr.data_compra, total_impresso: jaQr.total_impresso, needs_review: false,
    };
  }
  const ehPdf = mime === 'application/pdf' || /\.pdf$/i.test(originalname || ficheiroOriginal || '');

  // 1) extração — PDF (regras; texto+LLM no que elas não conhecem) OU imagem (VLM), com loop de auto-correção
  let metodo;
  let reextrair;
  let modelo = config.openrouter.modelExtracao;
  if (ehPdf) {
    const pdf = await leitorDePdf(buffer);
    metodo = 'ocr_llm';
    modelo = pdf.porRegras ? 'regras-pdf' : config.openrouter.model;
    reextrair = pdf.ler;
  } else {
    const img = await leitorDeImagem(buffer);
    // 'vlm' = lido de uma imagem pela IA: só esses passam pela verificação dos nomes e pela suspeita de data antiga
    metodo = img.porRegras ? 'ocr_llm' : 'vlm';
    if (img.porRegras) modelo = 'regras-imagem';
    reextrair = img.ler;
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

  // Uma leitura completa: dados do VLM + reconciliação + linhas incoerentes.
  const ler = async (hint, aoCab) => {
    const { dados, usado: qrUsado } = aplicarQr(await reextrair(hint, aoCab), qr);
    if (qr && !qrUsado) console.warn(`[nota] QR ignorado: dia e total não coincidem com a leitura (${qr.dia} ${qr.total})`);
    return { dados, qrUsado, rec: reconciliar(dados), linhasInc: validarLinhas(dados.itens) };
  };
  const porCorrigir = (l) => (!l.rec.extracaoBate || l.linhasInc.length > 0) && l.dados.total_impresso != null;

  // Auto-correção: re-alimenta a discrepância ao VLM e fica com a melhor leitura.
  const corrigir = async (inicial) => {
    let l = inicial;
    for (let i = 0; i < config.openrouter.maxCorrecoes && porCorrigir(l); i++) {
      const hint = `A soma dos itens deu ${l.rec.subtotal} mas o total impresso é ${l.dados.total_impresso} (diferença ${l.rec.discrepancia}). Reverifica com atenção: itens a peso (usa o PREÇO IMPRESSO na linha, não kg×€/kg), descontos/promoções, e itens em falta ou a mais.${pistaCirurgica(l.rec.itens, l.rec.discrepancia)}${hintLinhas(l.linhasInc)} Devolve o JSON corrigido.`;
      let l2;
      try { l2 = await ler(hint); } catch { break; }
      if (problemasLeitura(l2.rec, l2.linhasInc) < problemasLeitura(l.rec, l.linhasInc)) l = l2;
      else break;
    }
    return l;
  };

  // Da leitura ao que se grava: itens reconciliados com €/base, total e data garantidos.
  const hoje = hojeEm(); // dia em Portugal, não o dia UTC
  const preparar = ({ dados: d, rec, linhasInc, qrUsado }) => {
    const extracaoJson = {
      loja: d.loja,
      data_compra: d.data_compra,
      subtotal: d.subtotal,
      desconto_global: d.desconto_global,
      iva: d.iva,
      total_impresso: d.total_impresso,
      itens: d.itens,
    };
    const dados = { ...d, itens: rec.itens, iva: rec.iva, desconto_global: rec.descontoGlobal };
    for (const it of dados.itens) {
      if (it.is_non_product) { it.preco_por_base = null; continue; }
      const f = extrairFormato([it.descricao_original, it.linha_peso].filter(Boolean).join(' '));
      it.preco_por_base = precoPorBase({ preco_liquido: it.preco_liquido, quantidade: it.quantidade }, f);
    }
    const semValores = talaoSemValores(dados);
    // Total ILEGÍVEL (rodapé cortado): guardar 0,00 € escondia a compra dos gastos. Vale a soma
    // das linhas, marcada para revisão (extracaoBate=false); o null original fica no extracaoJson.
    if (dados.total_impresso == null) dados.total_impresso = rec.totalReconciliado;
    // Data implausível (ano/dia mal lido numa foto cortada) ou ILEGÍVEL (o VLM devolveu null,
    // como o prompt manda) → vale a da CAPTURA, que erra no máximo um dia, e vai para revisão.
    // Gravada com a data errada, a compra afundava no histórico (foi o bug relatado). O valor
    // lido pelo VLM fica no extracaoJson.
    // Dia vindo do QR é exato: um talão antigo fotografado hoje é mesmo antigo.
    const dataSusp = qrUsado ? null : dados.data_compra ? dataCompraSuspeita(dados.data_compra, hoje, metodo) : 'data ilegível no talão';
    if (dataSusp) {
      console.warn(`[nota] data suspeita: ${dados.data_compra} — ${dataSusp} → uso a data da captura`);
      dados.data_compra = hoje;
    }
    const needsReview = !rec.extracaoBate || linhasInc.length > 0 || !!dataSusp;
    return { dados, rec, extracaoJson, semValores, dataSusp, needsReview, atcud: qrUsado ? qr.atcud : d.atcud ?? null };
  };

  // A soma não fechou → a correção leva 10–60 s. O total e os produtos já vêm certos (só um ou
  // dois preços variam cêntimos), por isso grava-se e MOSTRA-SE a 1.ª leitura, marcada para
  // revisão, e corrige-se a seguir. Sem valores, não há nada que mostrar: corrige antes.
  let leitura;
  try {
    leitura = await ler(undefined, async (lido) => {
      // Loja, data e total chegam em ~2 s: um talão já guardado pára aqui (não se lê o resto);
      // um novo aparece logo na sua posição em Minhas compras.
      const { dados: cab, usado: qrUsado } = aplicarQr(lido, qr);
      const ja = await duplicadaPeloCabecalho(pool, cab);
      if (ja) throw Object.assign(new Error('talão já guardado'), { duplicada: { fatura_id: ja, cab } });
      if (!aoCabecalho || !(Number(cab.total_impresso) > 0)) return;
      const susp = !qrUsado && (!cab.data_compra || dataCompraSuspeita(cab.data_compra, hoje, metodo));
      await aoCabecalho({ loja: cab.loja, total_impresso: cab.total_impresso, data_compra: susp ? hoje : cab.data_compra });
    });
  } catch (e) {
    if (!e.duplicada) throw e;
    const { fatura_id, cab } = e.duplicada;
    return { duplicada: true, fatura_id, loja: cab.loja, data_compra: cab.data_compra, total_impresso: cab.total_impresso, needs_review: false };
  }
  let corrigirDepois = config.openrouter.maxCorrecoes > 0 && porCorrigir(leitura);
  let p = preparar(leitura);
  if (corrigirDepois && p.semValores) {
    leitura = await corrigir(leitura);
    corrigirDepois = false;
    p = preparar(leitura);
  }

  // Guard: talão SEM valores (resumo LidlPlus de cupões/pontos, cópia de reembolso ou foto
  // cortada) — não criar uma "compra" de 0 € (poluiria o histórico). Falha SEM retry (é
  // determinístico: repetir o VLM daria o mesmo) → o utilizador recebe o aviso e reenvia
  // o talão com os itens e preços.
  if (p.semValores) {
    const err = new Error(MSG_TALAO_SEM_VALORES);
    err.semRetry = true;
    throw err;
  }

  // 2) persistir (com deduplicação) — a imagem já foi gravada pelo chamador
  // (na vez: "já existe?" e gravar não podem intercalar-se com o mesmo talão enviado duas vezes)
  const resultado = await naVez('gravar', () => persistirFatura(pool, p.dados, {
    ficheiroOriginal,
    metodo,
    origemCaptura,
    modelo,
    totalReconciliado: p.rec.totalReconciliado,
    discrepancia: p.rec.discrepancia,
    needsReview: p.needsReview,
    extracaoJson: p.extracaoJson,
    atcud: p.atcud,
  }));
  if (resultado.duplicada) {
    return {
      duplicada: true,
      fatura_id: resultado.fatura_id,
      loja: p.dados.loja,
      data_compra: p.dados.data_compra,
      total_impresso: p.dados.total_impresso,
      needs_review: false,
    };
  }
  const { fatura_id, loja_id } = resultado;

  // O talão já se pode mostrar: avisa a fila ANTES da correção e dos acabamentos.
  if (aoGravar) {
    await aoGravar({ fatura_id, n_itens: p.dados.itens.length, loja: p.dados.loja, total_impresso: p.dados.total_impresso, data_compra: p.dados.data_compra })
      .catch((e) => console.error('[nota] aoGravar:', e.message));
  }

  if (corrigirDepois) {
    const melhor = await corrigir(leitura);
    if (melhor !== leitura) {
      const q = preparar(melhor);
      try {
        if (q.semValores) throw new Error('a correção não trouxe valores');
        await substituirLeitura(pool, fatura_id, {
          dados: q.dados, rec: q.rec, itens: q.dados.itens, needsReview: q.needsReview, extracaoJson: q.extracaoJson,
          dataCompra: q.dataSusp ? null : q.dados.data_compra,
        });
        // a loja fica a da 1.ª leitura (é a que está gravada); data suspeita → mantém a gravada
        p = { ...q, dados: { ...q.dados, loja: p.dados.loja, data_compra: q.dataSusp ? p.dados.data_compra : q.dados.data_compra } };
      } catch (e) { console.error('[nota] gravar correção (fica a 1.ª leitura):', e.message); }
    }
  }
  const { dados, rec, needsReview } = p;
  const n_itens = dados.itens.length;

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

// Código de barras dos produtos do Continente, pelo catálogo da própria loja. Em processo à parte: o catálogo
// ocupa ~230 MB e o cálculo prendia o servidor. Sai logo se o talão não tiver nomes por ligar.
export const ligarCatalogoFatura = (faturaId) => promisify(execFile)(process.execPath,
  [fileURLToPath(new URL('../../scripts/ligar_catalogo.mjs', import.meta.url)), `--fatura=${Number(faturaId)}`, '--aplicar'],
  { timeout: 120000 }).then(({ stdout }) => { const l = stdout.trim().split('\n').at(-1); if (!/nada por ligar/.test(l)) console.log(l); });

// Passos DEPOIS de a fatura estar gravada (canonicalização, verificação de nomes, €/base,
// EANs, reconciliação com a lista). Exportado para o worker RETOMAR uma fatura cujo
// processamento foi interrompido depois de gravar (reinício do serviço a meio): sem isto a
// nova tentativa via-a como duplicada e estes passos nunca corriam (itens sem produto, lista
// por riscar). Best-effort: cada passo falha sozinho.
// Um talão de cada vez (naVez.js); a leitura e a gravação continuam em paralelo, por isso o talão aparece logo na mesma.
export const posPersistencia = (pool, fatura_id, opts) => naVez('produtos', () => acabamentos(pool, fatura_id, opts));
async function acabamentos(pool, fatura_id, { cadeia } = {}) {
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
  await ligarCatalogoFatura(fatura_id).catch((e) => console.error('[nota] ligar ao catálogo:', e.message));
  await enriquecerEansFatura(pool, fatura_id).catch((e) => console.error('[nota] enriquecer eans:', e.message));
  await refrescarPpb(pool).catch((e) => console.error('[nota] refrescar ppb:', e.message));
  await autoCorrigirOutliers(pool, { aplicar: true }).catch((e) => console.error('[nota] auto-correção ppb:', e.message));
  let listaRec = null;
  try {
    listaRec = await reconciliarListaComFatura(pool, fatura_id);
    if (listaRec.comprados.length) console.log(`[nota] lista: saíram ${listaRec.comprados.length} (${listaRec.comprados.join(', ')})`);
  } catch (e) { console.error('[nota] reconciliar lista:', e.message); }

  return { verificacao, listaRec };
}
