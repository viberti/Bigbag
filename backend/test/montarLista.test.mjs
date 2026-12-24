import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MAIS_COMPRADOS, gruposParaMontar } from '../../frontend/src/v2/montarLista.js';

const chave = (n) => n.toLowerCase();
const base = { sugestoes: [{ nome: 'Leite', quantidade: 6 }], habituais: [{ produto: 'Banana' }, { produto: 'leite' }, { produto: 'Café' }], chave };
const nomes = (g) => g.produtos.map((p) => p.nome);

test('uma coisa só, com a quantidade que se costuma levar', () => {
  const g = gruposParaMontar(base);
  assert.deepEqual(nomes(g), ['Fruta', 'Banana', 'Carne', 'Queijo', 'leite', 'Café']);
  assert.equal(g.produtos.find((p) => p.nome === 'leite').quantidade, 6);
});
test('a estrela é dos mais comprados; "Fruta" soma as suas frutas; sem contagem não há estrela', () => {
  const habituais = [...Array.from({ length: MAIS_COMPRADOS }, (_, i) => ({ produto: `Coisa ${i}`, vezes: 20 - i })), { produto: 'Maçã', vezes: 10 }, { produto: 'Uva', vezes: 9 }, { produto: 'Sal', vezes: 3 }];
  const g = gruposParaMontar({ chave, habituais }), com = g.produtos.filter((p) => p.estrela).map((p) => p.nome);
  assert.equal(com.length, MAIS_COMPRADOS);
  assert.ok(com.includes('Fruta') && !com.includes('Sal') && !com.includes('Carne') && !com.includes(`Coisa ${MAIS_COMPRADOS - 1}`));
  assert.ok(gruposParaMontar(base).produtos.every((p) => !p.estrela));
});
test('tocar não muda a ordem', () => {
  const itens = [{ id: 1, nome: 'Café', estado: 'ativo' }, { id: 2, nome: 'Vinagre', estado: 'ativo' }, { id: 3, nome: 'Banana', estado: 'carrinho' }, { id: 4, nome: 'Sal', estado: 'carrinho' }];
  const gs = gruposParaMontar({ ...base, itens });
  assert.deepEqual(nomes(gs), nomes(gruposParaMontar(base)));
  const [, banana, , , , cafe] = gs.produtos;
  assert.deepEqual([banana.noCarrinho, banana.ativos.length, cafe.noCarrinho, cafe.ativos.map((x) => x.id)], [true, 0, false, [1]]);
});
test('o que já estava na lista ao abrir não se repete em baixo; tirado da lista, volta ao seu lugar', () => {
  const itens = [{ id: 1, nome: 'Banana', estado: 'ativo' }, { id: 2, nome: 'Maçã', estado: 'carrinho' }], jaEstavam = new Set([1, 2]);
  const mais = (xs) => gruposParaMontar({ ...base, itens: xs, jaEstavam }).produtos.map((q) => q.nome);
  assert.deepEqual(mais(itens), ['Fruta', 'Carne', 'Queijo', 'leite', 'Café'], 'com a maçã no carrinho ainda se pode pedir fruta');
  assert.deepEqual(mais([]), ['Fruta', 'Banana', 'Carne', 'Queijo', 'leite', 'Café']);
  assert.deepEqual(mais([...itens, { id: 3, nome: 'Café', estado: 'ativo' }]), ['Fruta', 'Carne', 'Queijo', 'leite', 'Café'], 'tocado agora: o lugar fica');
});
test('os mais comprados por seção do mercado, o mais comprado à frente em cada uma', () => {
  const habituais = ['Café', 'Tomate', 'Parmesão', 'Arroz', 'Batata', 'Fio Dentário'].map((produto) => ({ produto }));
  const { secoes } = gruposParaMontar({ chave, habituais });
  assert.deepEqual(secoes.map((s) => [s.s, s.itens.map((q) => q.nome)]), [['Frutas e vegetais', ['Fruta', 'Tomate', 'Batata']], ['Açougue e frios', ['Carne']],
    ['Laticínios e ovos', ['Queijo', 'Parmesão']], ['Mercearia', ['Café', 'Arroz']], ['Higiene e limpeza', ['Fio Dentário']]]);
});
test('a seção não muda quando o servidor devolve o item noutro corredor', () => {
  const sec = (itens) => gruposParaMontar({ chave, habituais: [{ produto: 'Figo Seco' }], itens }).secoes.map((s) => s.s);
  assert.deepEqual(sec([{ id: 1, nome: 'Figo Seco', grupo: 'frutas', estado: 'ativo' }]), sec([]));
});
test('sem nada: nenhum quadro', () => assert.deepEqual(gruposParaMontar({ chave }).produtos, []));
