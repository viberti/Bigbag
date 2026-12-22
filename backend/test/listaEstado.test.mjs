// Estado local (otimista + fila offline) da app "Lista" — frontend/src/lista/estado.js.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { enfileirar, aplicar, novaMedida } from '../../frontend/src/lista/estado.js';

test('aplicar add: item novo entra com grupo pelo nome e marca pendente', () => {
  const r = aplicar([], { op: 'add', tmp: 'tmp1', nome: 'Leite meio gordo', quantidade: 2 });
  assert.equal(r.length, 1);
  assert.equal(r[0].id, 'tmp1');
  assert.equal(r[0].quantidade, 2);
  assert.equal(r[0].grupo, 'lacticinios');
  assert.equal(r[0].pendente, true);
});

test('aplicar add: o mesmo nome consolida (soma) e volta a ativo — como o servidor', () => {
  const ini = [{ id: 7, nome: 'Leite', quantidade: 1, estado: 'carrinho', marcado_por: 'Sue' }];
  const r = aplicar(ini, { op: 'add', tmp: 'tmp2', nome: 'leite ', quantidade: 2 });
  assert.equal(r.length, 1);
  assert.equal(r[0].quantidade, 3);
  assert.equal(r[0].estado, 'ativo');
  assert.equal(r[0].marcado_por, null);
});

test('aplicar inc: limites 1..99', () => {
  const ini = [{ id: 1, nome: 'Ovos', quantidade: 1 }];
  assert.equal(aplicar(ini, { op: 'inc', id: 1, inc: -1 })[0].quantidade, 1);
  assert.equal(aplicar(ini, { op: 'inc', id: 1, inc: 200 })[0].quantidade, 99);
});

test('aplicar marcar/desmarcar e remover', () => {
  const ini = [{ id: 1, nome: 'Pão', estado: 'ativo' }, { id: 2, nome: 'Sal', estado: 'ativo' }];
  const m = aplicar(ini, { op: 'marcar', id: 1, marcado: true }, 'Gustavo');
  assert.equal(m[0].estado, 'carrinho');
  assert.equal(m[0].marcado_por, 'Gustavo');
  assert.equal(aplicar(m, { op: 'marcar', id: '1', marcado: false })[0].estado, 'ativo');
  assert.deepEqual(aplicar(ini, { op: 'remover', id: 2 }).map((x) => x.id), [1]);
});

test('enfileirar medida: só o último peso conta', () => {
  let f = enfileirar([], { op: 'medida', id: 3, qtd_medida: 0.5, unidade: 'kg' });
  f = enfileirar(f, { op: 'medida', id: 3, qtd_medida: 0.75, unidade: 'kg' });
  assert.equal(f.length, 1);
  assert.equal(f[0].qtd_medida, 0.75);
});

test('enfileirar remover: limpa as medidas pendentes do alvo', () => {
  let f = enfileirar([], { op: 'medida', id: 3, qtd_medida: 0.5, unidade: 'kg' });
  f = enfileirar(f, { op: 'remover', id: 3 });
  assert.deepEqual(f, [{ op: 'remover', id: 3 }]);
});

test('enfileirar: add offline seguido de remover não manda nada ao servidor', () => {
  let f = enfileirar([], { op: 'add', tmp: 'tmp9', nome: 'Café' });
  f = enfileirar(f, { op: 'remover', id: 'tmp9' });
  assert.deepEqual(f, []);
});

test('novaMedida: passos de 50 g abaixo de 1 kg, 250 g acima, nunca abaixo de 50 g', () => {
  assert.equal(novaMedida(0.5, 1), 0.55);
  assert.equal(novaMedida(1, 1), 1.25);
  assert.equal(novaMedida(1, -1), 0.95);
  assert.equal(novaMedida(1.25, -1), 1);
  assert.equal(novaMedida(0.05, -1), 0.05);
});

test('concluir: tira os riscados do ecrã e vai para o fim da fila (depois das marcações)', () => {
  const ini = [{ id: 1, nome: 'Pão', estado: 'carrinho' }, { id: 2, nome: 'Sal', estado: 'ativo' }];
  assert.deepEqual(aplicar(ini, { op: 'concluir' }).map((x) => x.id), [2]);
  let f = enfileirar([], { op: 'marcar', id: 2, marcado: true });
  f = enfileirar(f, { op: 'concluir' });
  f = enfileirar(f, { op: 'concluir' });
  assert.deepEqual(f.map((x) => x.op), ['marcar', 'concluir']);
});

const fazer = (ops, ini, aEnviar) => {
  const fila = ops.reduce((f, op) => enfileirar(f, op, aEnviar), []);
  return { fila, ecra: fila.reduce((xs, op) => aplicar(xs, op), ini) };
};
const PAO = { id: 1, nome: 'Pão', quantidade: 1, estado: 'ativo' };

test('apagar, desfazer e apagar outra vez sem rede: fica apagado', () => {
  const { fila, ecra } = fazer([{ op: 'remover', id: 1 }, { op: 'restaurar', itens: [PAO] }, { op: 'remover', id: 1 }], [PAO]);
  assert.deepEqual(fila.map((x) => x.op), ['remover', 'restaurar', 'remover']);
  assert.deepEqual(ecra, []);
});

test('toques depois de tirar os riscados e desfazer não mudam o que veio antes', () => {
  const riscado = { ...PAO, estado: 'carrinho' };
  const { fila, ecra } = fazer([
    { op: 'marcar', id: 1, marcado: true }, { op: 'concluir' }, { op: 'restaurar', itens: [riscado] },
    { op: 'marcar', id: 1, marcado: false }, { op: 'inc', id: 1, inc: 1 },
  ], [PAO]);
  assert.deepEqual(fila.map((x) => x.op), ['marcar', 'concluir', 'restaurar', 'marcar', 'inc']);
  assert.equal(ecra[0].estado, 'ativo');
  assert.equal(ecra[0].quantidade, 2);
  assert.deepEqual(fazer([{ op: 'concluir' }, { op: 'restaurar', itens: [riscado] }, { op: 'concluir' }], [riscado]).ecra, []);
});

test('apagar um item ainda a caminho do servidor e desfazer: acaba com um só', () => {
  const add = { op: 'add', tmp: 'tmp1', nome: 'Café', quantidade: 1 };
  const { fila, ecra } = fazer([add, { op: 'remover', id: 'tmp1' }, { ...add, tmp: 'tmp2' }], [], true);
  assert.deepEqual(fila.map((x) => x.op), ['add', 'remover', 'add']);
  assert.deepEqual(ecra.map((x) => x.id), ['tmp2']);
});

test('o mesmo item nunca aparece duas vezes: singular/plural, mudar o nome, Desfazer', () => {
  const b = [{ id: 1, nome: 'Pão', quantidade: 1, estado: 'ativo' }];
  assert.deepEqual(aplicar(b, { op: 'add', tmp: 't', nome: 'pães' }).map((x) => [x.id, x.quantidade]), [[1, 2]]);
  const dois = [{ id: 1, nome: 'Iogurte Grego', quantidade: 2, estado: 'carrinho', marcado_por: 'Sue' }, { id: 2, nome: 'Iogurte', quantidade: 1, estado: 'ativo' }];
  const r = aplicar(dois, { op: 'nome', id: 2, nome: 'Iogurte Grego' });
  assert.deepEqual(r.map((x) => [x.id, x.quantidade, x.estado]), [[2, 3, 'ativo']]);
  const v = aplicar([{ id: 'tmp5', nome: 'Ovos', quantidade: 1, estado: 'ativo' }], { op: 'restaurar', itens: [{ id: 4, nome: 'Ovo', quantidade: 2, estado: 'ativo' }] });
  assert.deepEqual(v.map((x) => [x.id, x.quantidade]), [[4, 3]]);
  assert.equal(aplicar(dois, { op: 'nome', id: 2, nome: 'Skyr' }).length, 2);
});
test('juntar pesos: somam-se os escolhidos; o habitual não conta', () => {
  const p = (id, qtd_medida, medida_derivada) => ({ id, nome: id === 1 ? 'Batata' : 'Batatas', quantidade: 1, estado: 'ativo', unidade: 'kg', qtd_medida, medida_derivada });
  assert.equal(aplicar([p(1, 1.5)], { op: 'restaurar', itens: [p(2, 0.5)] })[0].qtd_medida, 2);
  assert.equal(aplicar([p(1, 1.5)], { op: 'restaurar', itens: [p(2, 2, true)] })[0].qtd_medida, 1.5);
});
