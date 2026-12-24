// Estado LOCAL da app "Lista" — lógica PURA (sem React, sem rede), testada em
// backend/test/listaEstado.test.mjs.
//
// A app é otimista: cada toque muda a lista no ecrã JÁ e entra numa fila (outbox) que
// é enviada ao servidor por ordem. No mercado a rede falha; a fila sobrevive em
// localStorage e é enviada quando ela voltar. A coalescência das operações é a do
// listaOutbox.js do BigBag (fonte única); aqui só se acrescenta a operação 'medida'
// (peso absoluto de um item vendido a peso), que o outbox antigo não conhecia.
import { coalescar } from '../listaOutbox.js';
import { chaveItemLista, grupoNaLista } from '../../../backend/src/normaliza/categoria.js';
import { nomeLista } from '../../../backend/src/normaliza/nomeLista.js';

// `aEnviar`: a 1.ª operação da fila está a caminho do servidor → é intocável (já seguiu com o valor
// que tinha). Juntar-lhe um toque novo perdia-o, porque ela sai da fila assim que o servidor responde.
// Uma operação já TENTADA (`tentada`: a resposta pode ter-se perdido) fica igual até ser confirmada: o
// servidor reconhece-a pelo `oid` e, se já a fez, ignoraria o que se lhe tivesse juntado entretanto.
export function enfileirar(fila, op, aEnviar = false) {
  if (op.op === 'remover' && fila.some((x) => x.op === 'add' && x.tentada && mesmo(x.tmp, op.id))) return [...fila, { ...op }];
  if ((aEnviar || fila[0]?.tentada) && fila.length) {
    const [primeira, ...resto] = fila;
    const nova = enfileirar(resto, op);
    // apagar um item cujo 'add' já vai a caminho: ele vai existir no servidor → é preciso apagá-lo lá
    if (op.op === 'remover' && primeira.op === 'add' && String(primeira.tmp) === String(op.id)) nova.push({ ...op });
    return [primeira, ...nova];
  }
  // 'limpar' e 'restaurar' (Desfazer) valem pela ordem em que foram feitos
  if (op.op === 'limpar' || op.op === 'restaurar') return [...fila, { ...op }];
  // 'concluir' (tirar os riscados como comprados) aplica-se ao estado do servidor naquele momento:
  // vai para o fim da fila, depois das marcações pendentes; dois seguidos valem um.
  if (op.op === 'concluir') {
    return fila.length && fila[fila.length - 1].op === 'concluir' ? fila.map((x) => ({ ...x })) : [...fila, { ...op }];
  }
  // e são uma BARREIRA: o que se toca depois deles não se junta ao que veio antes (senão "riscar, tirar
  // os riscados, desfazer, desriscar" mudava a marcação antiga e o item voltava riscado)
  const b = fila.findLastIndex((x) => ['limpar', 'restaurar', 'concluir'].includes(x.op));
  if (b >= 0) return [...fila.slice(0, b + 1).map((x) => ({ ...x })), ...enfileirar(fila.slice(b + 1), op)];
  if (op.op === 'medida') {
    // valor absoluto → só o último conta
    return [...fila.filter((x) => !(x.op === 'medida' && String(x.id) === String(op.id))), { ...op }];
  }
  if (op.op === 'remover') {
    // o coalescar já limpa inc/qtd/marcar/nome do alvo; limpa também as 'medida'
    return coalescar(fila.filter((x) => !(x.op === 'medida' && String(x.id) === String(op.id))), op);
  }
  return coalescar(fila, op);
}

const mesmo = (a, b) => String(a) === String(b);
const chave = (n) => chaveItemLista(nomeLista(n)); // o que se mostra igual é o mesmo item (a mesma chave do servidor)

// O item `id` ficou igual a outro (mudou de nome, ou voltou com o Desfazer): fica só ele, com as quantidades somadas.
// Um deles por comprar → o conjunto está por comprar. Como `juntarNoItem` no servidor.
export function juntarNo(itens, id) {
  const eu = itens.find((x) => mesmo(x.id, id));
  const iguais = eu ? itens.filter((x) => x !== eu && chave(x.nome) === chave(eu.nome)) : [];
  if (!iguais.length) return itens;
  const todos = [eu, ...iguais], ativo = todos.some((x) => x.estado !== 'carrinho');
  const pesos = todos.filter((x) => Number(x.qtd_medida) > 0 && !x.medida_derivada); // peso escolhido, não o habitual
  const junto = { ...eu, quantidade: Math.min(99, todos.reduce((s, x) => s + (x.quantidade || 1), 0)),
    estado: ativo ? 'ativo' : 'carrinho', marcado_por: ativo ? null : eu.marcado_por };
  if (pesos.length) Object.assign(junto, { unidade: pesos[0].unidade, medida_derivada: false,
    qtd_medida: Math.round(pesos.reduce((s, x) => s + Number(x.qtd_medida), 0) * 1000) / 1000 });
  return itens.filter((x) => !iguais.includes(x)).map((x) => (x === eu ? junto : x));
}

// Chamar ANTES de enviar: marca a 1.ª operação como tentada e dá-lhe o id que vai em todos os reenvios.
export const novoOid = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12).padEnd(10, '0')}`;
export function marcarTentada(fila, gerar = novoOid) {
  if (!fila.length || (fila[0].tentada && fila[0].oid)) return fila;
  return [{ ...fila[0], tentada: true, oid: fila[0].oid || gerar() }, ...fila.slice(1)];
}

// Aplica UMA operação à lista do ecrã (devolve uma lista nova). `quem` = nome de quem risca.
export function aplicar(itens, op, quem = null) {
  switch (op.op) {
    case 'add': {
      // mesma consolidação que o servidor faz: o mesmo nome soma quantidade
      const ja = itens.find((x) => chave(x.nome) === chave(op.nome));
      if (ja) {
        return itens.map((x) => (x === ja
          ? { ...x, quantidade: Math.min(99, (x.quantidade || 1) + (op.quantidade || 1)), estado: 'ativo', marcado_por: null }
          : x));
      }
      return [...itens, {
        id: op.tmp, nome: op.nome, ean: op.ean || null, quantidade: op.quantidade || 1,
        estado: 'ativo', grupo: grupoNaLista(op.nome) || 'outros', pendente: true, adicionado_por: quem,
      }];
    }
    case 'inc':
      return itens.map((x) => (mesmo(x.id, op.id)
        ? { ...x, quantidade: Math.max(1, Math.min(99, (x.quantidade || 1) + op.inc)) } : x));
    case 'qtd':
      return itens.map((x) => (mesmo(x.id, op.id) ? { ...x, quantidade: op.quantidade } : x));
    case 'nome':
      return juntarNo(itens.map((x) => (mesmo(x.id, op.id) ? { ...x, nome: op.nome } : x)), op.id);
    case 'limpar':
      return [];
    case 'restaurar': // op.itens = os itens tal como estavam no ecrã
      return op.itens.filter((r) => !itens.some((x) => mesmo(x.id, r.id)))
        .reduce((xs, r) => juntarNo([...xs, r], r.id), itens);
    case 'medida':
      return itens.map((x) => (mesmo(x.id, op.id) ? { ...x, qtd_medida: op.qtd_medida, unidade: op.unidade } : x));
    case 'marcar':
      return itens.map((x) => (mesmo(x.id, op.id)
        ? { ...x, estado: op.marcado ? 'carrinho' : 'ativo', marcado_por: op.marcado ? quem : null } : x));
    case 'remover':
      return itens.filter((x) => !mesmo(x.id, op.id));
    case 'concluir':
      return itens.filter((x) => x.estado !== 'carrinho');
    default:
      return itens;
  }
}

// Passo do stepper de PESO: fino abaixo de 1 kg/L, mais largo acima.
export const passoPeso = (q) => ((Number(q) || 0) < 1 ? 0.05 : 0.25);
export function novaMedida(q, sentido) {
  const atual = Number(q) || 0.5;
  const novo = Math.round((atual + sentido * passoPeso(sentido < 0 ? atual - 0.001 : atual)) * 1000) / 1000;
  return Math.max(0.05, novo);
}
