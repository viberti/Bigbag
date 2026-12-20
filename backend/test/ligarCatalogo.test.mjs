import test from 'node:test';
import assert from 'node:assert/strict';
import { cortarQuantidadeNome } from '../src/normaliza/categoria.js';
import { indiceDoCatalogo, candidatosDoCatalogo, decidir, precosDaLinha, precoCompativel } from '../src/normaliza/ligarCatalogo.js';

const p = (ean, nome, marca, preco, preco_por_base = null, unidade_base = null) => ({ ean, nome, marca, preco, preco_por_base, unidade_base });
const enchimento = Array.from({ length: 300 }, (_, i) => p(`9${String(i).padStart(12, '0')}`, `Artigo${i} Genérico${i}`, 'X', 1 + i / 100));
const ind = indiceDoCatalogo([
  ...enchimento,
  p('5601', 'Tablete de Chocolate Culinária 70% Continente', 'Continente', 2.99), p('3046', 'Tablete de Chocolate Culinária 70% Lindt', 'Lindt', 6.49),
  p('5610', 'Açúcar Branco Continente', 'Continente', 1.19), p('5611', 'Açúcar Branco Continente', 'Continente', 1.29),
  p('5620', 'Feijão Preto Continente', 'Continente', 1.59, 3.18, 'kg'), p('5621', 'Feijão Preto Cozido Continente', 'Continente', 0.79, 3.04, 'kg'),
  p('5630', 'Iogurte Grego Morango Continente', 'Continente', 1.99), p('2900', 'Queijo da Ilha Continente', 'Continente', 9.99),
], [{ ean: '5601', preco: 2.79 }]);
const ver = (desc, precos, nome) => decidir(desc, candidatosDoCatalogo(ind, { desc, nome, precos }));

test('nome e preço iguais → liga; a marca separa as duas tabletes', () => {
  const a = ver('CHOCOLATE CULINARIA 70% CNT', [2.79]);
  assert.deepEqual([a.segura, a.escolha.ean], [true, '5601']);
  assert.equal(ver('CHOCOLATE CULINARIO LINDT 70%', [6.49]).escolha.ean, '3046');
});
test('sem preço igual, com código gémeo ou com tamanho diferente → nunca é seguro', () => {
  assert.equal(ver('CHOCOLATE CULINARIA 70% CNT', [4.2]).segura, false);
  const ac = ver('ACUCAR BRANCO CONTINENTE 1KG', [1.19]);
  assert.deepEqual([ac.gemeo, ac.segura], [true, false]);
  assert.equal(ver('FEIJAO PRETO CONTINENTE 260G', [1.59]).segura, false);
  assert.equal(ver('FEIJAO PRETO CONTINENTE 500G', [1.59]).escolha.ean, '5620');
});
test('sabor contrário e código de balança não entram nos candidatos', () => {
  assert.equal(ver('IOGURTE GREGO BAUNILHA CNT', [1.99]).escolha, null);
  assert.equal(ver('QUEIJO ILHA CNT', [9.99]).escolha, null);
});
test('preço por embalagem: quantidade, desconto e packs; metade do preço pode ser outra embalagem', () => {
  const v = precosDaLinha({ desc: 'X', quantidade: 2, preco_liquido: 4, preco_unitario: 2.5, desconto_direto: -1 });
  assert.ok(v.includes(2) && v.includes(2.5));
  assert.ok(precosDaLinha({ desc: 'LEITE AGROS 6*1L', quantidade: 1, preco_liquido: 5.94 }).includes(0.99));
  assert.equal(precoCompativel([0.79], [0.99]), true);
  assert.equal(precoCompativel([0.5], [1.19]), false);
});
test('"em Folha" faz parte do nome; "2 Folhas" no fim é quantidade', () => {
  assert.equal(cortarQuantidadeNome('Espinafres em Folha'), 'Espinafres em Folha');
  assert.equal(cortarQuantidadeNome('Chá Verde Saquetas'), 'Chá Verde');
});
