// Recomputa o preco_por_base de itens RESPEITANDO o unidade_base do SKU
// (autoritativo). Deriva o formato de descricao_original + linha_peso (peso de
// balcão). Itens sem SKU caem para a unidade do formato (retrocompatível).
import { extrairFormato, precoPorBase, contagemDoFormato, vendidoEmCaixa } from './formato.js';
import { tamanhoDaLoja } from './tamanhosLoja.js';

// Compra sem código de barras, mas com a MESMA descrição impressa, na mesma cadeia e a preço
// semelhante (±50%) de outra já identificada → é a mesma embalagem. Só se as identificadas concordarem.
// Etiqueta da balança da loja (EAN 2…, com o valor pago nos dígitos 8-12): o peso lido é o DAQUELA peça,
// não passa para outras compras (cereja, queijo ao corte).
export const ETIQUETA_DE_PESO = (i) => `(${i}.ean LIKE '2%' AND LENGTH(${i}.ean) = 13
      AND SUBSTRING(${i}.ean, 8, 5) = LPAD(ROUND(100 * ${i}.preco_liquido / GREATEST(${i}.quantidade, 1)), 5, '0'))`;
const IRMA = (col) => `(SELECT IF(COUNT(DISTINCT p2.conteudo_unidade, p2.conteudo_valor) = 1, MAX(p2.conteudo_${col}), NULL)
     FROM item i2 JOIN fatura f2 ON f2.id = i2.fatura_id JOIN loja l2 ON l2.id = f2.loja_id JOIN produto_ean p2 ON p2.ean = i2.ean
    WHERE i2.sku_id = i.sku_id AND i2.descricao_original = i.descricao_original AND p2.conteudo_valor IS NOT NULL
      AND NOT ${ETIQUETA_DE_PESO('i2')}
      AND l2.cadeia = (SELECT l1.cadeia FROM loja l1 WHERE l1.id = f.loja_id)
      AND i2.preco_liquido / GREATEST(i2.quantidade, 1) BETWEEN i.preco_liquido / GREATEST(i.quantidade, 1) / 1.5
                                                            AND i.preco_liquido / GREATEST(i.quantidade, 1) * 1.5)`;

const COLS = `i.id, i.descricao_original, i.linha_peso, i.preco_liquido, i.quantidade, i.is_non_product, i.ppb_inferido, i.preco_por_base, i.peso_em_falta, i.taxa_iva, f.precos_com_iva, s.nome_canonico, s.unidade_base, s.formato_valor,
  (SELECT l0.cadeia FROM loja l0 WHERE l0.id = f.loja_id) AS cadeia,
  COALESCE(pe.conteudo_valor, ${IRMA('valor')}) AS conteudo_valor,
  COALESCE(pe.conteudo_unidade, ${IRMA('unidade')}) AS conteudo_unidade,
  (SELECT COUNT(*) FROM item it WHERE it.sku_id = i.sku_id AND it.linha_peso IS NOT NULL AND it.linha_peso <> '') AS sku_pesado`;
// A ficha do produto (por EAN) declara o conteúdo da embalagem — junta-se à cadeia
// do ppb: linha_peso → CONTEÚDO-da-ficha-via-EAN → tabela tamanhosLoja → formato do SKU → peso_em_falta.
const JOIN_FICHA = 'LEFT JOIN produto_ean pe ON pe.ean = i.ean';

const round4 = (v) => Math.round(v * 10000) / 10000;
// Pacote FIXO fiável? SKU com tamanho real (formato_valor ≠ 1, não-default) que
// NUNCA é pesado ao balcão, e a linha não é venda-a-peso (KG/GRANEL) nem multipack
// ("6*", "4X200"). Então o tamanho do pacote é uma propriedade do produto e dá para
// derivar €/base mesmo quando a linha não traz peso. Ex.: "MIRTILO 500" (0,5 kg).
function pacoteFixoFiavel(r) {
  const fv = Number(r.formato_valor);
  const desc = String(r.descricao_original || '');
  return (
    Number.isFinite(fv) && fv > 0 && fv !== 1 && !r.sku_pesado &&
    !/\bKG\b|GRANEL/i.test(desc) && !/\d+\s*[*]|\d+\s*[xX]\s*\d/.test(desc)
  );
}

// Produto vendido à PEÇA cuja linha o talão imprime como peso ("15 kg x 0,15 EUR/kg" no pão):
// os "kg" são peças, e o preço impresso é o da peça. Só quando a conta bate com o valor pago.
export function precoPecaImpresso({ linha_peso, preco_liquido, unidade_base }) {
  if (unidade_base !== 'un') return null;
  const m = String(linha_peso || '').match(/^\s*(\d+)(?:[.,]0+)?\s*kg\s*[x×*]\s*(\d+(?:[.,]\d+)?)/i);
  if (!m) return null;
  const n = Number(m[1]), p = Number(m[2].replace(',', '.'));
  return n >= 2 && p > 0 && Math.abs(n * p - Number(preco_liquido)) <= 0.011 ? p : null;
}

// Puro: €/base de uma linha (colunas de COLS) → { ppb, pesoEmFalta }.
export function calcularPpb(r) {
    if (r.is_non_product) return { ppb: null, pesoEmFalta: 0 };
    const fmt = extrairFormato([r.descricao_original, r.linha_peso].filter(Boolean).join(' '));
    let ppb = precoPorBase({ preco_liquido: r.preco_liquido, quantidade: r.quantidade }, fmt, r.unidade_base || undefined);
    // Preços SEM IVA (grossista, precos_com_iva=0) → converte para o preço FINAL
    // (× (1+taxa)) para comparar com supermercados, que já imprimem com IVA.
    const comIva = (v) => (!r.precos_com_iva && r.taxa_iva != null ? round4(v * (1 + Number(r.taxa_iva))) : v);
    ppb = precoPecaImpresso(r) ?? ppb;
    if (ppb != null) ppb = comIva(ppb);
    const embalagens = Number(r.quantidade) >= 1 ? Number(r.quantidade) : 1;
    // "SUMO … LARANJA 6*": o talão cortou o nome a meio do "6*200ML". São várias peças e a ficha pode ser de uma só → não se usa.
    const packCortado = /\b\d{1,2}\s*[*xX]\s*$/.test(String(r.descricao_original || ''));
    const conteudo = Number(r.conteudo_valor) > 0 && !packCortado ? Number(r.conteudo_valor) : null;
    // "LEITE C/CHOC 4*200", "FIAMBRE 2X200": a ficha é de UMA peça (200 ml) e a linha diz quantas.
    const mp = String(r.descricao_original || '').match(/\b(\d{1,2})\s*[*xX]\s*(\d{2,4})\b/);
    const pecas = mp && conteudo && Math.abs(Number(mp[2]) / 1000 - conteudo) < 0.001 ? Number(mp[1]) : 1;
    // Produto a peso/volume (kg/L) sem peso na nota → ppb incomputável (null).
    const alvoKgL = r.unidade_base === 'kg' || r.unidade_base === 'L';
    let pesoEmFalta = 0;
    const daLoja = tamanhoDaLoja({ cadeia: r.cadeia, descricao: r.descricao_original, unidade: r.unidade_base,
      precoEmbalagem: Number(r.preco_liquido) / embalagens });
    if (ppb == null && alvoKgL) {
      if (conteudo && r.conteudo_unidade === r.unidade_base) {
        // A ficha (EAN) declara o conteúdo da embalagem → €/base direto do produto.
        ppb = comIva(round4(Number(r.preco_liquido) / (conteudo * pecas * embalagens)));
      } else if (daLoja) {
        ppb = comIva(round4(Number(r.preco_liquido) / (daLoja * embalagens)));
      } else if (daLoja !== null && pacoteFixoFiavel(r)) {
        // Pacote fixo conhecido (ex.: mirtilo 500 g) → deriva €/base do tamanho.
        ppb = comIva(round4(Number(r.preco_liquido) / (Number(r.formato_valor) * embalagens)));
      } else {
        // Peso variável sem peso na nota → marca para excluir do €/kg (não inventa).
        pesoEmFalta = 1;
      }
    }
    // Alvo 'un' com contagem na FICHA (ovos 12/18, crepes 16): €/peça pela contagem
    // da embalagem REAL deste EAN — corrige o formato partilhado do SKU quando a
    // descrição não traz a contagem.
    if (r.unidade_base === 'un' && !contagemDoFormato(fmt)) {
      if (r.conteudo_unidade === 'un' && conteudo > 1) {
        ppb = comIva(round4(Number(r.preco_liquido) / (conteudo * embalagens)));
      } else if (daLoja) {
        ppb = comIva(round4(Number(r.preco_liquido) / (daLoja * embalagens)));
      } else if (embalagens < 4 && (Number(r.formato_valor) > 1 || vendidoEmCaixa(`${r.nome_canonico || ''} ${r.descricao_original || ''}`))) {
        // Caixa de N sem o N (cápsulas, ovos…): o preço da caixa não é o da unidade → não inventa.
        // (quantidade ≥ 4 = a contagem foi lida como quantidade: "24 OVOS" → 24.)
        ppb = null;
        pesoEmFalta = 1;
      }
    }
    return { ppb, pesoEmFalta };
}

const igual = (a, b) => (a == null || b == null ? a == null && b == null : Math.abs(Number(a) - Number(b)) < 0.0002);

async function recomp(db, rows, { soSemInformacao = false } = {}) {
  let n = 0;
  for (const r of rows) {
    if (r.ppb_inferido) continue; // valor inferido pela auto-correção — não sobrescrever
    const { ppb, pesoEmFalta } = calcularPpb(r);
    if (igual(ppb, r.preco_por_base) && pesoEmFalta === Number(r.peso_em_falta)) continue;
    // um €/base que já difere do preço da embalagem foi calculado (ou posto à mão): não se mexe
    if (soSemInformacao && r.preco_por_base != null
      && !igual(r.preco_por_base, round4(Number(r.preco_liquido) / (Number(r.quantidade) || 1)))) continue;
    await db.query('UPDATE item SET preco_por_base = ?, peso_em_falta = ? WHERE id = ?', [ppb, pesoEmFalta, r.id]);
    n++;
  }
  return n;
}

// O peso/contagem de um produto aprende-se DEPOIS da compra (código de barras lido, ficha
// completada). Revê as linhas ainda sem €/base, ou só com o preço da embalagem.
export async function refrescarPpb(db) {
  const [rows] = await db.query(
    `SELECT ${COLS} FROM item i JOIN fatura f ON f.id = i.fatura_id
       JOIN sku_normalizado s ON s.id = i.sku_id ${JOIN_FICHA} WHERE i.is_non_product = 0 AND i.ppb_inferido = 0`);
  return recomp(db, rows, { soSemInformacao: true });
}

export async function recomputarPpbFatura(db, faturaId) {
  const [rows] = await db.query(
    `SELECT ${COLS} FROM item i JOIN fatura f ON f.id = i.fatura_id
       LEFT JOIN sku_normalizado s ON s.id = i.sku_id ${JOIN_FICHA} WHERE i.fatura_id = ?`,
    [faturaId],
  );
  return recomp(db, rows);
}

export async function recomputarPpbSku(db, skuId) {
  const [rows] = await db.query(
    `SELECT ${COLS} FROM item i JOIN fatura f ON f.id = i.fatura_id
       JOIN sku_normalizado s ON s.id = i.sku_id ${JOIN_FICHA} WHERE i.sku_id = ?`,
    [skuId],
  );
  return recomp(db, rows);
}
