import { test } from 'node:test';
import assert from 'node:assert/strict';
import { casaNomeLista } from '../src/ingest/reconciliarLista.js';

test('subset: "Leite" da lista casa com "Leite Meio Gordo" comprado', () => {
  assert.equal(casaNomeLista('Leite', ['Leite Meio Gordo']), true);
});

test('nome completo casa com canónico igual', () => {
  assert.equal(casaNomeLista('Leite Meio Gordo', ['Leite Meio Gordo']), true);
});

test('plural tolera: "Bananas" casa "Banana" (e vice-versa)', () => {
  assert.equal(casaNomeLista('Bananas', ['Banana']), true);
  assert.equal(casaNomeLista('Banana', ['Bananas']), true);
});

test('acentos PT-BR vs PT: "Papel higiênico" casa "Papel Higiénico 4 Folhas"', () => {
  assert.equal(casaNomeLista('Papel higiênico', ['Papel Higiénico 4 Folhas']), true);
});

test('conservador: token a mais na lista NÃO casa', () => {
  assert.equal(casaNomeLista('Queijo fresco', ['Queijo']), false);
  assert.equal(casaNomeLista('Detergente roupa', ['Detergente loiça máquina']), false);
});

test('casa pela descrição crua do talão quando não há canónico', () => {
  assert.equal(casaNomeLista('Ovos', [null, null, 'OVOS M CLASSE A 12UN']), true);
});

test('vazio/só stopwords não casa nada', () => {
  assert.equal(casaNomeLista('', ['Leite']), false);
  assert.equal(casaNomeLista('de e com', ['Leite']), false);
});

import { skusDoNome } from '../src/routes/lista.js';
test('o talão risca o que se comprou e nada parecido só no nome (2026-12-24)', () => {
  for (const [pedido, comprado] of [['Chocolate', 'Tablete de Chocolate de Leite'], ['Ovos', 'Ovo L'], ['Massa', 'Massa com Ovo'], ['Figo', 'Figos']]) {
    assert.equal(casaNomeLista(pedido, [comprado]), true, `${pedido} <- ${comprado}`);
  }
  for (const [pedido, comprado] of [['Figo', 'Figo Seco'], ['Leite', 'Leite Condensado Cozido'], ['Leite', 'Leite de Coco'], ['Água', 'Água Micelar'], ['Massa', 'Ovo L'], ['Pão', 'Saco de Pão Reutilizável']]) {
    assert.equal(casaNomeLista(pedido, [comprado]), false, `${pedido} <- ${comprado}`);
  }
});
test('preço da lista: acha o produto por qualquer das duas cabeças do nome e ignora "de"/"em"', () => {
  const s = (id, nome_canonico, grupo) => ({ id, nome_canonico, nome_simplificado: nome_canonico, grupo });
  const skus = [s(1, 'Queijo Provolone com Oregãos', 'laticinios'), s(2, 'Flocos de Aveia Finos', 'mercearia'), s(3, 'Queijo Mozzarella Ralado', 'laticinios'), s(4, 'Azeite Virgem Extra com Spray', 'mercearia')];
  const ids = (q) => skusDoNome(q, skus).map((x) => x.id);
  assert.deepEqual(ids('Orégano'), []);
  assert.deepEqual(ids('Aveia em Flocos'), [2]);
  assert.deepEqual(ids('Azeite em Spray'), [4]);
  assert.ok(ids('Queijo').includes(3)); assert.deepEqual(ids('Mussarela'), [3]);
});
