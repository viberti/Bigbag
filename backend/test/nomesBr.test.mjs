// Nomes em PT-BR: o que se mostra e o caminho de volta para procurar (dono, 2026-12-20).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { nomeBr, paraTalao, comecoNoTalao } from '../src/normaliza/nomesBr.js';
import { chaveItemLista, grupoDeNome } from '../src/normaliza/categoria.js';
import { casaNomeLista } from '../src/ingest/reconciliarLista.js';
import { skusDoNome } from '../src/routes/lista.js';

test('mostra em PT-BR, com as maiúsculas do original', () => {
  for (const [pt, br] of [['Curgete Verde', 'Abobrinha Verde'], ['Curgete', 'Abobrinha'], ['Leite Meio-Gordo UHT', 'Leite Semidesnatado UHT'], ['Natas', 'Creme de leite'],
    ['Natas Frescas para Bater', 'Creme de Leite Fresco para Bater'], ['Carne Picada Bovina', 'Carne Moída Bovina'], ['Preparado de Carne Picada Bovino', 'Preparado de Carne Moída Bovino'],
    ['Pimento Vermelho', 'Pimentão Vermelho'], ['Pimentão Doce', 'Páprica Doce'], ['Pão Ralado com Alho', 'Farinha de Rosca com Alho'], ['Rolos de Cozinha', 'Papel Toalha'],
    ['Cápsulas Máquina Loiça', 'Cápsulas Máquina de Lavar Louça'], ['Amaciador de Cabelo', 'Condicionador'], ['Amaciador de Roupa', 'Amaciante de Roupa'], ['Couve Brócolo', 'Brócolis']]) assert.equal(nomeBr(pt), br);
});
test('palavras que enganam ficam como estão', () => {
  for (const n of ['Tomilho Picado', 'Queijo Parmesão Ralado', 'Arroz Integral', 'Frango Inteiro', 'Presunto Serrano', 'Requeijão', 'Leite de Coco', 'Leite Condensado Magro', 'Esfregão Salva-Unhas', 'Iogurte com Natas', 'Café Gelado', 'Manteiga', 'Pão', '']) assert.equal(nomeBr(n), n);
});
test('mostrar duas vezes não muda mais nada', () => {
  for (const n of ['Esfregona', 'Pimento', 'Natas', 'Chocolate Negro', 'Alperce Seco', 'Lixívia']) assert.equal(nomeBr(nomeBr(n)), nomeBr(n));
});
test('o que se escreve em PT-BR encontra o nome do talão', () => {
  assert.equal(paraTalao('Creme de leite').toLowerCase(), 'natas');
  assert.equal(paraTalao('Carne moída').toLowerCase(), 'carne picada');
  assert.equal(paraTalao('Leite desnatado').toLowerCase(), 'leite magro');
  assert.equal(paraTalao('Pimentão').toLowerCase(), 'pimento');
  assert.equal(nomeBr('Queijo Mozzarella Light'), 'Queijo Mussarela Light');
  assert.equal(grupoDeNome('Muçarela'), 'lacticinios'); assert.equal(grupoDeNome('Mussarela'), 'lacticinios');
  assert.equal(paraTalao('Pimentão doce'), 'Pimentão doce'); // a especiaria dos talões
  assert.equal(chaveItemLista('Creme de leite'), chaveItemLista('natas'));
  assert.notEqual(chaveItemLista('Creme de leite'), chaveItemLista('leite'));
  assert.ok(casaNomeLista('Creme de leite', ['Natas para Cozinhar']));
  assert.ok(!casaNomeLista('Creme de leite', ['Leite Meio Gordo']));
  assert.ok(!casaNomeLista('Pimentão', ['Pimentão Doce']));
  assert.deepEqual(skusDoNome('Carne moída', [{ id: 1, nome_canonico: 'Carne Picada Bovina', grupo: 'carne' }, { id: 2, nome_canonico: 'Tomilho Picado', grupo: 'mercearia' }]).map((s) => s.id), [1]);
  for (const [n, g] of [['Xampu', 'higiene'], ['Aspargos', 'frutas'], ['Amaciante de roupa', 'higiene'], ['Creme de leite', 'lacticinios']]) assert.equal(grupoDeNome(n), g);
});
test('autocomplete: o começo da palavra em PT-BR', () => {
  assert.ok(comecoNoTalao('abobri').includes('curgete'));
  assert.ok(comecoNoTalao('creme de l').includes('natas'));
  assert.deepEqual(comecoNoTalao('ab'), []);
});
