import { nomeNaLista, nomeQuadro } from '../src/normaliza/nomeLista.js';
import { nomesDaLista } from '../../frontend/src/produtoDisplay.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { limparFormaGeral as f, frescoGeral } from '../src/nomeGeral.js';

test('tira contagens e tamanhos', () => {
  assert.equal(f('24 OVOS Frescos'), 'Ovos Frescos');
  assert.equal(f('Leite UHT Meio Gordo 1L'), 'Leite UHT Meio Gordo');
  assert.equal(f('Iogurte Grego 4x125g'), 'Iogurte Grego');
  assert.equal(f('Café Moído 250 g'), 'Café Moído');
  assert.equal(f('Chá Verde 20 saquetas'), 'Chá Verde');
});
test('maiúsculas de talão viram normais; siglas curtas ficam', () => {
  assert.equal(f('LEITE UHT MEIO GORDO'), 'Leite UHT Meio Gordo');
  assert.equal(f('Laranja Citrinos IGP'), 'Laranja Citrinos IGP');
});
test('nomes já gerais não mudam', () => {
  for (const n of ['Ovos', 'Pão de forma', 'Carne picada bovina', 'Pao shape', 'Leite Meio Gordo']) assert.equal(f(n), n);
});
test('números que fazem parte do nome sem unidade ficam (ex.: 7up, 100% sumo)', () => {
  assert.equal(f('Sumo 100% Laranja'), 'Sumo 100% Laranja');
});
test('fruta e legumes: a variedade sai, outro produto fica', () => {
  for (const [a, b] of [['Ameixa Roxa', 'Ameixa'], ['Tomate Cacho', 'Tomate'], ['Tomate com Rama', 'Tomate'], ['Batata Vermelha', 'Batata'],
    ['Curgete Verde', 'Curgete'], ['Pera Conference', 'Pera'], ['Uva Branca Sem Grainha', 'Uva'], ['Melão Extra Doce', 'Melão'], ['Laranja de Mesa', 'Laranja'], ['Abóbora Manteiga (Butternut)', 'Abóbora']])
    assert.equal(frescoGeral(a), b);
  for (const n of ['Batata Doce', 'Batata Doce Roxa', 'Tomate Cherry', 'Tomate Pelado', 'Cenoura Ralada', 'Couve Roxa', 'Cebola Roxa', 'Pimento Vermelho',
    'Ameixa Desidratada sem Caroço', 'Batata Palitos Finos', 'Feijão Verde', 'Laranja', 'Chá Verde', 'Doce de Morango', 'Banana Chips'])
    assert.equal(frescoGeral(n), n);
});
test('nome curto na lista: sai o detalhe, fica o que é outro produto', async () => {
  const { nomeLista } = await import('../src/normaliza/nomeLista.js');
  for (const [a, b] of [['Hambúrguer da Vazia', 'Hambúrguer'], ['Pão de Forma Integral', 'Pão de Forma'], ['Peito de Frango do Campo', 'Peito de Frango'], ['Carne Picada Bovina', 'Carne Picada'],
    ['Azeite Virgem Extra', 'Azeite'], ['Mel de Rosmaninho', 'Mel'], ['Iogurte Grego Natural', 'Iogurte Grego'], ['Fiambre de Perna', 'Fiambre'], ['Tomate Chucha', 'Tomate'], ['Ovos Classe M', 'Ovos'], ['Detergente concentrado', 'Detergente'],
    ['Queijo Mozzarella de Búfala', 'Mozzarella de Búfala'], ['Queijo Mozzarella Fatiado', 'Mozzarella Fatiada'], ['Iogurte Skyr de Morango', 'Skyr de Morango'], ['Sacos do Lixo 30 L', 'Sacos do Lixo'], ['Vinho Tinto Douro DOC', 'Vinho Tinto'], ['Lombos de Salmão sem Pele', 'Lombos de Salmão'], ['Papel Higiénico 3 Folhas', 'Papel Higiénico'], ['Massa Penne Rigati', 'Penne Rigati']])
    assert.equal(nomeLista(a), b);
  for (const n of ['Hambúrguer de Frango', 'Pão para Hambúrguer', 'Manteiga sem Sal', 'Carne moída de porco', 'Sal Grosso', 'Leite Meio Gordo', 'Leite Magro', 'Queijo de Cabra', 'Queijo Fresco', 'Massa de Alho', 'Farinha de Aveia', 'Água com Gás', 'Azeite Biológico',
    'Detergente para Roupa', 'Iogurte Grego', 'Arroz Basmati', 'Peito de Peru', 'Mozzarella de búfala', 'Queijo para o café da manhã', 'Chocolate 85% culinário', 'Açúcar de Coco'])
    assert.equal(nomeLista(n), n);
});

test('nomeQuadro: no quadro do talão fica só o produto, sem perder o que ele é', () => {
  for (const [a, b] of [['Queijo Ralado para Pizza Light', 'Queijo Ralado'], ['Pão com Nozes de Trigo Sarraceno', 'Pão com Nozes'], ['Miolo de Amêndoa Laminada', 'Amêndoa'],
    ['Sobremesa Láctea Natural + Proteínas', 'Sobremesa Láctea'], ['Chocolate Culinário 70%', 'Chocolate Culinário'], ['Coxas de Frango do Campo', 'Coxas de Frango'], ['Skyr Natural', 'Skyr']]) assert.equal(nomeQuadro(a), b);
  for (const n of ['Leite Magro', 'Peito Familiar', 'Leite Meio Gordo', 'Carne Picada', 'Saco para Lixo', 'Lima para Unhas', 'Sabonete Líquido', 'Água com Gás', 'Manteiga sem Sal', 'Café em Cápsulas', 'Cebola em Pó', 'Bolacha Maria', 'Feijão Preto', 'Queijo de Cabra'])
    assert.equal(nomeQuadro(n), n);
});

test('nomeNaLista: tira o enfeite, nunca o que é preciso saber para comprar nem o que se escreveu à mão', () => {
  for (const [a, b] of [['Natas para Culinária', 'Natas'], ['Palmito Natural Inteiro', 'Palmito'], ['Leite Magro com Proteínas', 'Leite Magro'], ['Muesli de Fruta e Sementes', 'Muesli de Fruta'],
    ['Leite UHT Meio Gordo', 'Leite Meio Gordo'], ['Queijo Fresco para Barrar Light', 'Queijo Fresco']]) assert.equal(nomeNaLista(a), b);
  for (const n of ['Sabão para máquina de lavar louça', 'Sabão para máquina de lavar roupa', 'Papel para forno', 'Fermento para bolo', 'Pasta de dente para Gabriel', 'Arroz e feijão', 'Mozzarella Light', 'Legumes congelados',
    'Queijo sem Lactose', 'Leite Magro com Proteína sem Lactose', 'Leite com proteína', 'Atum em Azeite', 'Atum ao Natural', 'Leite Inteiro', 'Sabonete Líquido', 'Chocolate para Culinária', 'Pão de Queijo'])
    assert.equal(nomeNaLista(n), n);
});
test('nomesDaLista: sem a marca; dois itens que ficariam iguais mostram o nome maior', () => {
  const m = nomesDaLista([{ id: 1, nome: 'Massa Penne Rigate Barilla', marca: 'Barilla' }, { id: 2, nome: 'Queijo Fresco' }, { id: 3, nome: 'Queijo Fresco para Saladas com Ervas' }, { id: 4, nome: 'Leite Magro' }, { id: 5, nome: 'Leite Magro com Proteínas' }]);
  assert.equal(m.get(1), 'Penne Rigate');
  assert.equal(m.get(4), 'Leite Desnatado'); assert.equal(m.get(5), 'Leite Desnatado com Proteínas');
  assert.notEqual(m.get(2), m.get(3));
});
