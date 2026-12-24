import { test } from 'node:test';
import assert from 'node:assert/strict';
import { geralSemPreco, grupoGeral, juntarGerais, pedidoGeral } from '../src/normaliza/gruposLista.js';
import { casaNomeLista } from '../src/ingest/reconciliarLista.js';
import { nomeLista } from '../src/normaliza/nomeLista.js';
import { SEMPRE, gruposParaMontar } from '../../frontend/src/v2/montarLista.js';
import { deveEstarAcabando, ehHabitual } from '../src/normaliza/ritmoCompra.js';

test('carne = bovina, de qualquer corte', () => {
  for (const n of ['Carne', 'carnes', 'Carne bovina', 'Alcatra de Bovino', 'Bife Extra Tenro', 'Bife de Novilho', 'Maminha da América do Sul', 'Picanha', 'Fraldinha', 'Contrafilé', 'Filé mignon', 'Bife da Vazia',
    'Lombo de Novilho', 'Carne Picada Bovina', 'Carne para Estufar', 'Vitela Pá e Acém']) assert.equal(grupoGeral(n), 'carne', n);
  for (const n of ['Hambúrguer de Bovino', 'Bife de Frango', 'Bife de Peru', 'Carne de Porco', 'Carne Moída', 'Carne Picada de Porco', 'Lombo de Porco', 'Lombo', 'Preparado de Carne Mista', 'Leite de Vaca',
    'Bife de Atum', 'Bife de Soja', 'Almôndegas de Vaca', 'Caldo de Carne', 'Gran Tortello de Carne', 'Borrego', 'Molho de Carne']) assert.equal(grupoGeral(n), null, n);
});
test('fruta = todas menos a banana; seca, congelada, sumo e limpeza não', () => {
  for (const n of ['Fruta', 'frutas', 'Maçã Gala', 'Pêra', 'Uva Branca Sem Grainha', 'Limão', 'Abacate', 'Ananás', 'Abacaxi', 'Morangos', 'Dióspiro', 'Caqui', 'Melões']) assert.equal(grupoGeral(n), 'fruta', n);
  for (const n of ['Banana', 'Bananas da Madeira', 'Maçã Desidratada', 'Figo Seco', 'Uva Passa', 'Morangos Congelados', 'Sumo de Laranja', 'Doce de Figo', 'Tomate', 'Lima para Unhas', 'Lima Limão Lata', 'Iogurte de Morango', 'Frutos Secos', 'Marmelada'])
    assert.notEqual(grupoGeral(n), 'fruta', n);
});
test('queijo = todos menos muçarela e parmesão', () => {
  for (const n of ['Queijo', 'Queijo Gouda Fatiado', 'Gouda', 'Edam', 'Flamengo Light', 'Queijo de Cabra', 'Queijo Minas', 'Queijo Fresco', 'Brie', 'Queijo para Sandes']) assert.equal(grupoGeral(n), 'queijo', n);
  for (const n of ['Queijo Mozzarella', 'Muçarela Ralada', 'Mussarela', 'Parmesão', 'Queijo Parmesão Ralado', 'Queijo Parmigiano Reggiano', 'Queijo Grana Padano', 'Queijo Cottage', 'Requeijão', 'Queijo Branco', 'Pão de Queijo', 'Queijo sem Lactose']) assert.equal(grupoGeral(n), null, n);
  assert.deepEqual(juntarGerais([{ id: 1, nome: 'Gouda', estado: 'ativo' }, { id: 2, nome: 'Muçarela' }, { id: 3, nome: 'Queijo Minas', estado: 'ativo' }]).map((x) => x.nome), ['Queijo', 'Muçarela']);
  assert.ok(casaNomeLista('Queijo', ['Queijo Edam Fatiado']) && !casaNomeLista('Queijo', ['Queijo Mozzarella']));
  assert.deepEqual(['Queijo', 'Carne'].map(geralSemPreco), [null, 'carne']);
});
test('fruta seca = damasco, figo, ameixa, tâmara, passas; nozes não', () => {
  for (const n of ['Fruta Seca', 'Damasco Seco', 'Damascos Desidratados', 'Figo Seco', 'Figos Secos', 'Ameixa Desidratada', 'Ameixa Seca sem Caroço', 'Tâmara', 'Tâmaras Medjool', 'Uva Passa', 'Maçã Desidratada']) assert.equal(grupoGeral(n), 'seca', n);
  for (const n of ['Noz', 'Amêndoa', 'Castanha do Brasil', 'Frutos Secos', 'Tomate Seco', 'Alho Seco', 'Pão de Passas', 'Barra de Tâmara', 'Damasco com Cobertura de Chocolate']) assert.equal(grupoGeral(n), null, n);
  assert.deepEqual(['Figo', 'Ameixa', 'Damasco'].map(grupoGeral), ['fruta', 'fruta', 'fruta']);
  assert.ok(casaNomeLista('Fruta Seca', ['Figo Seco']) && !casaNomeLista('Fruta Seca', ['Figo']) && !casaNomeLista('Fruta', ['Figo Seco']));
  assert.deepEqual(['frutas secas', 'fruta'].map(nomeLista), ['Fruta Seca', 'Fruta']);
});
test('massa = espaguete, penne, ravióli…; a de alho, a folhada e a oriental não', () => {
  for (const n of ['Massa', 'Macarrão', 'Spaghetti Fresco', 'Esparguete com Ovo', 'Massa Fusilli', 'Massa Penne Rigati', 'Tagliatelle', 'Gnocchi de Batata', 'Raviolis Ricotta Espinafres', 'Tortelloni', 'Gran Tortello de Carne'.slice(5), 'Massa Recheada', 'Massa de Letras', 'Massa Cotovelos']) assert.equal(grupoGeral(n), 'massa', n);
  for (const n of ['Massa de Alho', 'Massa Folhada', 'Massa Quebrada', 'Massa Tenra', 'Massa Chinesa com Ovo', 'Massa Udon', 'Lasanha à Bolonhesa', 'Molho para Massa', 'Pão Rústico com Massa Mãe', 'Macarons Sortidos', 'Farinha', 'Massa para Pizza']) assert.equal(grupoGeral(n), null, n);
  assert.ok(casaNomeLista('Massa', ['Esparguete']) && !casaNomeLista('Massa', ['Massa de Alho']) && !casaNomeLista('Massa', ['Massa Folhada']));
});
test('só o pedido sem corte é o geral', () => {
  assert.deepEqual(['Carne', 'Carne de vaca', 'Fruta', 'Alcatra', 'Maçã', 'Carne de porco'].map(pedidoGeral), ['carne', 'carne', 'fruta', null, null, null]);
  assert.deepEqual(['carne bovina', 'frutas', 'carne de porco'].map(nomeLista), ['Carne', 'Fruta', 'Carne de porco']);
});
test('na lista: um quadro para a carne e outro para a fruta, com o que se escolheu', () => {
  const v = juntarGerais([{ id: 1, nome: 'Maçã', quantidade: 3, estado: 'ativo' }, { id: 2, nome: 'Banana' }, { id: 3, nome: 'Uva', estado: 'ativo' }, { id: 4, nome: 'Carne', quantidade: 2 }]);
  assert.deepEqual(v.map((x) => x.nome), ['Fruta', 'Banana', 'Carne']);
  assert.deepEqual([v[0].itens.map((x) => x.id), v[0].quantidade, v[2].escolhidos.length, v[2].quantidade], [[1, 3], 1, 0, 2]);
});
test('o talão risca "Carne" com carne bovina e "Fruta" com fruta que não seja banana', () => {
  assert.ok(casaNomeLista('Carne', ['Alcatra de Bovino', null, 'ALCATRA BOV']));
  assert.ok(casaNomeLista('Fruta', ['Maçã Gala']));
  for (const [l, p] of [['Carne', 'Carne de Porco'], ['Carne', 'Peito de Frango'], ['Fruta', 'Banana'], ['Fruta', 'Sumo de Laranja'], ['Alcatra', 'Maminha de Bovino']]) assert.ok(!casaNomeLista(l, [p]), `${l} / ${p}`);
});
test('montar: um só quadro "Carne" e um "Fruta", sempre presentes, marcados pelo corte que está na lista', () => {
  const { produtos: ps } = gruposParaMontar({ chave: (n) => n.toLowerCase(), sugestoes: [{ nome: 'Alcatra', quantidade: 3 }], habituais: [{ produto: 'Leite' }, { produto: 'Maçã' }, { produto: 'Maminha' }, { produto: 'Uva' }, { produto: 'Banana' }],
    itens: [{ id: 1, nome: 'Maminha', estado: 'ativo' }, { id: 2, nome: 'Maçã', estado: 'carrinho' }] });
  assert.deepEqual(ps.map((p) => p.nome).filter((n) => !SEMPRE.includes(n)), ['Fruta', 'Banana', 'Carne', 'Queijo', 'Leite', 'Massa', 'Fruta Seca']);
  const carne = ps.find((p) => p.nome === 'Carne');
  assert.deepEqual([carne.quantidade, carne.ativos.map((x) => x.id), ps[0].noCarrinho], [1, [1], false]);
});

const hoje = '2026-12-23', ha = (...ds) => ds.map((d) => new Date(Date.parse(hoje) - d * 864e5).toISOString().slice(0, 10));
test('acabando: só o que se compra com regularidade nos últimos 4 meses', () => {
  assert.equal(deveEstarAcabando(ha(100, 80, 60, 40, 20), hoje).intervalo, 20);
  assert.equal(deveEstarAcabando(ha(190, 180, 170, 160, 150, 140), hoje), null, 'gelo do verão');
  assert.equal(deveEstarAcabando(ha(110, 60, 30), hoje), null, 'caju de vez em quando');
  assert.equal(deveEstarAcabando(ha(25, 22, 19, 16, 12), hoje), null, 'muitas compras num mês só');
  assert.equal(deveEstarAcabando(ha(62, 47, 32, 17, 2), hoje), null, 'comprado anteontem');
  assert.equal(deveEstarAcabando(ha(118, 111, 104, 97, 90, 60), hoje), null, 'hábito deixado');
});
test('mais comprados: três vezes, em meses diferentes', () => {
  assert.deepEqual([ha(70, 40, 10), ha(20, 10), ha(12, 8, 3), ha(170, 150, 10)].map((d) => ehHabitual(d, hoje)), [true, false, false, false]);
});
