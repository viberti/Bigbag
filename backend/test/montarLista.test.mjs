import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gruposParaMontar } from '../../frontend/src/v2/montarLista.js';

const chave = (n) => n.toLowerCase();
const base = { sugestoes: [{ nome: 'Leite', quantidade: 6 }], habituais: [{ produto: 'Banana' }, { produto: 'leite' }, { produto: 'Café' }], chave };
const nomes = (gs) => gs.map((g) => [g.id, g.produtos.map((p) => p.nome)]);

test('o que está acabando primeiro, e também na sua seção, com a mesma quantidade', () => {
  assert.deepEqual(nomes(gruposParaMontar(base)), [['acabando', ['Leite']], ['mais', ['Fruta', 'Banana', 'Carne', 'Queijo', 'leite', 'Café']]]);
  assert.equal(gruposParaMontar(base)[0].produtos[0].quantidade, 6);
  assert.equal(gruposParaMontar(base)[1].produtos.find((p) => p.nome.toLowerCase() === 'leite').quantidade, 6);
});
test('tocar não muda a ordem', () => {
  const itens = [{ id: 1, nome: 'Café', estado: 'ativo' }, { id: 2, nome: 'Vinagre', estado: 'ativo' }, { id: 3, nome: 'Banana', estado: 'carrinho' }, { id: 4, nome: 'Sal', estado: 'carrinho' }];
  const gs = gruposParaMontar({ ...base, itens });
  assert.deepEqual(nomes(gs), [['acabando', ['Leite']], ['mais', ['Fruta', 'Banana', 'Carne', 'Queijo', 'leite', 'Café']]]);
  const [, banana, , , , cafe] = gs[1].produtos;
  assert.deepEqual([banana.noCarrinho, banana.ativos.length, cafe.noCarrinho, cafe.ativos.map((x) => x.id)], [true, 0, false, [1]]);
});
test('o que já estava na lista ao abrir não se repete em baixo; tirado da lista, volta ao seu lugar', () => {
  const itens = [{ id: 1, nome: 'Banana', estado: 'ativo' }, { id: 2, nome: 'Maçã', estado: 'carrinho' }], jaEstavam = new Set([1, 2]);
  const mais = (xs) => gruposParaMontar({ ...base, itens: xs, jaEstavam }).find((g) => g.id === 'mais').produtos.map((q) => q.nome);
  assert.deepEqual(mais(itens), ['Fruta', 'Carne', 'Queijo', 'leite', 'Café'], 'com a maçã no carrinho ainda se pode pedir fruta');
  assert.deepEqual(mais([]), ['Fruta', 'Banana', 'Carne', 'Queijo', 'leite', 'Café']);
  assert.deepEqual(mais([...itens, { id: 3, nome: 'Café', estado: 'ativo' }]), ['Fruta', 'Carne', 'Queijo', 'leite', 'Café'], 'tocado agora: o lugar fica');
});
test('os mais comprados por seção do mercado, o mais comprado à frente em cada uma', () => {
  const habituais = ['Café', 'Tomate', 'Parmesão', 'Arroz', 'Batata', 'Fio Dentário'].map((produto) => ({ produto }));
  const [{ secoes }] = gruposParaMontar({ chave, habituais });
  assert.deepEqual(secoes.map((s) => [s.s, s.itens.map((q) => q.nome)]), [['Frutas e vegetais', ['Fruta', 'Tomate', 'Batata']], ['Açougue e frios', ['Carne']],
    ['Laticínios e ovos', ['Queijo', 'Parmesão']], ['Mercearia', ['Café', 'Arroz']], ['Higiene e limpeza', ['Fio Dentário']]]);
});
test('a seção não muda quando o servidor devolve o item noutro corredor', () => {
  const sec = (itens) => gruposParaMontar({ chave, habituais: [{ produto: 'Figo Seco' }], itens })[0].secoes.map((s) => s.s);
  assert.deepEqual(sec([{ id: 1, nome: 'Figo Seco', grupo: 'frutas', estado: 'ativo' }]), sec([]));
});
test('sem nada: nenhum grupo', () => assert.deepEqual(gruposParaMontar({ chave }), []));
