// Casos de 2026-12-16: "Creme de barbear" caía em Outros e sem preço.
import test from 'node:test';
import assert from 'node:assert/strict';
import { grupoDeNome, seccaoLista } from '../src/normaliza/categoria.js';
import { estimarPorCatalogo, grupoDoCorredor, grupoPorCatalogo } from '../src/normaliza/referenciaCatalogo.js';

test('higiene, beleza e limpeza reconhecidas pelo nome escrito à mão', () => {
  for (const n of ['Creme de barbear', 'Lâminas de barbear', 'Creme hidratante', 'Creme de mãos', 'Pasta de dente', 'Escova de dentes',
    'Fio dental', 'Fraldas', 'Cotonetes', 'Condicionador', 'Protetor solar', 'Absorventes', 'Água de colónia', 'Água sanitária',
    'Álcool etílico', 'Sacos do lixo', 'Esponja', 'Batom', 'Limpa vidros', 'Vinagre de limpeza', 'Toalhitas', 'Papel vegetal']) {
    assert.equal(seccaoLista(grupoDeNome(n), n), 'higiene', n);
  }
});

test('comida com palavras parecidas não vai para a higiene', () => {
  for (const n of ['Creme de leite', 'Creme de legumes', 'Creme de avelã', 'Creme de cacau', 'Lulas limpas', 'Leite', 'Óleo de girassol',
    'Pasta de amendoim', 'Gel de aveia', 'Água com gás', 'Algodão doce', 'Vinagre', 'Vinagre balsâmico', 'Maçã', 'Pão', 'Alho', 'Cera de abelha', 'Leite corporativo']) {
    assert.notEqual(grupoDeNome(n), 'higiene', n);
  }
});

const L = (nome, preco) => ({ nome, preco });
test('secção pelo corredor: nomes de corredor diferentes somam na mesma secção', () => {
  const v = (path) => ({ nome: 'Zorbato Suave', path });
  assert.equal(grupoPorCatalogo('Zorbato', [v('Beleza e Higiene/Homem/Barba'), v('higiene-pessoal-e-beleza/homem/barba'),
    v('beleza-e-higiene/higiene-e-cuidado-homem/after-shave'), v('Perfumaria/Barbearia')]), 'higiene');
  assert.equal(grupoPorCatalogo('Zorbato', [v('Bebidas/Sumos'), v('Mercearia/Arroz'), v('Congelados'), v('Padaria')]), null);
  assert.equal(grupoPorCatalogo('Zorbato', [v('Bebidas'), v('Bebidas')]), null); // poucos produtos
});

test('o departamento manda sobre palavras soltas mais fundas', () => {
  assert.equal(grupoDoCorredor('animais/gatos/saude-e-higiene/areias'), 'outros');
  assert.equal(grupoDoCorredor('alimentacao/mercearia/batatas-fritas-e-aperitivos-snacks/pipocas'), 'doces');
  assert.equal(grupoDoCorredor('mercearia/farinha-fermento-e-acucar'), 'mercearia');
  assert.equal(grupoDoCorredor('espirituosas/whisky'), 'bebidas');
  assert.equal(grupoDoCorredor('produtos-frescos/talho/porco'), 'carne');
  assert.equal(grupoDoCorredor(''), null);
});

test('preço aproximado: mediana dos produtos do mesmo tipo', () => {
  const linhas = [L('Creme de Barbear Clássico', 2.61), L('Creme de Barbear Lea', 1.59), L('Creme de Barbear Nivea', 4.99), L('Creme de Barbear Denim', 3.29),
    L('Creme de Mãos', 9), L('Coffret Creme de Barbear', 26), L('Creme de Barbear Sem Preço', null)];
  assert.deepEqual(estimarPorCatalogo('Creme de barbear', 'higiene', linhas), { preco: 2.95, n: 4 });
});

test('sem consenso não se inventa preço', () => {
  assert.equal(estimarPorCatalogo('Creme de barbear', 'higiene', [L('Creme de Barbear A', 2), L('Creme de Barbear B', 3)]), null);
  assert.equal(estimarPorCatalogo('Esponja', 'higiene', [1, 1, 9, 10, 12].map((p, i) => L(`Esponja ${'abcde'[i]}`, p))), null);
  assert.equal(estimarPorCatalogo('Banana', 'frutas', [1, 1, 1, 1].map((p) => L('Banana', p))), null);
});
