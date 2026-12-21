import { test } from 'node:test';
import assert from 'node:assert/strict';
import { promoServe, melhorPromo, promocoesDaCasa, marcaNoInicio, lojasParadas } from '../src/normaliza/promocoesLista.js';
import { promoTxt } from '../../frontend/src/listaFormato.js';

const HOJE = '2026-12-16';
const P = (x) => ({ fonte: 'lidl', nome: 'Batata Branca', marca: null, formato: '3kg', unidade_base: 'kg', preco: 2.69, preco_normal: 3.75, preco_por_base: 0.8967, condicao: 'Lidl Plus', valido_de: '2026-12-14', valido_ate: '2026-12-20', ...x });
const item = (nome, x = {}) => ({ nome, marca: null, grupo: null, ...x });

test('liga o nome geral ao produto do mesmo tipo', () => {
  for (const [n, p] of [['batata', 'Batata Branca'], ['bananas', 'Banana Rainforest Alliance'], ['leite', 'Leite Meio Gordo'], ['bacalhau', 'Bacalhau Posta Média'], ['uvas', 'Uva Branca sem Grainha'], ['pão de forma', 'Pão de Forma'], ['queijo ralado', 'Queijo Mozzarella Ralado'], ['tablete de chocolate', 'Tablete de Chocolate de Leite'], ['manteiga de amendoim', 'Manteiga de Amendoim Cremosa'], ['detergente WC', 'Detergente WC Gel']]) assert.ok(promoServe(item(n), { nome: p }), `${n} → ${p}`);
});
test('não liga a outro produto com a mesma palavra', () => {
  for (const [n, p] of [['leite', 'Leite Condensado Cozido'], ['batata', 'Batatas Fritas Lisas com Sal'], ['pão', 'Pão de Forma'], ['pão', 'Pão com Chouriço'], ['pão', 'Pão de Queijo'], ['lixívia', 'Lixivia com Detergente Perfumada'], ['cerveja', 'Cerveja Preta'], ['queijo', 'Queijo Flamengo Fatiado sem Lactose'], ['chocolate', 'Tablete de Chocolate de Leite'], ['tomate cherry', 'Tomate Chucha'], ['leite', 'Leite Creme'], ['manteiga', 'Manteiga de Amendoim Cremosa'], ['papel higiénico', 'Papel Higiénico Húmido Fresh'], ['banana', 'Banana Chips'], ['pão', 'Pão de Leite'], ['pão', 'Pão de Hambúrguer Maxi'], ['batata', 'Batata Original Crinckle'], ['tomate', 'Tomate em Pedaços'], ['detergente WC', 'Detergente Loiça Manual Limão'], ['farinha T65', 'Farinha Fuba de Milho'], ['peito de frango', 'Peito de Frango Forno de Lenha (fatiado ao Balcão)'], ['uva', 'Uva Passa']]) assert.ok(!promoServe(item(n), { nome: p }), `${n} ↛ ${p}`);
});
test('marca pedida tem de ser a da promoção', () => {
  const it = item('Leite Mimosa', { marca: 'Mimosa' });
  assert.ok(!promoServe(it, { nome: 'Leite Meio Gordo', marca: 'Nova Açores' }));
});
test('só descontos verdadeiros, atuais ou da próxima semana, e curtos', () => {
  const b = item('Batata');
  assert.ok(melhorPromo(b, [P()], HOJE));
  assert.equal(melhorPromo(b, [P({ preco_normal: null })], HOJE), null);
  assert.equal(melhorPromo(b, [P({ valido_ate: '2026-12-15' })], HOJE), null);
  assert.equal(melhorPromo(b, [P({ valido_de: '2026-12-26', valido_ate: '2027-01-03' })], HOJE), null);
  assert.equal(melhorPromo(b, [P({ valido_de: '2026-06-01', valido_ate: '2026-12-31' })], HOJE), null);
  assert.equal(melhorPromo(b, [P({ valido_de: '2026-12-21', valido_ate: '2026-12-27' })], HOJE).comeca_depois, true);
});
test('se a casa já paga menos por quilo não há aviso', () => {
  assert.equal(melhorPromo(item('Batata', { melhor_preco: 0.8, unidade_base: 'kg' }), [P()], HOJE), null);
  assert.ok(melhorPromo(item('Batata', { melhor_preco: 1.35, unidade_base: 'kg' }), [P()], HOJE));
});
test('texto do aviso: loja, preço, condição e datas', () => {
  const it = { promo: melhorPromo(item('Batata'), [P()], HOJE) };
  assert.equal(promoTxt(it), 'Lidl Plus: 2,69 € até 20/12 · Batata Branca 3 kg');
  const kg = { promo: melhorPromo(item('Banana'), [P({ nome: 'Banana', formato: null, preco: 0.99, preco_normal: 1.11, preco_por_base: 0.99, condicao: null, valido_de: '2026-12-18' })], HOJE) };
  assert.equal(promoTxt(kg), 'Lidl: 0,99 €/kg de 18/12 a 20/12 · Banana');
  const balanca = { promo: melhorPromo(item('Maçã'), [P({ fonte: 'pingodoce', nome: 'Maçã Reineta', formato: '0.18kg', preco: 1.99, preco_normal: 2.39, preco_por_base: 1.99, condicao: null })], HOJE) };
  assert.equal(promoTxt(balanca), 'Pingo Doce: 1,99 €/kg até 20/12 · Maçã Reineta');
  assert.equal(promoTxt({}), null);
});
test('página inicial: promoção de algo já comprado, de qualquer marca, com o que a casa paga', () => {
  const comprados = [{ nome: 'Batata', grupo: 'frutas', idas: 5, ppb: 1.2, unidade_base: 'kg' }, { nome: 'Batata Doce', grupo: 'frutas', idas: 2, ppb: 2, unidade_base: 'kg' }];
  const r = promocoesDaCasa(comprados, [P({ sku_fonte: '1', marca: 'Outra' }), P({ sku_fonte: '1', valido_de: '2026-12-21', valido_ate: '2026-12-27' }), P({ sku_fonte: '2', nome: 'Champô', formato: '0.5L' })], HOJE);
  assert.equal(r.length, 1);
  assert.equal(r[0].compramos, 'Batata'); assert.equal(r[0].pagamos, 1.2); assert.equal(r[0].de, '2026-12-14');
});
test('página inicial: só é promoção se sair mais barato do que a casa paga', () => {
  const casa = [{ nome: 'Banana', grupo: 'frutas', idas: 20, ppb: 1.11, unidade_base: 'kg' }];
  const rosa = P({ sku_fonte: 'r', fonte: 'continente', nome: 'Banana Rosa Continente', formato: '1kg', preco: 5.94, preco_normal: 6.99, preco_por_base: 5.94 });
  const normal = P({ sku_fonte: 'n', nome: 'Banana', formato: null, preco: 0.99, preco_normal: 1.11, preco_por_base: 0.99 });
  assert.deepEqual(promocoesDaCasa(casa, [rosa, normal], HOJE).map((x) => x.nome), ['Banana']);
  assert.equal(promocoesDaCasa(casa, [P({ ...normal, preco_por_base: 1.11 })], HOJE).length, 0); // igual não é mais barato
  assert.equal(promocoesDaCasa(casa, [P({ ...normal, preco_por_base: null })], HOJE).length, 0); // sem comparação não se sabe
});
test('página inicial: uma linha por tipo de produto e loja, a mais barata por litro, com quantas mais há', () => {
  const vinho = (sku, ppb, x = {}) => P({ fonte: 'pingodoce', sku_fonte: sku, nome: `Vinho Tinto Quinta ${sku}`, formato: '0.75L', unidade_base: 'L', preco: ppb * 0.75, preco_normal: ppb, preco_por_base: ppb, condicao: null, ...x });
  const r = promocoesDaCasa([{ nome: 'Vinho Tinto', grupo: 'bebidas', idas: 1, ppb: 8, unidade_base: 'L' }], [vinho('a', 6), vinho('b', 4), vinho('c', 5), vinho('d', 3, { fonte: 'aldi' })], HOJE);
  assert.deepEqual(r.map((x) => [x.loja, x.por_base, x.mais]).sort(), [['Aldi', 3, 0], ['Pingo Doce', 4, 2]]);
});

test('a palavra do produto não é marca: "Laranja Nacional" continua laranja', () => {
  assert.equal(marcaNoInicio('Laranja Nacional', 'Laranja'), false);
  assert.equal(marcaNoInicio('Nova Açores Leite Meio Gordo', 'Nova Açores'), true);
  assert.equal(marcaNoInicio('Maçã Fuji Nacional', 'Fuji'), false);
});

test('avisa quando a leitura de uma loja parou, no ritmo de cada uma', () => {
  const L = (fonte, dia, n) => ({ fonte, dia, n });
  const todas = [L('lidl', '2026-12-16', 237), L('aldi', '2026-12-14', 157), L('pingodoce', '2026-12-16', 4682), L('continente', '2026-12-19', 60)];
  assert.deepEqual(lojasParadas(todas, '2026-12-18'), []); // 2 dias de Lidl: ainda não
  assert.deepEqual(lojasParadas(todas, '2026-12-19'), [{ loja: 'Lidl', desde: '2026-12-16' }]);
  // meia dúzia de linhas não é uma leitura completa
  assert.deepEqual(lojasParadas([...todas, L('lidl', '2026-12-19', 6)], '2026-12-19'), [{ loja: 'Lidl', desde: '2026-12-16' }]);
  assert.deepEqual(lojasParadas(todas, '2026-12-25').map((x) => x.loja), ['Lidl', 'Aldi', 'Pingo Doce', 'Continente']);
  assert.deepEqual(lojasParadas([L('lidl', '2026-12-10', 5)], '2026-12-19'), [{ loja: 'Lidl', desde: '2026-12-10' }]);
});
