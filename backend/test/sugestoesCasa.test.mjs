import { test } from 'node:test';
import assert from 'node:assert/strict';
import { juntarProdutos, procurarProdutos, pareceNome } from '../src/sugestoesCasa.js';
import { PRODUTOS_LISTA, comecaPorProduto, estaNaTabela } from '../src/normaliza/produtosLista.js';

const AGORA = new Date('2027-01-02T12:00:00Z').getTime();
const escrito = (nome, dias = 1, ultima = '2026-12-30', so_scan = false) => ({ nome, dias, ultima, so_scan });
const ver = (q, escritos = [], comprados = []) => procurarProdutos(juntarProdutos(escritos, comprados, AGORA), q).map((x) => x.mostrar);

test('só produtos: nem palavra solta do catálogo, nem marca, nem nome estrangeiro de código de barras', () => {
  const r = ver('ol', [escrito('Olive Fantasia In Olio', 1, '2026-12-30', true)], [{ nome: 'Olho', idas: 9 }, { nome: 'Olá Mix', idas: 4 }]);
  assert.deepEqual(r, ['Óleo', 'Óleo de Coco']);
});
test('o que mais se escreve e compra vem primeiro; começar pelo texto vale mais do que tê-lo no meio', () => {
  const r = ver('pão', [escrito('Pão de Queijo', 9)], [{ nome: 'Pão de Centeio', idas: 5 }]);
  assert.deepEqual(r.slice(0, 3), ['Pão', 'Pão de Queijo', 'Pão de Centeio']); // "Pão" é o texto inteiro
  assert.equal(ver('leite').at(0), 'Leite');
  assert.ok(ver('leite').indexOf('Doce de Leite') === -1 || ver('leite').indexOf('Doce de Leite') > ver('leite').indexOf('Leite de Coco'));
});
test('com duas letras só aparece o que começa por elas', () => {
  assert.ok(ver('co').every((n) => /^co/i.test(n)));
  assert.ok(ver('ca').every((n) => /^ca/i.test(n)));
});
test('sem repetidos: plural, acento e nome de Portugal são o mesmo produto', () => {
  const r = ver('abobr', [escrito('Abobrinhas', 2)], [{ nome: 'Curgete Verde', idas: 5 }, { nome: 'Curgete', idas: 2 }]);
  assert.deepEqual(r, ['Abobrinha']);
  assert.deepEqual(ver('curg', [], [{ nome: 'Curgete', idas: 2 }]), ['Abobrinha']);
  assert.equal(ver('maca', [escrito('Maça', 4)])[0], 'Maçã');
});
test('quem escreve "requei" lê "Requeijão", que na lista fica "Queijo Branco"', () => {
  const r = procurarProdutos(juntarProdutos([escrito('Requeijão', 9)], [], AGORA), 'requei');
  assert.equal(r[0].mostrar, 'Requeijão');
  assert.equal(r[0].casa, true);
});
test('vai para a lista o nome que a casa compra, e não o genérico', () => {
  const r = procurarProdutos(juntarProdutos([], [{ nome: 'Leite Achocolatado', idas: 9 }], AGORA), 'achoc');
  assert.deepEqual([r[0].nome, r[0].mostrar], ['Leite Achocolatado', 'Achocolatado']);
});
test('o que a casa escreve aparece mesmo fora da tabela: recente ou repetido; recado antigo de uma vez só, não', () => {
  assert.deepEqual(ver('zimb', [escrito('Zimbolão da vó', 1, '2026-12-30')]), ['Zimbolão da vó']);
  assert.deepEqual(ver('zimb', [escrito('Zimbolão da vó', 2, '2026-06-01')]), ['Zimbolão da vó']);
  assert.deepEqual(ver('zimb', [escrito('Zimbolão da vó', 1, '2026-06-01')]), []);
});
test('lixo não é nome', () => {
  for (const n of ['[object Object]', '8008343201070', 'Detergente XYZ', 'Pepino l', '', null]) assert.equal(pareceNome(n), false, String(n));
  for (const n of ['Pão de Forma', 'Água', 'Leite UHT', 'Ovos']) assert.equal(pareceNome(n), true, n);
});
test('compra avulsa com nome comprido não vira sugestão; a que se repete, sim', () => {
  assert.ok(!ver('bolo', [], [{ nome: 'Bolo Fofo Gigante de Festa', idas: 1 }]).some((n) => /Gigante/.test(n)));
  assert.ok(ver('bolo', [], [{ nome: 'Bolo de Fubá', idas: 2 }]).includes('Bolo de Fubá'));
  assert.ok(!ver('lava', [], [{ nome: 'Lava', idas: 4 }]).includes('Lava'));
});
test('a tabela: todos são produtos reconhecidos, sem repetidos, e no máximo 8 sugestões', () => {
  assert.ok(PRODUTOS_LISTA.length > 400);
  assert.ok(PRODUTOS_LISTA.every((n) => pareceNome(n) && comecaPorProduto(n) && estaNaTabela(n)));
  assert.ok(ver('ca').length <= 8);
  assert.deepEqual(ver('a'), []);
});
