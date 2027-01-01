// Fila da lista na v2 (frontend/src/v2/listaFila.js) contra um servidor de mentira: resposta perdida
// não soma duas vezes, e o que a outra pessoa muda aparece com a lista aberta.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { umaVez, opValida } from '../src/listaOp.js';
import { enfileirar, marcarTentada } from '../../frontend/src/lista/estado.js';

const guardado = new Map();
globalThis.localStorage = { getItem: (k) => guardado.get(k) ?? null, setItem: (k, v) => guardado.set(k, String(v)), removeItem: (k) => guardado.delete(k) };

let itens, ops, versao, perder, cair, pedidos, antesDeResponder;
beforeEach(() => { itens = []; ops = new Map(); versao = 1; perder = 0; cair = false; pedidos = []; antesDeResponder = null; });
const resp = (status, corpo, etag) => ({ ok: status < 400, status, json: async () => corpo, headers: { get: () => etag || null } });
globalThis.fetch = async (url, o = {}) => {
  const metodo = o.method || 'GET'; const corpo = o.body ? JSON.parse(o.body) : {};
  if (cair) throw new Error('sem rede');
  pedidos.push(`${metodo} ${url}`);
  let r;
  if (metodo === 'GET') {
    const etag = `"${versao}"`;
    r = o.headers?.['If-None-Match'] === etag ? resp(304, null, etag) : resp(200, { itens: structuredClone(itens) }, etag);
  } else {
    if (!corpo.op || !ops.has(corpo.op)) {
      versao += 1;
      if (metodo === 'POST') { itens.push({ id: itens.length + 1, nome: corpo.nome, quantidade: corpo.quantidade || 1, estado: 'ativo' }); }
      if (metodo === 'PATCH') { const it = itens.find((x) => url.endsWith(`/${x.id}`)); if (corpo.inc) it.quantidade += corpo.inc; if (corpo.marcado) it.estado = 'carrinho'; }
      if (corpo.op) ops.set(corpo.op, itens.length);
    }
    r = resp(200, { ok: true, id: itens.length });
  }
  if (perder > 0 && metodo !== 'GET') { perder -= 1; throw new Error('resposta perdida'); }
  if (antesDeResponder) { const f = antesDeResponder; antesDeResponder = null; await f(); }
  return r;
};
const F = await import('../../frontend/src/v2/listaFila.js');

test('adicionar e "+" com a resposta perdida: o reenvio não soma outra vez', async () => {
  perder = 1;
  assert.equal(await F.juntar([{ nome: 'Leite' }]), false);
  assert.equal(await F.despachar(), true);
  assert.deepEqual(itens.map((x) => [x.nome, x.quantidade]), [['Leite', 1]]);
  perder = 1;
  await F.mudar({ op: 'inc', id: 1, inc: 1 });
  await F.mudar({ op: 'inc', id: 1, inc: 1 }); // novo toque depois da falha: conta, sem se juntar ao já tentado
  assert.equal(await F.despachar(), true);
  assert.equal(itens[0].quantidade, 3);
});

test('apagar um item cujo "adicionar" ficou sem resposta apaga-o no servidor', () => {
  const add = { op: 'add', tmp: 'tmp1', nome: 'Pão' };
  const f = enfileirar(marcarTentada([add], () => 'oid-1'), { op: 'remover', id: 'tmp1' });
  assert.deepEqual(f.map((x) => x.op), ['add', 'remover']);
  assert.equal(enfileirar([add], { op: 'remover', id: 'tmp1' }).length, 0); // nunca enviado: não há o que apagar
  assert.equal(marcarTentada(f)[0].oid, 'oid-1'); // o id não muda entre reenvios
});

test('lista aberta: mostra o que a outra pessoa fez e não repete o que não mudou', async () => {
  itens = [{ id: 1, nome: 'Ovos', quantidade: 1, estado: 'ativo' }];
  await F.lerLista();
  assert.deepEqual(await F.lerMudancas(), { offline: false }); // 304
  itens[0].estado = 'carrinho'; versao += 1;
  assert.equal((await F.lerMudancas()).itens[0].estado, 'carrinho');
  cair = true;
  assert.deepEqual(await F.lerMudancas(), { offline: true });
});

test('leitura pedida antes de um toque daqui não o desfaz no ecrã', async () => {
  itens = [{ id: 1, nome: 'Ovos', quantidade: 1, estado: 'ativo' }]; versao = 50;
  antesDeResponder = () => F.mudar({ op: 'marcar', id: 1, marcado: true });
  assert.equal((await F.lerMudancas()).itens, undefined);
  assert.equal((await F.lerMudancas()).itens[0].estado, 'carrinho'); // a seguinte já traz o toque
});

test('umaVez: a 2.ª vez devolve o resultado da 1.ª; erro desfaz tudo; sem op faz sempre', async () => {
  const tabela = new Map(); let desfeito = 0;
  const lig = {
    beginTransaction: async () => {}, commit: async () => {}, release: () => {}, rollback: async () => { desfeito += 1; tabela.delete('op-falha-1'); },
    query: async (sql, p) => {
      if (/^INSERT/.test(sql)) { if (tabela.has(p[0])) return [{ affectedRows: 0 }]; tabela.set(p[0], null); return [{ affectedRows: 1 }]; }
      if (/^UPDATE/.test(sql)) { tabela.set(p[1], p[0]); return [{}]; }
      return [[{ item_id: tabela.get(p[0]) }]];
    },
  };
  const pool = { getConnection: async () => lig }; let n = 0;
  const fazer = async () => { n += 1; return { id: 7 }; };
  await umaVez(pool, 'op-12345', fazer);
  assert.equal((await umaVez(pool, 'op-12345', fazer)).id, 7);
  assert.equal(n, 1);
  await assert.rejects(umaVez(pool, 'op-falha-1', async () => { throw new Error('x'); }));
  assert.equal(desfeito, 1);
  await umaVez(pool, undefined, fazer); await umaVez(pool, 'curta', fazer);
  assert.equal(n, 3);
  assert.equal(opValida({}), null);
});

test('leitura pedida antes de juntar um produto: volta a ler e o produto não some', async () => {
  itens = [{ id: 1, nome: 'Ovos', quantidade: 1, estado: 'ativo' }]; versao = 90;
  antesDeResponder = () => F.juntar([{ nome: 'Pão' }]);
  assert.deepEqual((await F.lerLista()).itens.map((x) => x.nome), ['Ovos', 'Pão']);
});

test('"Terminei" e sair logo da tela: ao voltar, os produtos já comprados não reaparecem', async () => {
  itens = [{ id: 51, nome: 'Arroz', quantidade: 1, estado: 'carrinho' }, { id: 52, nome: 'Sal', quantidade: 1, estado: 'ativo' }];
  versao += 1;
  await F.lerLista();
  await F.mudar({ op: 'concluir' }); // sem nova leitura da lista a seguir
  assert.deepEqual(F.listaGuardada().map((x) => x.nome), ['Sal']);
});
