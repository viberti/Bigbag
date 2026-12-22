import test from 'node:test';
import assert from 'node:assert/strict';
import { fotoPelasCompras, fotoPeloNome, pequena } from '../src/normaliza/fotosLista.js';

const cat = new Map(Object.entries({ 1: [{ id: 1, nome: 'Leite UHT Meio Gordo' }], 2: [{ id: 2, nome: 'Leite com Chocolate' }], 3: [{ id: 3, nome: 'Banana Desidratada' }] }));
test('a foto é a do produto que a casa mais compra com esse nome', () => {
  assert.equal(fotoPelasCompras({ nome: 'Leite', grupo: 'laticinios' }, [{ ean: 2, n: 1, data: '2026-12-01' }, { ean: 1, n: 9, data: '2026-01-01' }, { ean: 9, n: 20, data: '2026-01-01' }], cat).id, 1);
});
test('código escolhido na lista vence; fruta fresca não leva a foto do derivado', () => {
  assert.equal(fotoPelasCompras({ nome: 'Leite', ean: '2' }, [{ ean: 1, n: 9, data: '2026-01-01' }], cat).id, 2);
  assert.equal(fotoPelasCompras({ nome: 'Banana', grupo: 'frutas' }, [{ ean: 3, n: 1, data: '2026-01-01' }], cat), null);
});
test('pelo nome: começa pelo que se escreveu, o mais simples, do mesmo corredor', () => {
  const l = [{ id: 1, nome: 'Banana Chips' }, { id: 2, nome: 'Banana Importada' }, { id: 3, nome: 'Iogurte Banana' }, { id: 4, nome: 'Bananada' }];
  assert.equal(fotoPeloNome({ nome: 'Banana', grupo: 'frutas' }, l).id, 2);
  assert.equal(fotoPeloNome({ nome: 'Abacaxi', grupo: 'frutas' }, l), null);
});
test('pede a foto pequena à loja', () => {
  assert.equal(pequena('https://x/a.jpg?sw=2000&sh=2000'), 'https://x/a.jpg?sw=280&sh=280');
  assert.equal(pequena('https://x/a.jpg?fit=crop&h=300'), 'https://x/a.jpg?fit=crop&h=300');
});
