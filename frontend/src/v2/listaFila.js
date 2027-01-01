// Fila offline da lista na v2: cada mudança entra na fila (localStorage) e segue por ordem; sem rede
// fica guardada e é enviada na próxima vez. Mesmas regras da app "Lista" (lista/estado.js).
import { adicionarListaItem, atualizarListaItem, removerListaItem, obterLista, concluirLista, restaurarLista } from '../api.js';
import { enfileirar, aplicar, marcarTentada } from '../lista/estado.js';
import { resolverId } from '../listaOutbox.js';

const K_FILA = 'bb_v2_lista_fila', K_CACHE = 'bb_v2_lista_cache', K_MERCADO = 'bb_v2_lista_cache_mercado';
const ler = (k) => { try { return JSON.parse(localStorage.getItem(k)) || []; } catch { return []; } };
const gravar = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* sem espaço */ } };

let fila = ler(K_FILA);
let remap = {};            // tmp → id do servidor (nesta sessão)
let aEnviar = false;       // a 1.ª operação está a caminho
let emCurso = null;        // despacho em curso (um de cada vez)
let mudancas = 0;          // sobe a cada mudança feita aqui: uma leitura pedida antes dela já não vale
let vista = null;          // última lista lida: { mercado, etag, mudancas }

const ehTmp = (id) => String(id).startsWith('tmp');
export const idAtual = (id) => resolverId(id, remap); // o provisório que já chegou ao servidor tem outro
export const novoTmp = () => `tmp${Date.now()}${Math.random().toString(36).slice(2, 6)}`;

function enviarOp(op) {
  if (op.op === 'add') return adicionarListaItem({ nome: op.nome, quantidade: op.quantidade, ean: op.ean || undefined, op: op.oid });
  if (op.op === 'concluir') return concluirLista();
  if (op.op === 'restaurar') {
    const itens = op.itens.map((x) => ({ id: resolverId(x.id, remap), estado: x.estado })).filter((x) => !ehTmp(x.id));
    return itens.length ? restaurarLista(itens) : null;
  }
  const id = resolverId(op.id, remap);
  if (ehTmp(id)) return null; // o 'add' foi recusado → não há alvo
  if (op.op === 'remover') return removerListaItem(id);
  if (op.op === 'inc') return atualizarListaItem(id, { inc: op.inc, op: op.oid });
  if (op.op === 'qtd') return atualizarListaItem(id, { quantidade: op.quantidade });
  if (op.op === 'medida') return atualizarListaItem(id, { qtd_medida: op.qtd_medida, unidade: op.unidade });
  if (op.op === 'marcar') return atualizarListaItem(id, { marcado: op.marcado });
  if (op.op === 'nome') return atualizarListaItem(id, { nome: op.nome });
  return null;
}

async function esvaziarFila() {
  while (fila.length) {
    fila = marcarTentada(fila);
    gravar(K_FILA, fila); // antes de enviar: se a app fechar a meio, o reenvio leva o mesmo id
    const op = fila[0];
    aEnviar = true;
    try {
      const r = await enviarOp(op);
      if (op.op === 'add' && r?.id != null) remap[op.tmp] = r.id;
    } catch (e) {
      // pedido recusado (4xx) → descarta; 401 (sessão), rede e 5xx → mantém para depois
      if (!/\s4\d\d$/.test(e?.message || '')) return false;
    } finally { aEnviar = false; }
    // "Terminei" e logo a seguir ler o talão: a lista fecha antes da leitura seguinte, e ao voltar apareciam os produtos já comprados
    if (op.op === 'concluir') gravar(K_CACHE, aplicar(ler(K_CACHE), op));
    mudancas += 1;
    fila = fila.slice(1).map((x) => (x.id != null ? { ...x, id: resolverId(x.id, remap) } : x));
    gravar(K_FILA, fila);
  }
  return true;
}

// Envia o que houver. true = fila vazia; false = sem rede/servidor em baixo (fica guardado).
// O `finally` fica na promessa (e não dentro da função): com a fila vazia ela acaba antes de
// `emCurso` ser atribuído, e o despacho ficava "em curso" para sempre.
export function despachar() {
  emCurso ||= esvaziarFila().finally(() => { emCurso = null; });
  return emCurso;
}

export function mudar(op) {
  const o = op.id != null ? { ...op, id: resolverId(op.id, remap) } : { ...op };
  fila = enfileirar(fila, o, aEnviar);
  mudancas += 1;
  gravar(K_FILA, fila);
  return despachar();
}

export const juntar = (produtos) => {
  for (const p of produtos) {
    fila = enfileirar(fila, { op: 'add', tmp: p.tmp || novoTmp(), nome: p.nome, quantidade: p.quantidade || 1, ean: p.ean || null }, aEnviar);
  }
  mudancas += 1;
  gravar(K_FILA, fila);
  return despachar();
};

// DESFAZER (apagar ou tirar os riscados): segue pela fila, a seguir ao que desfaz. Item que nunca
// chegou ao servidor não existe lá → volta a ser adicionado.
export function repor(itens) {
  const ids = itens.map((x) => ({ ...x, id: resolverId(x.id, remap) }));
  const la = ids.filter((x) => !ehTmp(x.id));
  if (la.length) mudar({ op: 'restaurar', itens: la });
  return juntar(ids.filter((x) => ehTmp(x.id)));
}

const comPendentes = (itens) => fila.reduce((xs, op) => aplicar(xs, op), itens);

// A lista a mostrar: a do servidor (ou a última guardada, sem rede) com o que falta enviar por cima.
// `mercado`: a lista feita para esse mercado. Sem rede, se a guardada era para outro, os preços não servem.
const semPrecos = (it) => ({ ...it, melhor_preco: null, melhor_loja: null, preco_mercado: null, preco_pago: null, preco_ref: null, preco_outro: null, promo: null, la: undefined });
export async function lerLista(mercado = null) {
  await despachar();
  let antes = mudancas;
  try {
    let d = await obterLista(mercado || undefined, undefined, !!mercado);
    // mexeu-se na lista com a leitura a caminho: a resposta é de antes e fazia desaparecer o que se acabou de juntar
    if (mudancas !== antes) { await despachar(); antes = mudancas; d = await obterLista(mercado || undefined, undefined, !!mercado); }
    vista = { mercado, etag: d.etag, mudancas: antes };
    gravar(K_CACHE, d.itens || []); gravar(K_MERCADO, { loja: mercado });
    return { itens: comPendentes(d.itens || []), offline: false };
  } catch {
    const guardada = ler(K_CACHE);
    return { itens: comPendentes((ler(K_MERCADO).loja || null) === mercado ? guardada : guardada.map(semPrecos)), offline: true };
  }
}

// A última lista vista neste telefone, já, enquanto a do servidor não chega (o app abre na Lista). null = nunca houve.
export function listaGuardada(mercado = null) {
  let tem = null; try { tem = localStorage.getItem(K_CACHE); } catch { /* privado */ }
  if (tem == null) return null;
  const g = ler(K_CACHE);
  return comPendentes((ler(K_MERCADO).loja || null) === mercado ? g : g.map(semPrecos));
}

// Mudanças feitas por OUTRA pessoa, com a lista aberta (pergunta-se de poucos em poucos segundos; sem
// novidade o servidor responde 304 e não calcula nada). Devolve { itens } só quando há lista nova para
// mostrar; {} = nada de novo, ou mexeu-se aqui entretanto (fica para a próxima); offline = sem servidor.
export async function lerMudancas(mercado = null) {
  if (!(await despachar())) return { offline: true };
  const antes = mudancas;
  const etag = vista?.mercado === mercado && vista.mudancas === antes ? vista.etag : undefined;
  try {
    const d = await obterLista(mercado || undefined, etag, !!mercado);
    if (d.naoMudou || mudancas !== antes || fila.length) return { offline: false };
    vista = { mercado, etag: d.etag, mudancas: antes };
    gravar(K_CACHE, d.itens || []); gravar(K_MERCADO, { loja: mercado });
    return { itens: d.itens || [], offline: false };
  } catch { return { offline: true }; }
}
