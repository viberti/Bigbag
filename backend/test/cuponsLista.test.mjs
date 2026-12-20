import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lerCupom, cupomServe, cuponsDoItem } from '../src/normaliza/cuponsLista.js';
import { grupoDeNome } from '../src/normaliza/categoria.js';
import { cupomTxt, cupomCurto } from '../../frontend/src/listaFormato.js';

const HOJE = '2026-12-20';
const C = (x) => ({ loja: 'Continente', cartao: 'Ana', desconto: 25, texto: 'EM CARNE FRESCA DE PERU (EXCETO PRÉ-PREPARADOS)', valido_de: '2026-12-20', valido_ate: '2026-12-26', por_ativar: 0, ...x });
const serve = (nome, texto, x = {}) => cupomServe({ nome, grupo: grupoDeNome(nome), ...x }, texto);
const YOKI = 'EM PRODUTOS DAS MARCAS YOKI, MORENINHA DO RIO, MAGUARY E BARÃO';

test('texto da loja → produto ou marcas', () => {
  assert.deepEqual(lerCupom('EM BACALHAU CONGELADO NA SECÇÃO DE PEIXARIA').produtos, ['bacalhau congelado']);
  assert.deepEqual(lerCupom('NUMA UNIDADE DE BITES DE QUEIJO CHEDDAR CONTINENTE 250G').produtos, ['bites de queijo cheddar']);
  assert.deepEqual(lerCupom(YOKI).marcas, ['yoki', 'moreninha do rio', 'maguary', 'barão']);
  assert.deepEqual(lerCupom('NUMA COMPRA DE REFEIÇÕES DO CATÁLOGO DE NATAL').produtos, []);
});
test('cupom serve para o produto da lista', () => {
  for (const [n, t] of [['Peito de peru', C().texto], ['Bife de peru', C().texto], ['Azeite', 'EM AZEITE'], ['Azeite virgem extra', 'EM AZEITE'],
    ['Uvas', 'Uva Branca sem Grainha Emb. 500g'], ['Farofa Yoki', YOKI]]) assert.ok(serve(n, t), `${n} ← ${t}`);
});
test('cupom de outro produto não avisa', () => {
  for (const [n, t] of [['Peito de frango', C().texto], ['Fiambre de peru', C().texto], ['Hambúrguer de peru', C().texto], ['Atum em azeite', 'EM AZEITE'],
    ['Chocolate 85% culinário', 'NUMA UNIDADE DE PEPITAS CHOCOLATE CULINÁRIA CONTINENTE 250G'], ['Queijo creme', 'NUMA UNIDADE DE BITES DE QUEIJO CHEDDAR CONTINENTE 250G'],
    ['Salmão', 'NUMA UNIDADE DE FOLHADO DE SALMÃO E ESPINAFRES CONTINENTE 2 UN'], ['Feijão', YOKI], ['Banana', 'NUMA COMPRA DE REFEIÇÕES DO CATÁLOGO DE NATAL'],
    ['Iogurte', 'Iogurte Grego Natural Light']]) assert.ok(!serve(n, t), `${n} ↛ ${t}`);
});
test('validade, mercado escolhido e os dois cartões', () => {
  const it = { nome: 'Peito de peru', grupo: grupoDeNome('Peito de peru') };
  assert.equal(cuponsDoItem(it, [C({ valido_ate: '2026-12-19' })], HOJE).length, 0);
  assert.equal(cuponsDoItem(it, [C({ valido_de: '2027-01-10', valido_ate: '2027-01-16' })], HOJE).length, 0);
  assert.equal(cuponsDoItem(it, [C()], HOJE, 'Lidl').length, 0);
  assert.deepEqual(cuponsDoItem(it, [C({ desconto: 10 }), C({ cartao: 'Rui' })], HOJE, 'Continente').map((c) => c.cartao), ['Rui', 'Ana']);
});
test('texto do aviso diz de quem é o cartão', () => {
  const [c] = cuponsDoItem({ nome: 'Peito de peru' }, [C()], HOJE);
  assert.equal(cupomCurto(c), 'Cupom de 25% no Continente · cartão de Ana');
  assert.equal(cupomTxt(c), 'Cupom de 25% no Continente · cartão de Ana · até 26/12');
  const [l] = cuponsDoItem({ nome: 'Uvas' }, [C({ loja: 'Lidl', cartao: '', texto: 'Uva Branca sem Grainha Emb. 500g', por_ativar: 1 })], HOJE);
  assert.equal(cupomTxt(l), 'Cupom de 25% no Lidl · até 26/12 · ative no app da loja');
});
