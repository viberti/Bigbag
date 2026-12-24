import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chaveItemLista, grupoNaLista } from '../src/normaliza/categoria.js';
import { nomeItem } from '../../frontend/src/produtoDisplay.js';
import { MAIS_COMPRADOS, SEMPRE, gruposParaMontar, secaoDoQuadro } from '../../frontend/src/v2/montarLista.js';

const chave = (n) => n.toLowerCase();
const base = { sugestoes: [{ nome: 'Leite', quantidade: 6 }], habituais: [{ produto: 'Banana' }, { produto: 'leite' }, { produto: 'Café' }], chave };
const deCasa = (g) => g.secoes.filter((s) => ['Higiene', 'Limpeza e casa'].includes(s.s)).flatMap((s) => s.itens.map((q) => q.nome));
const nomes = (g) => g.produtos.map((p) => p.nome).filter((n) => !SEMPRE.includes(n));

test('uma coisa só, com a quantidade que se costuma levar', () => {
  const g = gruposParaMontar(base);
  assert.deepEqual(nomes(g), ['Fruta', 'Banana', 'Carne', 'Queijo', 'leite', 'Massa', 'Fruta Seca', 'Café']);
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
  const [banana, cafe] = ['Banana', 'Café'].map((n) => gs.produtos.find((q) => q.nome === n));
  assert.deepEqual([banana.noCarrinho, banana.ativos.length, cafe.noCarrinho, cafe.ativos.map((x) => x.id)], [true, 0, false, [1]]);
});
test('o que já estava na lista ao abrir não se repete em baixo; tirado da lista, volta ao seu lugar', () => {
  const itens = [{ id: 1, nome: 'Banana', estado: 'ativo' }, { id: 2, nome: 'Maçã', estado: 'carrinho' }], jaEstavam = new Set([1, 2]);
  const mais = (xs) => gruposParaMontar({ ...base, itens: xs, jaEstavam }).produtos.map((q) => q.nome).filter((n) => !SEMPRE.includes(n));
  assert.deepEqual(mais(itens), ['Fruta', 'Carne', 'Queijo', 'leite', 'Massa', 'Fruta Seca', 'Café'], 'com a maçã no carrinho ainda se pode pedir fruta');
  assert.deepEqual(mais([]), ['Fruta', 'Banana', 'Carne', 'Queijo', 'leite', 'Massa', 'Fruta Seca', 'Café']);
  assert.deepEqual(mais([...itens, { id: 3, nome: 'Café', estado: 'ativo' }]), ['Fruta', 'Carne', 'Queijo', 'leite', 'Massa', 'Fruta Seca', 'Café'], 'tocado agora: o lugar fica');
});
test('os mais comprados por seção do mercado, o mais comprado à frente em cada uma', () => {
  const habituais = ['Café', 'Tomate', 'Parmesão', 'Arroz', 'Batata', 'Fio Dentário'].map((produto) => ({ produto }));
  const { secoes } = gruposParaMontar({ chave, habituais });
  assert.deepEqual(secoes.filter((s) => !['Merenda', 'Bebidas', 'Doces e snacks', 'Peixe e marisco', 'Temperos e especiarias', 'Limpeza e casa', 'Pet'].includes(s.s)).map((s) => [s.s, s.itens.map((q) => q.nome).filter((n) => !SEMPRE.includes(n))]), [['Frutas e vegetais', ['Fruta', 'Tomate', 'Batata']], ['Açougue e frios', ['Carne']],
    ['Laticínios e ovos', ['Queijo', 'Parmesão']], ['Mercearia', ['Massa', 'Fruta Seca', 'Café', 'Arroz']], ['Higiene', ['Fio Dentário']]]);
});
test('a seção não muda quando o servidor devolve o item noutro corredor', () => {
  const sec = (itens) => gruposParaMontar({ chave, habituais: [{ produto: 'Figo Seco' }], itens }).secoes.map((s) => s.s);
  assert.deepEqual(sec([{ id: 1, nome: 'Figo Seco', grupo: 'frutas', estado: 'ativo' }]), sec([]));
});
test('sem nada: nenhum quadro', () => assert.deepEqual(gruposParaMontar({ chave }).produtos, []));
test('vinho e água das Pedras aparecem sempre em Bebidas, uma vez só e sem estrela', () => {
  const beb = (habituais) => gruposParaMontar({ chave, habituais }).secoes.find((s) => s.s === 'Bebidas').itens.map((q) => [q.nome, q.estrela]);
  assert.deepEqual(beb([{ produto: 'Sal', vezes: 2 }]), [['Vinho', false], ['Água das Pedras', false]]);
  assert.deepEqual(beb([{ produto: 'Vinho', vezes: 5 }]), [['Vinho', true], ['Água das Pedras', false]]);
});
test('os parentes ficam seguidos, a família mais comprada primeiro; tocar ou já ter na lista não muda a ordem', () => {
  const habituais = ['Café', 'Peito de Frango', 'Atum', 'Presunto Extrafino', 'Lombinhos de Frango', 'Café em Cápsulas', 'Peito de Peru', 'Pão de Forma', 'Croissant', 'Coxas de Frango', 'Pão de Bicos de Pato', 'Café Descafeinado', 'Passata'].map((produto, i) => ({ produto, vezes: 20 - i }));
  const ver = (x) => gruposParaMontar({ chave, habituais, ...x }).secoes.filter((s) => ['Açougue e frios', 'Padaria', 'Mercearia'].includes(s.s)).map((s) => s.itens.map((q) => q.nome));
  const [acougue, padaria, mercearia] = ver();
  assert.deepEqual(acougue, ['Carne', 'Peito de Frango', 'Lombinhos de Frango', 'Coxas de Frango', 'Presunto Extrafino', 'Peito de Peru']);
  assert.deepEqual(padaria, ['Pão de Forma', 'Pão de Bicos de Pato', 'Croissant']);
  assert.deepEqual(mercearia.filter((n) => !SEMPRE.includes(n)), ['Massa', 'Fruta Seca', 'Café', 'Café em Cápsulas', 'Café Descafeinado', 'Atum', 'Passata']);
  const itens = [{ id: 1, nome: 'Peito de Frango', estado: 'ativo' }];
  assert.deepEqual(ver({ itens })[0], acougue);
  assert.deepEqual(ver({ itens, jaEstavam: new Set([1]) })[0], acougue.filter((n) => n !== 'Peito de Frango'));
});
test('drágeas, cerveja, pouch, pernil, pinsa, pão de Deus, pain au chocolat, burrata, castanha do Brasil e palmito nunca aparecem nos quadros', () => {
  const g = gruposParaMontar({ chave, habituais: [{ produto: 'Drágeas com Cobertura de Chocolate', vezes: 9 }, { produto: 'Drageias com Cobertura de Chocolate', vezes: 9 }, { produto: 'Cerveja', vezes: 9 }, { produto: 'Pouch Proteico', vezes: 9 }, { produto: 'Pernil de Porco', vezes: 9 }, { produto: 'Pinsa', vezes: 9 }, { produto: 'Pão de Deus', vezes: 9 }, { produto: 'Pain au Chocolat', vezes: 9 }, { produto: 'Burrata', vezes: 9 }, { produto: 'Palmito', vezes: 9 }, { produto: 'Castanha do Brasil', vezes: 9 }, { produto: 'Castanha-do-Pará', vezes: 9 }, { produto: 'Napolitana de Chocolate', vezes: 9 }, { produto: 'Perna de Porco', vezes: 9 }, { produto: 'Chocolate', vezes: 5 }] });
  assert.ok(nomes(g).includes('Chocolate') && !nomes(g).some((n) => /dr|cerv|pouch|pern|pinsa|deus|pain|napol|burrata|castanha|palmito/i.test(n)));
});
test('casa e higiene: sempre à vista, na sua seção, sem repetir o que já se mostra com o mesmo nome', () => {
  const todos = SEMPRE.filter((n) => ['higiene', 'limpeza'].includes(secaoDoQuadro(n)));
  assert.deepEqual(deCasa(gruposParaMontar(base)).sort(), [...todos].sort());
  const cs = deCasa(gruposParaMontar({ chave, habituais: [{ produto: 'Creme de Limpeza com Limão' }, { produto: 'Rolo de Cozinha' }] }));
  assert.equal(cs.length, todos.length); assert.ok(!cs.includes('Creme de Limpeza') && !cs.includes('Papel Toalha'));
});
test('os de casa são riscados pelo talão certo', async () => {
  const { casaNomeLista } = await import('../src/ingest/reconciliarLista.js');
  for (const [a, sim, nao] of [['Amaciante', 'Amaciador Roupa Concentrado', 'Amaciador de Cabelo'], ['Condicionador', 'Amaciador de Cabelo Penteia Fácil', 'Amaciador Azul'], ['Detergente', 'Detergente da Loiça Concentrado', 'Detergente Roupa Frescura'],
    ['Sabão para Roupa', 'Detergente para Roupa Branca e Cor', 'Detergente da Loiça Concentrado'], ['Pastilhas para Máquina de Louça', 'Cápsulas Máquina Loiça', 'Detergente da Loiça Concentrado'], ['Limpa Vidros', 'Limpador de Vidros Multiusos', 'Limpador Multiuso com Bicarbonato'],
    ['Água Sanitária', 'Lixívia Tradicional', 'Água'], ['Papel Toalha', 'Rolo de Cozinha Compacto', 'Papel Higiênico 3 Folhas'], ['Fio Dental', 'Fio Dentário', 'Escova de Dentes'], ['Papel Alumínio', 'Papel de Alumínio', 'Papel Vegetal'],
    ['Papel para Assar', 'Papel Vegetal', 'Papel de Alumínio'], ['Saquinho', 'Sacos Higiénicos para Cães', 'Saco Lixo'], ['Biscoito de Cachorro', 'Mini Stick Dental', 'Bolacha Maria'], ['Biscoito de Cachorro', 'Snacks Dentários para Cães Adultos', 'Fio Dentário']])
    assert.deepEqual([casaNomeLista(a, [sim]), casaNomeLista(a, [nao])], [true, false], a);
});
test('temperos e especiarias na sua seção, o resto na mercearia, sempre à vista; os secos não riscam os frescos', async () => {
  const { casaNomeLista } = await import('../src/ingest/reconciliarLista.js');
  const { secoes } = gruposParaMontar({ chave: (n) => chaveItemLista(nomeItem(n)), habituais: [{ produto: 'Sal de Mesa', vezes: 3 }, { produto: 'Damasco Seco', vezes: 2 }] });
  const de = (x) => secoes.find((s) => s.s === x).itens.map((q) => q.nome);
  assert.deepEqual(de('Temperos e especiarias'), ['Sal de Mesa', 'Pimenta', 'Cominho', 'Alho Desidratado', 'Massa de Alho', 'Cebola Desidratada', 'Noz-moscada', 'Páprica', 'Canela', 'Cúrcuma',
    'Orégano', 'Louro', 'Tomilho']);
  assert.deepEqual(de('Mercearia'), ['Fruta Seca', 'Amêndoas', 'Massa', 'Azeite', 'Azeite em Spray', 'Vinagre', 'Ketchup', 'Mostarda', 'Molho de Soja', 'Farinha de Trigo', 'Farinha de Mandioca', 'Farinha de Amêndoa', 'Farinha de Linhaça', 'Maizena', 'Açúcar', 'Fermento', 'Cereais Frosties', 'Cereais Integrais', 'Musli', 'Chá', 'Milho', 'Aveia em Flocos', 'Farelo de Aveia']);
  for (const [pedido, sim, nao] of [['Alho Desidratado', 'Alho Granulado', 'Alho Seco'], ['Cebola Desidratada', 'Cebola em Pó', 'Cebola'], ['Alho', 'Alho Seco', 'Alho Granulado'], ['Alho', 'Alho Picado', 'Massa de Alho'], ['Alho', 'Alhos', 'Alho Francês'], ['Massa de Alho', 'Massa de Alho', 'Alho Seco'], ['Cebola', 'Cebola Roxa', 'Cebola em Pó'],
    ['Vinagre', 'Vinagre Balsâmico', 'Vinagre de Limpeza'], ['Vinagre de Limpeza', 'Vinagre de Limpeza com Limão', 'Vinagre de Sidra'], ['Cúrcuma', 'Açafrão da Índia', 'Canela'], ['Fermento', 'Fermento de Padeiro', 'Farinha com Fermento'], ['Maizena', 'Amido de Milho', 'Farinha de Milho'], ['Farinha', 'Farinha de Trigo', 'Farinha de Mandioca'], ['Farinha de Mandioca', 'Farinha de Mandioca Torrada', 'Farinha de Trigo'], ['Açúcar', 'Açúcar Branco', 'Iogurte sem Açúcar'], ['Farinha', 'Farinha T65', 'Farinha de Amêndoa'], ['Farinha de Amêndoa', 'Farinha de Amêndoa', 'Farinha de Trigo'], ['Amêndoas', 'Amêndoa com Pele', 'Farinha de Amêndoa'], ['Cereais Frosties', 'Cereais Frosties', 'Cereais Especial Silhueta'], ['Cereais do Tigre', 'Cereais Frosties', 'Cereais Fitness'], ['Cereais Integrais', 'Cereais Especial Silhueta', 'Cereais Frosties'], ['Cereais Integrais', 'Special Flakes Original', 'Muesli com Frutos Secos'], ['Cereais Integrais', 'Flocos com Farelo de Trigo', 'Farelo de Aveia'], ['Azeite', 'Azeite Virgem Extra', 'Azeite em Spray'], ['Azeite em Spray', 'Azeite Virgem Extra Spray', 'Azeite Virgem Extra'], ['Farinha de Linhaça', 'Linhaça Moída', 'Farinha de Trigo'], ['Farinha de Linhaça', 'Linhaça Dourada Moída', 'Semente de Linhaça Bio'], ['Farinha', 'Farinha T65', 'Farinha de Linhaça'], ['Farinha de Linhaça', 'Farinha de Linhaça Dourada', 'Sementes de Linhaça'], ['Farinha de Trigo', 'Farinha T65', 'Farinha de Milho'], ['Farinha de Trigo', 'Farinha 00', 'Farinha de Rosca'], ['Farinha de Trigo', 'Farinha com Fermento', 'Fermento de Padeiro'], ['Farinha', 'Farinha de Trigo', 'Farinha de Mandioca'], ['Queijo Branco', 'Requeijão de Ovelha', 'Queijo Gouda'], ['Queijo Branco', 'Requeijão Serrano', 'Queijo Fresco para Barrar'], ['Queijo', 'Queijo Gouda', 'Requeijão de Ovelha'], ['Chocolate em Pó', 'Cacau Magro em Pó', 'Chocolate Negro 70%'], ['Chocolate em Pó', 'Chocolate em Pó', 'Leite Achocolatado'], ['Chocolate', 'Chocolate Negro 70%', 'Chocolate em Pó'], ['Biscoito de Aveia', 'Bolacha Digestive de Aveia', 'Flocos de Aveia'], ['Biscoito de Aveia', 'Bolacha Digestive de Aveia', 'Bolacha Maria'], ['Limpa Inox', 'Creme de Limpeza Inox', 'Creme de Limpeza com Limão'], ['Creme de Limpeza', 'Creme de Limpeza com Limão', 'Creme de Limpeza Inox'], ['Limpa Piso de Madeira', 'Detergente para Soalho', 'Lava Tudo'], ['Musli', 'Muesli com Frutos Secos', 'Cereais'], ['Chá', 'Chá Preto', 'Bolacha Digestive'], ['Clara de Ovo', 'Clara de Ovo Pasteurizada Líquida', 'Ovos Classe M'], ['Salmão', 'Lombos de Salmão sem Pele', 'Salmão Fumado Noruega'], ['Salmão Defumado', 'Salmão Fumado', 'Medalhão de Salmão'], ['Milho', 'Milho Doce', 'Farinha de Milho'], ['Amêndoas', 'Amêndoa', 'Bebida de Amêndoa'], ['Amêndoas', 'Miolo de Amêndoa', 'Chocolate com Amêndoas'], ['Farelo de Aveia', 'Farelo de Aveia', 'Flocos de Aveia Finos'], ['Aveia em Flocos', 'Flocos de Aveia Integral', 'Farelo de Aveia'], ['Aveia em Flocos', 'Flocos de Aveia Finos', 'Bolacha Digestive de Aveia'], ['Pimentão', 'Pimento Vermelho', 'Pimentão Doce'], ['Pescada', 'Filetes de Pescada do Cabo', 'Truta'], ['Pimenta', 'Pimenta Preta Moída', 'Pimento Vermelho'],
    ['Presunto', 'Presunto Extrafino', 'Presunto Serrano Reserva']]) assert.deepEqual([casaNomeLista(pedido, [sim]), casaNomeLista(pedido, [nao])], [true, false], pedido);
});
test('higiene (corpo) e limpeza (casa) são seções separadas', () => {
  const de = (s) => gruposParaMontar(base).secoes.find((x) => x.s === s).itens.map((q) => q.nome);
  assert.deepEqual(de('Higiene'), ['Papel Higiênico', 'Sabonete', 'Gel de Banho', 'Desodorante', 'Cotonetes', 'Xampu', 'Condicionador', 'Pasta de Dentes', 'Escova de Dentes', 'Fio Dental']);
  assert.deepEqual(de('Limpeza e casa'), ['Papel Toalha', 'Guardanapos', 'Detergente', 'Pastilhas para Máquina de Louça', 'Abrilhantador', 'Esponja', 'Sabão para Roupa', 'Amaciante', 'Água Sanitária', 'Limpa Vidros',
    'Limpador Multiuso', 'Limpa Inox', 'Limpa Piso de Madeira', 'Creme de Limpeza', 'Gel Sanitário', 'Vinagre de Limpeza', 'Saco de Lixo', 'Papel Alumínio', 'Papel para Assar', 'Filme Plástico']);
  for (const n of ['Amaciador de Cabelo', 'Lenços de Bolso', 'Creme Solar Facial', 'Espuma de Barbear', 'Champô', 'Gel de Limpeza Facial']) assert.equal(grupoNaLista(n, 'higiene'), 'higiene', n);
  for (const n of ['Rolo de Cozinha', 'Lixívia Tradicional', 'Detergente WC', 'Película Aderente', 'Cápsulas Máquina Loiça', 'Amaciador Roupa', 'Pano de Microfibras']) assert.equal(grupoNaLista(n, 'higiene'), 'limpeza', n);
  assert.equal(grupoNaLista('Vinho Tinto', 'bebidas'), 'bebidas');
  for (const n of ['Páprica Doce', 'Pimentão Doce', 'Pimenta Preta Moída', 'Sal Grosso', 'Curry', 'Tempero de Alho']) assert.equal(grupoNaLista(n), 'especiarias', n);
  for (const n of ['Pimentão Vermelho', 'Alho', 'Cebola', 'Azeite', 'Mostarda', 'Sal para Máquina de Louça', 'Salsicha', 'Bolacha de Canela']) assert.notEqual(grupoNaLista(n), 'especiarias', n);
});
test('Pet: seção própria, sem repetir o que os talões já trazem com outro nome', () => {
  const pet = (habituais) => gruposParaMontar({ chave: (n) => chaveItemLista(nomeItem(n)), habituais }).secoes.find((s) => s.s === 'Pet').itens.map((q) => nomeItem(q.nome));
  assert.deepEqual(pet([{ produto: 'Sal' }]), ['Biscoito de Cachorro', 'Saquinho']);
  assert.deepEqual(pet([{ produto: 'Sacos Higiénicos para Cães' }, { produto: 'Mini Stick Dental' }]), ['Saquinho', 'Biscoito de Cachorro']);
  assert.deepEqual(['Saquinho', 'Ração para gatos', 'Saco de Lixo', 'Pão de cachorro quente'].map((n) => grupoNaLista(n)), ['pet', 'pet', 'limpeza', 'padaria']);
});
test('merenda: leite de 200 ml, achocolatado e suco de laranja numa seção; o litro e o pacotinho não se riscam um ao outro', async () => {
  const { riscaLinha } = await import('../src/ingest/reconciliarLista.js');
  const { geralSemPreco } = await import('../src/normaliza/gruposLista.js');
  const { secoes } = gruposParaMontar({ chave: (n) => chaveItemLista(nomeItem(n)), habituais: [{ produto: 'Leite', vezes: 9 }, { produto: 'Leite Achocolatado', vezes: 5 }, { produto: 'Sumo 100% Laranja', vezes: 4 }] });
  assert.equal(secoes.find((s) => s.s === 'Merenda').itens.length, 3);
  for (const n of ['Leite da Merenda', 'Leite com Chocolate', 'Achocolatado', 'Suco de Laranja', 'Sumo 100% Laranja']) assert.equal(grupoNaLista(n), 'merenda', n);
  for (const n of ['Leite', 'Leite de Coco', 'Chocolate em Pó', 'Laranja', 'Suco de Uva']) assert.notEqual(grupoNaLista(n), 'merenda', n);
  const peq = { c: 'Leite Meio Gordo', ns: null, d: 'LEITE UHT M/GORDO CNT 3*200ML' }, litro = { c: 'Leite Meio Gordo', ns: null, d: 'LEITE M/GORDO CNT 6*1L' }, choc = { c: 'Leite Achocolatado', ns: null, d: 'LEITE C/CHOC MIMOSA 4*200ML' };
  assert.deepEqual([peq, litro, choc].map((p) => riscaLinha('Leite da Merenda', p)), [true, false, false]);
  assert.deepEqual([peq, litro].map((p) => riscaLinha('Leite', p)), [false, true]);
  assert.ok(riscaLinha('Leite Achocolatado', choc) && riscaLinha('Suco de Laranja', { c: 'Sumo 100% Laranja', ns: null, d: 'SUMO 100% LARANJA CNT 200ML' }));
  assert.ok(geralSemPreco('Leite da Merenda') && !geralSemPreco('Leite'));
});
