// Reconciliação da LISTA DE COMPRAS partilhada com um talão ingerido: os itens
// da lista que aparecem na compra saem sozinhos (estado 'comprado', ligados à
// fatura); os restantes ficam para a próxima ida. Matching DETERMINÍSTICO (sem
// LLM): todos os tokens significativos do nome da lista têm de aparecer no nome
// do produto comprado (canónico, simplificado ou descrição do talão), com
// tolerância a acentos (PT-BR "higiênico" ↔ PT "higiénico") e singular/plural
// ("Bananas" casa "Banana"). Conservador: token a mais na lista → NÃO casa.
const STOP = new Set(['de', 'da', 'do', 'das', 'dos', 'e', 'com', 'sem', 'para', 'em', 'a', 'o', 'os', 'as', 'un', 'kg', 'g', 'ml', 'l', 'cl']);
import { paraTalao } from '../normaliza/nomesBr.js';
import { grupoGeral, pedidoGeral, leiteDaMerenda } from '../normaliza/gruposLista.js';
import { mesmoPedido } from '../normaliza/detalheCompra.js';
import { normAlfa as norm, tokenRegional, singularizar } from '../normaliza/categoria.js'; // unificação 2026-06-13 (collapse/trim extra é inócuo: usos tokenizam)
const stem = (t) => { const r = tokenRegional(t); return r !== singularizar(t) ? r : t.replace(/s$/, ''); }; // "Abobrinha" sai com o talão que diz "Curgete"
const toks = (s) => [...new Set(norm(paraTalao(s)).split(/\s+/).filter((t) => t.length >= 3 && !STOP.has(t)).map(stem))];

// "Chocolate de Leite" não é leite, "Polpa de Tomate" não é tomate: o que vem depois do conector é
// ingrediente/sabor. Por isso pelo menos uma palavra pedida tem de estar na CABEÇA do nome (antes
// do 1.º conector). Exceção: cortes, espécies e embalagens ("Filete de Pescada" é pescada).
const PORCAO = new Set(['filete', 'file', 'peito', 'perna', 'coxa', 'asa', 'bife', 'lombo', 'lombinho', 'posta', 'medalhao', 'costeleta', 'entrecosto',
  'espetada', 'carne', 'miolo', 'lata', 'pack', 'pacote', 'embalagem', 'garrafa', 'saco', 'caixa', 'duzia', 'cacho', 'rolo', 'capsula', 'saqueta']);
function cabeca(nome) {
  const partes = norm(paraTalao(nome)).split(/\s(?:de|do|da|dos|das|com|em|para|sabor)\s/);
  const h = toks(partes[0]);
  return h.length && h.every((t) => PORCAO.has(t)) ? new Set([...h, ...toks(partes[1] || '')]) : new Set(h);
}

// O nome da lista casa com um produto comprado? (todos os tokens da lista
// presentes em QUALQUER um dos textos candidatos do produto, um deles na cabeça)
export function casaNomeLista(nomeLista, candidatos) {
  const geral = pedidoGeral(nomeLista); // "Carne" sai com qualquer carne bovina, "Fruta" com qualquer fruta menos banana (dono, 2026-12-23)
  if (geral) return grupoGeral(candidatos.find(Boolean)) === geral;
  const alvo = toks(nomeLista);
  if (!alvo.length) return false;
  if (!mesmoPedido(nomeLista, candidatos.find(Boolean))) return false; // cápsulas ou descafeinado não riscam "Café"; o 1.º nome é o do produto, o mais completo
  for (const c of candidatos) {
    if (!c) continue;
    const set = new Set(toks(c));
    const cab = cabeca(c);
    if (alvo.every((t) => set.has(t)) && alvo.some((t) => cab.has(t))) return true;
  }
  return false;
}

// O pacotinho de 200 ml só se reconhece na linha do talão ("LEITE UHT M/GORDO CNT 3*200ML"): é o leite da merenda, não o litro.
const LEITE_SIMPLES = /^leites?( (uht|magro|meio gordo|inteiro|gordo|desnatado|semidesnatado|integral))*$/;
export function riscaLinha(nome, p) {
  const peq = LEITE_SIMPLES.test(norm(p.c)) && /(?:^|\D)(?:200\s*ml|20\s*cl)\b/i.test(p.d || '');
  if (leiteDaMerenda(nome)) return peq;
  return !(peq && LEITE_SIMPLES.test(norm(nome))) && casaNomeLista(nome, candidatos(nome, p));
}
// a linha crua do talão é abreviada e sem conectores ("CHOC LEITE") → só decide se não houver nome limpo
// ou se a sua 1.ª palavra for a pedida ("NUTELLA 400G", cujo nome limpo é "Creme de Avelã")
const candidatos = (nome, p) => [p.c, p.ns, !p.c || toks(nome).includes(toks(p.d)[0]) ? p.d : null];

// Corre no fim da ingestão de cada fatura. Devolve { comprados: [nomes], restantes }.
// Vale para TODAS as listas (migr. 099: 'bigbag' e 'simples') de propósito — o que o talão
// prova que se comprou sai de qualquer lista da casa, não só da do BigBag.
export async function reconciliarListaComFatura(pool, faturaId) {
  // Talão ANTIGO (PDF importado semanas depois) não risca o que se escreveu na lista depois dessa compra.
  const [listaItens] = await pool.query(
    `SELECT li.id, li.nome FROM lista_item li JOIN fatura f ON f.id = ?
      WHERE li.estado IN ('ativo','carrinho') AND DATE(li.criado_em) <= f.data_compra`, [faturaId]);
  if (!listaItens.length) return { comprados: [], restantes: 0 };
  const [produtos] = await pool.query(
    `SELECT i.descricao_original AS d, s.nome_canonico AS c, s.nome_simplificado AS ns
       FROM item i LEFT JOIN sku_normalizado s ON s.id = i.sku_id
      WHERE i.fatura_id = ? AND i.is_non_product = 0`,
    [faturaId],
  );
  const sai = listaItens.filter((li) => produtos.some((p) => riscaLinha(li.nome, p)));
  if (sai.length) {
    await pool.query("UPDATE lista_item SET estado = 'comprado', fatura_id = ? WHERE id IN (?)", [faturaId, sai.map((x) => x.id)]);
  }
  return { comprados: sai.map((x) => x.nome), restantes: listaItens.length - sai.length };
}
