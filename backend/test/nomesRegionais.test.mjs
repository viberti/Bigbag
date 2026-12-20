// Nomes BR ↔ PT do mesmo produto: a casa escreve "Abobrinha", o talão diz "Curgete".
import test from 'node:test';
import assert from 'node:assert/strict';
import { tokenCasa, chaveItemLista, grupoDeNome, grafiasDe } from '../src/normaliza/categoria.js';
import { sempreEmbalado, skusDoNome } from '../src/routes/lista.js';
import { casaNomeLista } from '../src/ingest/reconciliarLista.js';
import { nomeBr } from '../src/normaliza/nomesBr.js';
import { doMesmoTipo } from '../src/normaliza/referenciaCatalogo.js';

test('matching nos dois sentidos, com plurais', () => {
  for (const [a, b] of [['curgete', 'abobrinha'], ['courgettes', 'abobrinhas'], ['brocolos', 'brocolis'], ['brocolis', 'brocolo']]) {
    assert.ok(tokenCasa(a, b), `${a}/${b}`);
    assert.ok(tokenCasa(b, a), `${b}/${a}`);
  }
  assert.ok(!tokenCasa('abobora', 'abobrinha'));
  assert.ok(!tokenCasa('brocolo', 'couve'));
});
test('secção pelo nome brasileiro', () => {
  assert.equal(grupoDeNome('Abobrinha'), 'frutas');
  assert.equal(grupoDeNome('Brócolis'), 'frutas');
  assert.equal(grupoDeNome('Brócolis congelado'), 'congelados');
});
test('lista: o mesmo produto com os dois nomes é um só item', () => {
  assert.equal(chaveItemLista('Abobrinhas'), chaveItemLista('Curgete'));
  assert.equal(chaveItemLista('Brócolis'), chaveItemLista('Brócolos'));
  assert.notEqual(chaveItemLista('Abobrinha'), chaveItemLista('Abóbora'));
});
test('o talão risca o que se escreveu em PT-BR', () => {
  assert.ok(casaNomeLista('Abobrinha', ['Curgete Verde']));
  assert.ok(casaNomeLista('Brócolis', ['Brócolos']));
  assert.ok(casaNomeLista('Curgete', ['Courgette']));
  assert.ok(!casaNomeLista('Abobrinha', ['Abóbora']));
  assert.ok(!casaNomeLista('Abobrinha', ['Sopa de Curgete']));
});
test('busca no catálogo inclui as outras grafias', () => {
  assert.ok(grafiasDe('abobrinha').includes('curgete'));
  assert.deepEqual(grafiasDe('arroz'), ['arroz']);
  assert.equal(doMesmoTipo('Abobrinha', [{ nome: 'Curgete Verde Continente' }, { nome: 'Sopa de Curgete' }]).length, 1);
});

test('suco/sumo, abacaxi/ananás, berinjela/beringela, açougue/talho', () => {
  for (const [br, pt, grupo] of [['Suco de laranja', 'Sumo de laranja', 'bebidas'], ['Abacaxis', 'Ananás', 'frutas'], ['Berinjela', 'Beringelas', 'frutas'], ['Açougue', 'Talho', 'carne']]) {
    assert.equal(chaveItemLista(br), chaveItemLista(pt), br);
    assert.equal(grupoDeNome(br), grupo, br);
    assert.equal(grupoDeNome(pt), grupo, pt);
    assert.ok(casaNomeLista(br, [pt]), br);
  }
  assert.ok(!casaNomeLista('Abacaxi', ['Sumo de Ananás']));
});

test('um fresco não herda o preço de um produto com esse sabor', () => {
  const skus = [{ id: 1, nome_canonico: 'Iogurte Skyr Ananás e Coco', grupo: 'lacticinios' }, { id: 2, nome_canonico: 'Salada com Rúcula', grupo: 'frutas' }];
  assert.deepEqual(skusDoNome('Abacaxi', skus), []);
  assert.deepEqual(skusDoNome('Rúcula', skus).map((s) => s.id), [2]);
});

test('"Granola musli" procura o muesli, e a granola continua outro produto', () => {
  const skus = [{ id: 1, nome_canonico: 'Muesli', grupo: 'mercearia' }, { id: 2, nome_canonico: 'Granola', grupo: 'mercearia' }];
  for (const n of ['Granola musli', 'Musli', 'Muesli']) assert.deepEqual(skusDoNome(n, skus).map((s) => s.id), [1], n);
  assert.deepEqual(skusDoNome('Granola', skus).map((s) => s.id), [2]);
  assert.ok(casaNomeLista('Granola musli', ['Muesli']));
  assert.equal(nomeBr('Granola musli'), 'Granola musli');
});

test('cenoura ralada = ripada; "Cenoura" é a inteira', () => {
  const skus = ['Cenoura Ripada', 'Cenoura', 'Cenoura Ralada'].map((nome_canonico, i) => ({ id: i + 1, nome_canonico, grupo: 'frutas' }));
  assert.equal(nomeBr('Cenoura Ripada'), 'Cenoura Ralada');
  assert.equal(chaveItemLista('Cenoura Ralada'), chaveItemLista('Cenoura Ripada'));
  assert.deepEqual(skusDoNome('Cenoura', skus).map((s) => s.id), [2]);
  for (const n of ['Cenoura ralada', 'Cenoura ripada']) assert.deepEqual(skusDoNome(n, skus).map((s) => s.id), [1, 3], n);
  assert.ok(casaNomeLista('Cenoura ralada', ['Cenoura Ripada']) && casaNomeLista('Cenoura ralada', ['Cenoura Ralada']));
  assert.ok(!casaNomeLista('Cenoura', ['Cenoura Ripada']));
  assert.equal(skusDoNome('Queijo ralado', [{ id: 9, nome_canonico: 'Queijo Mozzarella Ralado', grupo: 'lacticinios' }]).length, 1);
});

test('"Queijo creme" é o queijo fresco para barrar, sempre de potinho', () => {
  const skus = [{ id: 1, nome_canonico: 'Queijo Fresco para Barrar', grupo: 'lacticinios' }, { id: 2, nome_canonico: 'Queijo Gouda', grupo: 'lacticinios' }];
  assert.deepEqual(skusDoNome('Queijo creme', skus).map((s) => s.id), [1]);
  assert.ok(sempreEmbalado('Queijo creme') && !sempreEmbalado('Queijo'));
});
