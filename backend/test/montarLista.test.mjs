import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gruposParaMontar, MAX_HABITUAIS } from '../../frontend/src/v2/montarLista.js';

const chave = (n) => n.toLowerCase();
const base = { sugestoes: [{ nome: 'Leite', quantidade: 6 }], habituais: [{ produto: 'Banana' }, { produto: 'leite' }, { produto: 'Café' }], chave };
const nomes = (gs) => gs.map((g) => [g.id, g.produtos.map((p) => p.nome)]);

test('o que está acabando primeiro, sem repetir nos mais comprados', () => {
  assert.deepEqual(nomes(gruposParaMontar(base)), [['acabando', ['Leite']], ['mais', ['Fruta', 'Banana', 'Carne', 'Queijo', 'Café']]]);
  assert.equal(gruposParaMontar(base)[0].produtos[0].quantidade, 6);
});
test('marcar não muda a ordem; o que não é habitual vai para o fim', () => {
  const itens = [{ id: 1, nome: 'Café', estado: 'ativo' }, { id: 2, nome: 'Vinagre', estado: 'ativo' }, { id: 3, nome: 'Banana', estado: 'carrinho' }, { id: 4, nome: 'Sal', estado: 'carrinho' }];
  const gs = gruposParaMontar({ ...base, itens });
  assert.deepEqual(nomes(gs), [['acabando', ['Leite']], ['mais', ['Fruta', 'Banana', 'Carne', 'Queijo', 'Café']], ['outros', ['Vinagre']]]);
  const [, banana, , , cafe] = gs[1].produtos;
  assert.deepEqual([banana.noCarrinho, banana.ativos.length, cafe.noCarrinho, cafe.ativos.map((x) => x.id)], [true, 0, false, [1]]);
});
test('habitual para lá do limite que está na lista não desaparece', () => {
  const habituais = Array.from({ length: MAX_HABITUAIS + 5 }, (_, i) => ({ produto: `P${i}` }));
  const gs = gruposParaMontar({ chave, habituais, itens: [{ id: 1, nome: `P${MAX_HABITUAIS + 2}`, estado: 'ativo' }] });
  assert.equal(gs[0].produtos.length, MAX_HABITUAIS);
  assert.deepEqual(gs[1].produtos.map((p) => p.nome), [`P${MAX_HABITUAIS + 2}`]);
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
