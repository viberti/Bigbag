import { nomeNaLista, nomeQuadro } from '../src/normaliza/nomeLista.js';
import { nomesDaLista } from '../../frontend/src/produtoDisplay.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { limparFormaGeral as f, frescoGeral, semDetalheNaLista } from '../src/nomeGeral.js';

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
  for (const [a, b] of [['Hambúrguer da Vazia', 'Hambúrguer'], ['Croissant de Manteiga', 'Croissant'], ['Croissant Brioche', 'Croissant'], ['Sobremesa Láctea Natural + Proteínas', 'Iogurte'], ['Mini Stick Dental', 'Biscoito de Cachorro'], ['Fio Dentário', 'Fio Dentário'], ['Croissant Folhado', 'Croissant'], ['Croissants', 'Croissant'], ['Leite Meio Gordo', 'Leite'], ['Leite UHT Magro', 'Leite'], ['Leite Desnatado', 'Leite'], ['Pão de Forma Integral', 'Pão de Forma'], ['Peito de Frango do Campo', 'Peito de Frango'], ['Carne Picada Bovina', 'Carne Picada Bovina'], ['Carne Picada de Porco', 'Carne Picada'],
    ['Azeite Virgem Extra', 'Azeite'], ['Mel de Rosmaninho', 'Mel'], ['Iogurte Grego Natural', 'Iogurte Grego'], ['Fiambre de Perna', 'Fiambre'], ['Tomate Chucha', 'Tomate'], ['Ovos Classe M', 'Ovos'], ['Detergente concentrado', 'Detergente'],
    ['Queijo Mozzarella de Búfala', 'Mozzarella de Búfala'], ['Queijo Mozzarella Fatiado', 'Mozzarella'], ['Iogurte Skyr de Morango', 'Skyr'], ['Sacos do Lixo 30 L', 'Sacos do Lixo'], ['Vinho Tinto Douro DOC', 'Vinho Tinto'], ['Lombos de Salmão sem Pele', 'Lombos de Salmão'], ['Papel Higiénico 3 Folhas', 'Papel Higiénico'], ['Massa Penne Rigati', 'Penne Rigati']])
    assert.equal(nomeLista(a), b);
  for (const n of ['Hambúrguer de Frango', 'Pão para Hambúrguer', 'Croissant com Chocolate', 'Mini Croissant de Manteiga', 'Manteiga sem Sal', 'Sal Grosso', 'Leite de Coco', 'Leite em Pó', 'Leite Magro sem Lactose', 'Leite Condensado Magro', 'Queijo de Cabra', 'Queijo Fresco', 'Massa de Alho', 'Farinha de Aveia', 'Água com Gás', 'Azeite Biológico',
    'Detergente para Roupa', 'Iogurte Grego', 'Arroz Integral', 'Peito de Peru', 'Mozzarella de búfala', 'Queijo para o café da manhã', 'Chocolate 85% culinário', 'Açúcar de Coco'])
    assert.equal(nomeLista(n), n);
});

test('nomeQuadro: no quadro do talão fica só o produto, sem perder o que ele é', () => {
  for (const [a, b] of [['Queijo Ralado para Pizza Light', 'Queijo'], ['Queijo Gouda Fatiado', 'Queijo'], ['Queijo Mozzarella Fatiado', 'Mozzarella'],  ['Pão com Nozes de Trigo Sarraceno', 'Pão com Nozes'], ['Miolo de Amêndoa Laminada', 'Amêndoa'],
    ['Sobremesa Láctea Natural + Proteínas', 'Iogurte'], ['Mini Stick Dental', 'Biscoito de Cachorro'], ['Fio Dentário', 'Fio Dentário'], ['Chocolate Culinário 70%', 'Chocolate Culinário'], ['Coxas de Frango do Campo', 'Coxas de Frango'], ['Skyr Natural', 'Skyr']]) assert.equal(nomeQuadro(a), b);
  for (const n of ['Leite', 'Peito Familiar', 'Carne Picada', 'Saco para Lixo', 'Lima para Unhas', 'Sabonete Líquido', 'Água com Gás', 'Manteiga sem Sal', 'Café em Cápsulas', 'Cebola em Pó', 'Bolacha Maria', 'Feijão Branco', 'Queijo sem Lactose'])
    assert.equal(nomeQuadro(n), n);
});

test('o pedido em uma ou duas palavras, na lista e no talão; o que muda a escolha fica', () => {
  for (const [a, b] of [['Alcatra de Bovino', 'Alcatra'], ['Bovino Fraldinha', 'Fraldinha'], ['Queijo Parmigiano Reggiano', 'Parmesão'], ['Grana Padano', 'Parmesão'], ['Atum em Azeite', 'Atum'], ['Lombos de Salmão sem Pele', 'Salmão'],
    ['Tortilhas de Trigo', 'Tortilhas'], ['Noz em Pedaços', 'Noz'], ['Salada Gourmet', 'Salada'], ['Mini Croissant de Manteiga', 'Mini Croissant'], ['Croissant Folhado com Chocolate', 'Croissant de Chocolate'], ['Leite com Aroma a Chocolate', 'Achocolatado'],
    ['Bombons de Chocolate Amargo', 'Bombons'], ['Pão de Hambúrguer Brioche', 'Pão de Hambúrguer'], ['Leite Magro sem Lactose', 'Leite sem Lactose']])
    assert.deepEqual([nomeNaLista(a), nomeQuadro(a)], [b, b]);
  for (const [a, l, q] of [['Iogurte Grego Natural Ligeiro', 'Iogurte Grego Light', 'Iogurte Grego'], ['Ketchup Zero', 'Ketchup Zero', 'Ketchup']])
    assert.deepEqual([nomeNaLista(a), nomeQuadro(a)], [l, q]);
  for (const n of ['Peito de Frango', 'Bife de Frango', 'Bife de Alcatra', 'Mozzarella de Búfala', 'Salada de Frutas', 'Batata Doce', 'Feijão Branco', 'Cerveja sem Álcool', 'Gelado sem Lactose', 'Arroz Integral', 'Coco Ralado', 'Sabonete Líquido', 'Filme Plástico', 'Caderneta'])
    assert.equal(nomeNaLista(n), n);
});

test('"queijo" é o gouda no preço, e o talão risca-o', async () => {
  const { nomeLista, oQueProcura, pedeHabitual } = await import('../src/normaliza/nomeLista.js');
  const { skusDoNome } = await import('../src/routes/lista.js'); const { casaNomeLista } = await import('../src/ingest/reconciliarLista.js');
  for (const n of ['Queijo', 'Queijo Fresco', 'Queijo de Cabra', 'Queijo Minas']) assert.equal(nomeLista(n), n);
  const skus = ['Queijo Mozzarella de Búfala', 'Queijo Gouda Fatiado', 'Queijo Fresco'].map((nome_canonico, id) => ({ id, nome_canonico, nome_simplificado: null, grupo: 'lacticinios' }));
  assert.deepEqual(skusDoNome(oQueProcura('Queijo'), skus).map((s) => s.id), [1]);
  assert.ok(pedeHabitual('Queijo') && casaNomeLista('Queijo', ['Queijo Gouda Fatiado']) && oQueProcura('Queijo Fresco') === 'Queijo Fresco');
});

test('nomeNaLista: tira o enfeite, nunca o que é preciso saber para comprar nem o que se escreveu à mão', () => {
  for (const [a, b] of [['Natas para Culinária', 'Natas'], ['Palmito Natural Inteiro', 'Palmito'], ['Leite Magro com Proteínas', 'Leite com Proteínas'], ['Muesli de Fruta e Sementes', 'Muesli'],
    ['Leite UHT Meio Gordo', 'Leite'], ['Queijo Fresco para Barrar Light', 'Queijo Fresco']]) assert.equal(nomeNaLista(a), b);
  for (const n of ['Sabão para máquina de lavar louça', 'Sabão para máquina de lavar roupa', 'Papel para forno', 'Fermento para bolo', 'Pasta de dente para Gabriel', 'Arroz e feijão', 'Legumes congelados',
    'Queijo sem Lactose', 'Leite com proteína',  'Sabonete Líquido', 'Chocolate para Culinária', 'Pão de Queijo'])
    assert.equal(nomeNaLista(n), n);
});
test('presunto é o cozido, o serrano é o cru, carne moída é a de porco; a de boi não se mistura', async () => {
  const { nomeLista } = await import('../src/normaliza/nomeLista.js');
  const { chaveItemLista } = await import('../src/normaliza/categoria.js');
  const { grupoGeral } = await import('../src/normaliza/gruposLista.js');
  const { nomeCurto } = await import('../../frontend/src/produtoDisplay.js');
  const ver = (n) => [nomesDaLista([{ id: 1, nome: n }]).get(1), nomeCurto(n)];
  for (const [a, b] of [['Fiambre de Perna', 'Presunto'], ['Presunto Cozido', 'Presunto'], ['Presunto', 'Presunto'], ['Presunto Serrano Reserva Fatias', 'Presunto Cru'], ['Presunto Cru', 'Presunto Cru'], ['Carne Picada de Porco', 'Carne Moída'], ['Carne Moída', 'Carne Moída']])
    assert.deepEqual(ver(a), [b, b], a);
  const k = (n) => chaveItemLista(nomeLista(n));
  assert.equal(k('presunto'), k('Fiambre de Perna')); assert.equal(k('presunto cru'), k('Presunto Serrano')); assert.notEqual(k('presunto'), k('presunto cru'));
  assert.equal(k('carne moída'), k('Carne Picada de Porco')); assert.notEqual(k('carne moída'), k('Carne Picada Bovina'));
  assert.equal(grupoGeral(nomeLista('Carne Picada Bovina')), 'carne');
});
test('a napolitana de chocolate é o pain au chocolat, no nome, na busca e ao riscar', async () => {
  const { nomeLista } = await import('../src/normaliza/nomeLista.js');
  const { chaveItemLista } = await import('../src/normaliza/categoria.js');
  const { skusDoNome } = await import('../src/routes/lista.js');
  for (const n of ['Napolitana de Chocolate', 'Napolitanas de Chocolate', 'Napolitana de Chocolate 35%', 'Pain au Chocolat']) assert.equal(nomeLista(n), 'Pain au Chocolat');
  for (const n of ['Napolitana Mista', 'Pizza Napolitana', 'Croissant de Chocolate']) assert.equal(nomeLista(n), n);
  assert.equal(chaveItemLista('Napolitana de Chocolate'), chaveItemLista('Pain au Chocolat'));
  const skus = [{ id: 1, nome_canonico: 'Napolitanas de Chocolate', grupo: 'padaria' }, { id: 2, nome_canonico: 'Pain au Chocolat', grupo: 'padaria' }, { id: 3, nome_canonico: 'Chocolate Preto', grupo: 'doces' }];
  assert.deepEqual(skusDoNome('Pain au Chocolat', skus).map((s) => s.id).sort(), [1, 2]);
});
test('skyr de qualquer sabor é skyr; o iogurte grego de sempre é o Oikos na lista, e grego no talão', async () => {
  const { nomeLista } = await import('../src/normaliza/nomeLista.js');
  const { chaveItemLista } = await import('../src/normaliza/categoria.js');
  for (const n of ['Skyr Natural', 'Iogurte Skyr', 'Iogurte Skyr de Mirtilo', 'Iogurte Skyr Coco', 'Iogurte Skyr Ananás e Coco', 'Iogurte Skyr Pêssego-Maracuja', 'Skyr com Fruta']) assert.equal(nomeLista(n), 'Skyr', n);
  for (const n of ['Skyr sem Lactose', 'Iogurte com Coco', 'Iogurte Líquido de Morango']) assert.notEqual(nomeLista(n), 'Skyr');
  assert.deepEqual(['Iogurte Grego Natural', 'Iogurte Oikos', 'Iogurte Grego Natural Ligeiro', 'Iogurte Grego de Coco'].map(nomeNaLista), ['Iogurte Oikos', 'Iogurte Oikos', 'Iogurte Grego Light', 'Iogurte Grego de Coco']);
  assert.equal(nomeQuadro('Iogurte Grego Natural'), 'Iogurte Grego');
  assert.equal(chaveItemLista(nomeLista('iogurte oikos')), chaveItemLista(nomeLista('Iogurte Grego Natural')));
});
test('muçarela fatiada, light ou magra é a muçarela; de búfala, ralada, mini e para pizza ficam', async () => {
  const { nomeLista } = await import('../src/normaliza/nomeLista.js');
  for (const n of ['Queijo Mozzarella', 'Queijo Mozzarella Fatiado', 'Queijo Mozzarella Light', 'Queijo Mozzarella Magro', 'Mussarela', 'Muçarela light', 'Mozzarella fatiada']) assert.equal(nomeLista(n), 'Mozzarella', n);
  for (const n of ['Queijo Mozzarella de Búfala', 'Queijo Mozzarella Ralado', 'Mini Mozzarella', 'Mozzarella para Pizza', 'Mozzarella sem Lactose']) assert.notEqual(nomeLista(n), 'Mozzarella', n);
  assert.equal(nomesDaLista([{ id: 1, nome: 'Queijo Mozzarella Light' }]).get(1), 'Mussarela');
  assert.equal(nomesDaLista([{ id: 1, nome: 'Muçarela de Búfala' }]).get(1), 'Mussarela de Búfala');
  const { chaveItemLista } = await import('../src/normaliza/categoria.js');
  assert.equal(chaveItemLista('muçarela'), chaveItemLista('mussarela')); assert.equal(chaveItemLista('mussarela'), chaveItemLista('Mozzarella'));
});
test('arroz basmati é arroz; thai, integral e de sushi ficam', async () => {
  const { nomeLista, pedeHabitual } = await import('../src/normaliza/nomeLista.js');
  for (const n of ['Arroz Basmati', 'Arroz Agulha', 'Arroz Longo Comum', 'arroz']) assert.equal(nomeLista(n), 'Arroz');
  for (const n of ['Arroz Thai Jasmin', 'Arroz para Sushi', 'Arroz Integral', 'Arroz Basmati Integral', 'Arroz e feijão', 'Arroz de Pato']) assert.equal(nomeLista(n), n);
  assert.ok(pedeHabitual('Arroz'));
});
test('feijão é o preto cru; o cozido é feijão em lata; nas outras cores a cor fica (dono, 2027-01-02)', async () => {
  const { nomeLista, nomeNaLista, nomeQuadro } = await import('../src/normaliza/nomeLista.js');
  const { skusDoNome, sempreEmbalado } = await import('../src/routes/lista.js'); const { casaNomeLista } = await import('../src/ingest/reconciliarLista.js');
  assert.deepEqual(['Feijão', 'Feijão em Lata', 'Vagem', 'Banana'].map(sempreEmbalado), [true, true, false, false]); // por pacote, não por kg
  const skus = ['Feijão Preto', 'Feijão Preto Cozido', 'Feijão Branco', 'Feijão Frade'].map((nome_canonico, id) => ({ id, nome_canonico, grupo: 'mercearia' }));
  for (const [nomes, mostra, id, outro] of [[['Feijão', 'feijão', 'Feijão Preto'], 'Feijão', 0, 'Feijão Preto Cozido'], [['Feijão em Lata', 'feijão em lata', 'Feijão Cozido', 'Feijão Preto Cozido', 'Feijão Preto em Lata'], 'Feijão em Lata', 1, 'Feijão Preto']]) for (const n of nomes) {
    assert.deepEqual([nomeLista(n), nomeNaLista(n), nomeQuadro(n)], [mostra, mostra, mostra], n);
    assert.deepEqual(skusDoNome(n, skus).map((s) => s.id), [id], n);
    assert.deepEqual([casaNomeLista(n, [skus[id].nome_canonico]), casaNomeLista(n, [outro])], [true, false], n);
  }
  for (const [a, b] of [['Feijão Branco cozido em frasco', 'Feijão Branco'], ['Feijão Manteiga', 'Feijão Manteiga'], ['Feijão Preto com Arroz', 'Feijão Preto com Arroz']]) assert.equal(nomeLista(a), b);
});
test('água das Pedras: o nome da casa, achada nos talões como água com gás Pedras', async () => {
  const { skusDoNome } = await import('../src/routes/lista.js');
  const { casaNomeLista } = await import('../src/ingest/reconciliarLista.js');
  assert.deepEqual(['Água com Gás Pedras Limão', 'Água das Pedras', 'Água com Gás'].map(nomeNaLista), ['Água das Pedras', 'Água das Pedras', 'Água com Gás']);
  const skus = ['Água com Gás Pedras Limão', 'Água', 'Água com Gás'].map((n) => ({ id: n, nome_canonico: n, grupo: 'bebidas' }));
  assert.deepEqual(skusDoNome('Água das Pedras', skus).map((s) => s.id), ['Água com Gás Pedras Limão']);
  assert.ok(casaNomeLista('Água das Pedras', ['Água com Gás Pedras Limão']) && !casaNomeLista('Água das Pedras', ['Água']));
  assert.ok(casaNomeLista('Vinho', ['Vinho Tinto Alentejo']) && !casaNomeLista('Vinho', ['Vinagre de Vinho']));
});
test('doce de fruta é geleia; doce de leite e marmelada ficam', async () => {
  const { nomeLista } = await import('../src/normaliza/nomeLista.js');
  const { skusDoNome } = await import('../src/routes/lista.js');
  const { casaNomeLista } = await import('../src/ingest/reconciliarLista.js');
  for (const n of ['Doce de Figo', 'Doce de Alperce', 'Doce Extra de Morango', 'Doce de 4 Frutos', 'Doce de Frutos Vermelhos com 30% menos Açúcar', 'Geleia']) assert.equal(nomeLista(n), 'Geleia', n);
  for (const n of ['Doce de Leite', 'Marmelada', 'Alfajor de Doce de Leite']) assert.equal(nomeLista(n), n);
  const skus = ['Doce de Figo', 'Doce de Leite', 'Doce de Pêssego', 'Marmelada'].map((n) => ({ id: n, nome_canonico: n, grupo: 'doces' }));
  assert.deepEqual(skusDoNome('Geleia', skus).map((s) => s.id).sort(), ['Doce de Figo', 'Doce de Pêssego']);
  assert.ok(casaNomeLista('Geleia', ['Doce de Figo']) && !casaNomeLista('Geleia', ['Doce de Leite']));
});
test('tomate cherry é tomate; pelado e para pizza não', () => {
  assert.deepEqual(['Tomate Cherry', 'Tomate Cherry Pera', 'Tomate Mini Alongado', 'Tomate Cacho Cocktail', 'Tomate Pelado', 'Tomate para Pizza', 'Tomate Seco'].map(semDetalheNaLista),
    ['Tomate', 'Tomate', 'Tomate', 'Tomate', 'Tomate Pelado', 'Tomate para Pizza', 'Tomate Seco']);
});
test('papel vegetal é o papel para assar', () => {
  assert.deepEqual(['Papel Vegetal', 'Papel para Assar', 'Papel para forno'].map(nomeNaLista), ['Papel para Assar', 'Papel para Assar', 'Papel para forno']);
});
test('as saladas de folhas são um pedido só; de frutas, russa e de rebentos ficam', async () => {
  const { nomeLista } = await import('../src/normaliza/nomeLista.js');
  for (const n of ['Salada Aromática', 'Saladas Aromáticas', 'SALADA GOURMET 200g', 'Salada Ibérica', 'Salada Lolo e Tango', 'Salada 4 Estações', 'Salada Premium']) assert.equal(nomeLista(n), 'Salada');
  for (const n of ['Salada de Frutas', 'Salada Russa', 'Salada de Rebentos', 'Salada de Atum', 'Queijo para Saladas']) assert.equal(nomeLista(n), n);
  assert.deepEqual([...nomesDaLista([{ id: 1, nome: 'Salada Aromática' }, { id: 2, nome: 'Salada Gourmet' }]).values()], ['Salada', 'Salada']);
});
test('nomesDaLista: sem a marca; dois itens que ficariam iguais mostram o nome maior', () => {
  const m = nomesDaLista([{ id: 1, nome: 'Massa Penne Rigate Barilla', marca: 'Barilla' }, { id: 2, nome: 'Queijo Fresco' }, { id: 3, nome: 'Queijo Fresco para Saladas com Ervas' }, { id: 4, nome: 'Leite Magro' }, { id: 5, nome: 'Leite Magro com Proteínas' }]);
  assert.equal(m.get(1), 'Penne');
  assert.equal(m.get(4), 'Leite'); assert.equal(m.get(5), 'Leite com Proteínas');
  assert.notEqual(m.get(2), m.get(3));
});
