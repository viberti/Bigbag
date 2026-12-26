import { hojeEm, diaExiste } from '../normaliza/dia.js';
import { classificarLoja } from './classify.js';
import { eanValido } from './produto.js';
import { acharTalao } from '../normaliza/qrFiscal.js';

// Persiste uma fatura extraída + reconciliada. Tudo numa transação.
// Loja: upsert por NIF (chave natural). `preco_por_base` já vem calculado
// (Camada 1, na rota). `sku_id` é gravado NULL aqui e resolvido logo a seguir,
// FORA da transação, por normalizarItensFatura (faz chamadas ao LLM); o script
// de lote normalizar_skus é a rede de segurança.

async function upsertLoja(conn, loja) {
  const cadeia = loja?.cadeia || 'Desconhecida';
  const nome = loja?.nome || cadeia;
  // O VLM lê o NIF ora "501591109" ora "PT501591109" → só os dígitos contam,
  // senão a mesma loja entra duplicada.
  const nif = loja?.nif ? String(loja.nif).replace(/\D/g, '') || null : null;
  const localizacao = loja?.localizacao || null;
  const tipo = classificarLoja({ cadeia, nome });

  if (nif) {
    const [found] = await conn.query("SELECT id FROM loja WHERE REPLACE(COALESCE(nif,''),'PT','') = ?", [nif]);
    if (found.length) return found[0].id;
  }
  // Cair sempre para cadeia+nome: um NIF mal lido pelo VLM não pode criar loja nova.
  const [found] = await conn.query('SELECT id, nif FROM loja WHERE cadeia = ? AND nome = ? LIMIT 1', [cadeia, nome]);
  if (found.length) {
    if (nif && !found[0].nif) await conn.query('UPDATE loja SET nif = ? WHERE id = ?', [nif, found[0].id]);
    return found[0].id;
  }
  const [r] = await conn.query(
    'INSERT INTO loja (cadeia, tipo, nome, nif, localizacao) VALUES (?,?,?,?,?)',
    [cadeia, tipo, nome, nif, localizacao],
  );
  return r.insertId;
}

// Talão já guardado, reconhecido SÓ pelo cabeçalho (antes de ler os itens) → id ou null.
// De propósito mais exigente que a dedup completa de persistirFatura, que continua a correr:
// mesma cadeia, dia e total, E o mesmo nº de documento ou a mesma hora ao minuto.
export async function duplicadaPeloCabecalho(pool, cab) {
  const cadeia = cab.loja?.cadeia ? String(cab.loja.cadeia).trim() : null;
  const total = num(cab.total_impresso);
  if (!cadeia || !(total > 0) || !cab.data_compra) return null;
  const [cands] = await pool.query(
    `SELECT f.id, f.numero_fatura, JSON_UNQUOTE(JSON_EXTRACT(f.extracao_json, '$.data_compra')) AS instante
       FROM fatura f JOIN loja l ON l.id = f.loja_id
      WHERE l.cadeia = ? AND DATE(f.data_compra) = DATE(?) AND f.total_impresso = ?`,
    [cadeia, toMysqlDate(cab.data_compra), total]);
  return cands.find((c) => mesmoTalao(cab, c))?.id ?? null;
}

// Nome da loja pelo NIF (o mais usado, se houver mais de uma loja da cadeia) → string ou null.
export async function lojaDoNif(pool, nif) {
  const [[l]] = await pool.query(
    `SELECT COALESCE(l.cadeia, l.nome) AS rotulo FROM loja l JOIN fatura f ON f.loja_id = l.id
      WHERE REPLACE(COALESCE(l.nif,''),'PT','') = ? GROUP BY rotulo ORDER BY COUNT(*) DESC LIMIT 1`, [nif]);
  return l?.rotulo || null;
}

// Talão já guardado, reconhecido pelo QR fiscal ANTES de qualquer leitura por IA → fatura ou null.
// Mesmo código único; ou, nos talões de antes do QR, mesma loja (NIF) e dia com o mesmo nº.
export async function duplicadaPeloQr(pool, qr) {
  if (!qr) return null;
  const [cands] = await pool.query(
    `SELECT f.id, f.atcud, f.numero_fatura, f.data_compra, f.total_impresso, l.cadeia, l.nome, l.nif
       FROM fatura f JOIN loja l ON l.id = f.loja_id
      WHERE REPLACE(COALESCE(l.nif,''),'PT','') = ? AND (f.data_compra = ? OR (f.atcud IS NOT NULL AND f.atcud = ?))`,
    [qr.nif, qr.dia, qr.atcud]);
  return acharTalao(qr, cands.map((c) => ({ ...c, data: c.data_compra, total: c.total_impresso })));
}

// Puro: os dois cabeçalhos (já com cadeia, dia e total iguais) são o MESMO papel?
export function mesmoTalao({ numero_fatura, data_compra }, cand) {
  const doc = (v) => String(v || '').trim().slice(0, 60);
  if (doc(numero_fatura) && doc(numero_fatura) === doc(cand.numero_fatura)) return true;
  const minuto = (v) => String(v || '').match(/^\d{4}-\d{2}-\d{2}[T ](\d{2}:\d{2})/)?.[1];
  const a = minuto(data_compra);
  return !!a && a !== '00:00' && a === minuto(cand.instante);
}

// `dados` já vem reconciliado: itens com preco_unitario e preco_liquido.
export async function persistirFatura(
  pool,
  dados,
  {
    ficheiroOriginal = null,
    metodo = 'vlm',
    modelo = null,
    origemCaptura = null,
    totalReconciliado,
    discrepancia = null,
    needsReview = false,
    extracaoJson = null,
    atcud = null,
  } = {},
) {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const lojaId = await upsertLoja(conn, dados.loja);

    // Deduplicação (mesma loja): nº de documento OU data+total. O "OU" apanha
    // tanto faturas novas (com número) como as antigas (número ainda NULL).
    const numero = dados.numero_fatura ? String(dados.numero_fatura).trim().slice(0, 60) : null;
    const data = toMysqlDate(dados.data_compra);
    const total = num(dados.total_impresso);
    const cadeia = dados.loja?.cadeia ? String(dados.loja.cadeia).trim() : null;

    // Dedup por NÚMERO do documento (o critério mais fiável) — por CADEIA, para
    // sobreviver a nome de loja mal lido (loja_id diferente). O nº já é único por talão.
    if (numero && cadeia) {
      const [byNum] = await conn.query(
        `SELECT f.id FROM fatura f JOIN loja l ON l.id = f.loja_id WHERE l.cadeia = ? AND f.numero_fatura = ? LIMIT 1`,
        [cadeia, numero],
      );
      if (byNum.length) {
        await conn.rollback();
        return { duplicada: true, fatura_id: byNum[0].id, loja_id: lojaId };
      }
    }

    const esta = { numero, instante: extracaoJson?.data_compra };
    const [dupCand] = await conn.query(
      `SELECT id, numero_fatura, JSON_UNQUOTE(JSON_EXTRACT(extracao_json, '$.data_compra')) AS instante FROM fatura
        WHERE loja_id = ?
          AND ( (? IS NOT NULL AND numero_fatura = ?) OR (DATE(data_compra) = DATE(?) AND total_impresso = ?) )`,
      [lojaId, numero, numero, data, total],
    );
    const dup = dupCand.filter((c) => !compraDistintaNoDia(esta, c));
    if (dup.length) {
      await conn.rollback();
      return { duplicada: true, fatura_id: dup[0].id, loja_id: lojaId };
    }

    // Dedup ROBUSTA (rede 2): apanha duplicados que escapam acima quando o VLM lê
    // mal o NOME da loja (→ loja_id diferente) ou a DATA (→ data não bate). Chave
    // estável: cadeia + total + nº de itens, CONFIRMADA por sobreposição de preços
    // (tolerante a cêntimos de OCR). Foi assim que 3 duplicados do Mercadona —
    // lido como "Irmadona", com datas erradas — passaram despercebidos.
    const precos = dados.itens.map((i) => num(i.preco_liquido)).filter((x) => x != null);

    // Dedup por ASSINATURA FORTE: cadeia + MESMA DATA + total + nº de itens. É
    // praticamente impossível haver duas compras distintas com isto tudo igual.
    // Apanha os casos que a rede 2 falha por os preços terem sido lidos de forma
    // diferente entre as duas leituras (ex.: foto em revisão do ALDI; PDFs reenviados).
    if (cadeia && total != null && data) {
      const [sigCand] = await conn.query(
        `SELECT f.id, f.numero_fatura, JSON_UNQUOTE(JSON_EXTRACT(f.extracao_json, '$.data_compra')) AS instante
           FROM fatura f JOIN loja l ON l.id = f.loja_id
          WHERE l.cadeia = ? AND DATE(f.data_compra) = DATE(?) AND f.total_impresso = ?
            AND (SELECT COUNT(*) FROM item it WHERE it.fatura_id = f.id) = ?`,
        [cadeia, data, total, dados.itens.length],
      );
      const sig = sigCand.filter((c) => !compraDistintaNoDia(esta, c));
      if (sig.length) {
        await conn.rollback();
        return { duplicada: true, fatura_id: sig[0].id, loja_id: lojaId };
      }
    }

    if (cadeia && total != null && precos.length) {
      const [cands] = await conn.query(
        `SELECT f.id, f.numero_fatura, f.data_compra, (SELECT COUNT(*) FROM item it WHERE it.fatura_id = f.id) AS n
           FROM fatura f JOIN loja l ON l.id = f.loja_id
          WHERE l.cadeia = ? AND f.total_impresso = ?
          HAVING n = ?`,
        [cadeia, total, dados.itens.length],
      );
      for (const c of cands) {
        // COMPRA REPETIDA ≠ duplicado: o mesmo cabaz (pão+leite 1,98 € no mesmo mercado) duas
        // semanas seguidas tem tudo igual menos o nº do documento e a data. Esta rede ignora a
        // data de propósito (apanha datas MAL LIDAS), por isso descarta o candidato quando os dois
        // nºs de documento foram lidos e diferem, ou as duas datas distam mais de 3 dias.
        if (!candidatoPodeSerDuplicado({ numero, data }, c)) continue;
        const [its] = await conn.query('SELECT preco_liquido FROM item WHERE fatura_id = ?', [c.id]);
        const overlap = sobreposicaoPrecos(precos, its.map((x) => Number(x.preco_liquido)));
        if (overlap >= Math.ceil(precos.length * 0.7)) {
          await conn.rollback();
          return { duplicada: true, fatura_id: c.id, loja_id: lojaId };
        }
      }
    }

    // B5: NIF do comprador (atribuição ao membro) e forma de pagamento — campos
    // que o talão dá de graça. NIF normalizado a dígitos; pagamento numa whitelist.
    const nifComprador = String(dados.nif_comprador || '').replace(/\D/g, '').slice(0, 20) || null;
    const formaPag = ['dinheiro', 'cartao', 'mbway', 'outro'].includes(String(dados.forma_pagamento || '').toLowerCase())
      ? String(dados.forma_pagamento).toLowerCase() : null;
    const [rf] = await conn.query(
      `INSERT INTO fatura
         (loja_id, data_compra, numero_fatura, atcud, nif_comprador, forma_pagamento, total_impresso, total_reconciliado, discrepancia, needs_review,
          desconto_global, precos_com_iva, ficheiro_original, metodo_extracao, origem_captura, modelo, extracao_json)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      [
        lojaId,
        data,
        numero,
        atcud,
        nifComprador,
        formaPag,
        total,
        totalReconciliado != null ? num(totalReconciliado) : null,
        discrepancia != null ? num(discrepancia) : null,
        needsReview ? 1 : 0,
        num(dados.desconto_global) || 0,
        num(dados.iva) > 0 ? 0 : 1, // preços SEM IVA (grossista) → 0; supermercado → 1
        ficheiroOriginal,
        metodo,
        origemCaptura,
        modelo,
        extracaoJson != null ? JSON.stringify(extracaoJson) : null,
      ],
    );
    const faturaId = rf.insertId;

    for (const it of dados.itens) {
      const eanItem = it.ean ? String(it.ean).replace(/\D/g, '') : null;
      await conn.query(
        `INSERT INTO item
           (fatura_id, sku_id, descricao_original, ean, linha_peso, quantidade, preco_unitario, preco_liquido,
            preco_por_base, taxa_iva, is_clearance, desconto_direto, is_non_product)
         VALUES (?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          faturaId,
          String(it.descricao_original || '').slice(0, 200),
          eanItem && eanValido(eanItem) ? eanItem : null, // só EAN com dígito verificador válido
          it.linha_peso ? String(it.linha_peso).slice(0, 80) : null,
          num(it.quantidade) || 1,
          num(it.preco_unitario),
          num(it.preco_liquido),
          it.preco_por_base != null ? num(it.preco_por_base) : null,
          it.taxa_iva != null ? num(it.taxa_iva) : null,
          it.is_clearance ? 1 : 0,
          num(it.desconto_direto) || 0,
          it.is_non_product ? 1 : 0,
        ],
      );
    }

    await conn.commit();
    return { fatura_id: faturaId, loja_id: lojaId, n_itens: dados.itens.length };
  } catch (e) {
    await conn.rollback();
    throw e;
  } finally {
    conn.release();
  }
}

// Tamanho da interseção de dois multiconjuntos de preços, com tolerância de ±0,02
// (cêntimos de OCR: 2,55 ≈ 2,56). Cada preço de A consome no máximo um de B.
export function sobreposicaoPrecos(a, b, tol = 0.02) {
  const restantes = b.map((x) => Number(x)).filter((x) => Number.isFinite(x)).sort((x, y) => x - y);
  let n = 0;
  for (const p of a.map(Number).filter(Number.isFinite).sort((x, y) => x - y)) {
    const i = restantes.findIndex((q) => Math.abs(q - p) <= tol);
    if (i >= 0) { restantes.splice(i, 1); n++; }
  }
  return n;
}

function num(v) {
  if (v == null || v === '') return null; // Number(null) é 0: um valor ilegível virava 0,00
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function toMysqlDate(iso) {
  // data_compra é uma data-CALENDÁRIO (coluna DATE): devolve só 'YYYY-MM-DD' — a hora do
  // talão não se usa e, guardada, só reabria a porta a deslocações de fuso. Manipulação de
  // STRING (nunca `new Date(iso)`, que converteria e podia recuar o dia).
  // data ilegível/cortada → o prompt manda devolver null; a coluna é NOT NULL e o dia da
  // CAPTURA é a melhor aproximação (o talão é fotografado no próprio dia ou no seguinte).
  if (!iso) return hojeEm();
  const dia = String(iso).replace('T', ' ').slice(0, 10); // 'YYYY-MM-DD'
  // GUARDA contra data ABSURDA lida pelo VLM (ano futuro/muito antigo): uma data inválida
  // (caso real 2088) tornava-se o "mês mais recente" e desnorteava gastos/ordenação/preços.
  // Cai para HOJE (o talão foi capturado hoje — a melhor aproximação) em vez de gravar lixo.
  const ano = Number(dia.slice(0, 4));
  const anoAgora = new Date().getFullYear();
  if (!(ano >= 2010 && ano <= anoAgora + 1) || !diaExiste(dia)) return hojeEm();
  return dia;
}

// Mesma loja, MESMO DIA e mesmo total: outra compra ou o mesmo talão fotografado 2x? Só é outra
// com DUAS provas: nºs de documento diferentes E horas afastadas. O nº sozinho não chega: ao reler
// 40 talões repetidos reais (2026-12-15), 6 vieram com o nº diferente por leitura; a hora nunca
// divergiu mais de 6 min no mesmo dia. Exportada para teste.
const MIN_OUTRA_COMPRA = 10;
export function compraDistintaNoDia({ numero, instante }, cand) {
  const norm = (n) => String(n || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  const nA = norm(numero), nB = norm(cand?.numero_fatura);
  if (!nA || !nB || nA === nB) return false;
  const min = (s) => { const m = /T(\d{2}):(\d{2})/.exec(String(s || '')); return m && `${m[1]}${m[2]}` !== '0000' ? +m[1] * 60 + +m[2] : null; };
  const a = min(instante), b = min(cand?.instante);
  return a != null && b != null && Math.abs(a - b) > MIN_OUTRA_COMPRA;
}

// Rede 2 da dedup: um candidato com o mesmo cabaz só pode ser duplicado se nada prova que é
// outra compra. Exportada para teste.
const DIAS_DUP = 3;
export function candidatoPodeSerDuplicado({ numero, data }, cand) {
  const nA = String(numero || '').trim(), nB = String(cand?.numero_fatura || '').trim();
  if (nA && nB && nA !== nB) return false;
  const dA = data ? Date.parse(String(data).slice(0, 10)) : NaN;
  const dB = cand?.data_compra ? Date.parse(String(cand.data_compra).slice(0, 10)) : NaN;
  if (Number.isFinite(dA) && Number.isFinite(dB) && Math.abs(dA - dB) / 86400000 > DIAS_DUP) return false;
  return true;
}
