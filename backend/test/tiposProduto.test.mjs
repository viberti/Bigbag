// O TIPO decide a secção, seja qual for a marca, o tamanho ou a embalagem (dono, 2026-12-16).
import test from 'node:test';
import assert from 'node:assert/strict';
import { grupoDe, grupoDeNome, norm } from '../src/normaliza/categoria.js';
import { TIPOS_PRODUTO } from '../src/normaliza/tiposProduto.js';

const CASOS = {
  higiene: ['Creme dental', 'Creme dental Sensodyne 180g', 'Pasta de dentes', 'Creme de barbear', 'Lima para Unhas', 'Papel higiênico', 'Sabonete', 'Película Aderente', 'Rolo de cozinha', 'Leite de Proteção Solar', 'Vinagre de limpeza', 'Escova de dentes'],
  mercearia: ['Canela', 'Figos Secos', 'Ameixa Desidratada', 'Tâmaras', 'Sementes de Chia', 'Chia', 'Caju Torrado Salgado', 'Leite de coco', 'Atum', 'Atum ao Natural', 'Gengibre moído', 'Fermento fresco', 'Ananás em calda', 'Ketchup', 'Creme de legumes'],
  frutas: ['Espinafres', 'Couve-flor', 'Gengibre', 'Abobrinha', 'Maçãs 1 kg', 'Pimentão', 'Salsa', 'Coco', 'Diospiros'],
  carne: ['Bacon', 'Bife de alcatra', 'Hambúrgueres', 'Lombo de porco', 'Foie gras', 'Salsichas'],
  peixe: ['Bife de atum', 'Lombo de salmão', 'Filetes de pescada', 'Truta', 'Hambúrguer de salmão'],
  lacticinios: ['Leite', 'Leite meio gordo Mimosa 1L', 'Ricota', 'Natas', 'Ovos', 'Manteiga'],
  padaria: ['Pão', 'Pão de queijo', 'Empada de frango', 'Pain au Chocolat', 'Papo seco', 'Bolo do caco'],
  congelados: ['Gelo', 'Cubo de gelo', 'Gelado de chocolate', 'Sorvete', 'Ervilhas congeladas', 'Pizza'],
  bebidas: ['Coca-Cola', 'Brandy', 'Água', 'Sumo de laranja', 'Suco de laranja', 'Cerveja'],
  doces: ['Bolo de iogurte', 'Tarte de nata', 'Amêndoas com chocolate', 'Goiabada', 'Panettone', 'Arroz doce'],
  outros: ['Ração para gatos', 'Vela', 'Snacks Dentários para Cães', 'Cola branca'],
};
for (const [g, nomes] of Object.entries(CASOS)) {
  test(`tipo → ${g}`, () => {
    for (const n of nomes) assert.equal(grupoDeNome(n), g, n);
  });
}

test('o tipo vence a categoria da loja e o resto do nome', () => {
  assert.equal(grupoDe({ nome: 'Canela Moída Margão 35 g', categoria: 'Mercearia Doce' }), 'mercearia');
  assert.equal(grupoDe({ nome: 'Gelado de morango', foodGroups: ['en:sugary-snacks'] }), 'congelados');
});

test('a tabela não tem o mesmo tipo em duas secções', () => {
  const vistos = new Map();
  for (const [g, f] of Object.entries(TIPOS_PRODUTO)) for (const t of f.split(',').map(norm)) {
    assert.ok(t, `frase vazia em ${g}`);
    assert.ok(!vistos.has(t) || vistos.get(t) === g, `"${t}" em ${vistos.get(t)} e ${g}`);
    vistos.set(t, g);
  }
});
