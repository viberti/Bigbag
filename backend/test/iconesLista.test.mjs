import test from 'node:test';
import assert from 'node:assert/strict';
import { iconeDaLista } from '../../frontend/src/v2/iconesLista.js';
import { SVG } from '../../frontend/src/v2/iconesSvg.js';

const CASOS = { banana: ['Banana', 'Bananas'], hamburguer: ['Hambúrguer da Vazia', 'Pão para Hambúrguer'], folha: ['Espinafres', 'Rúcula'], ovos: ['Ovos', 'Claras'], paoforma: ['Pão de Forma Integral'], detergente: ['Detergente', 'Vinagre de limpeza', 'Sabão para máquina de lavar roupa', 'Limpa madeira'],
  leite: ['Leite', 'Creme de leite', 'Natas para Culinária'], manteiga: ['Manteiga'], iogurte: ['Iogurte Grego', 'Iogurte de Morango'], frango: ['Bife de Frango', 'Peito de peru', 'Lombinhos de Frango'], bife: ['Carne Moída', 'Carne de porco', 'Lombinho'],
  conserva: ['Polpa de tomate', 'Picles em Vinagre', 'Milho Doce'], amendoim: ['Manteiga de Amendoim'], garrafa: ['Leite de coco', 'Azeite', 'Ketchup'], papel: ['Papel higiênico', 'Papel higiénico', 'Toalha de papel'], escova: ['Pasta de dente', 'Escova de dente', 'Pasta de dente para Gabriel'],
  biscoito: ['Biscoito de aveia', 'Bolacha Digestive'], suco: ['Suco de laranja', 'Sumo de laranja'], pepino: ['Abobrinha'], maca: ['Maçã', 'Maça'], feijao: ['Grão de bico', 'Feijão Preto'], pao: ['Pão de Queijo'], massa: ['Penne Rigate', 'Esparguete com Ovo'], peixe: ['Atum em Azeite'], sal: ['Sal grosso'], abobora: ['Abóbora'], brocolis: ['Brócolis', 'Couve flor'], cafe: ['Café em Cápsulas'], sacola: ['XPTO sem sentido'] };
test('o desenho vem do nome do produto', () => {
  for (const [k, nomes] of Object.entries(CASOS)) for (const n of nomes) assert.equal(iconeDaLista(n), k, n);
});
test('todo o desenho que a regra pode dar existe', () => {
  for (const g of ['frutas', 'carne', 'peixe', 'lacticinios', 'padaria', 'mercearia', 'bebidas', 'doces', 'congelados', 'higiene', 'outros']) assert.ok(SVG[iconeDaLista('zzz', g)], g);
  for (const k of Object.keys(CASOS)) assert.ok(SVG[k], k);
});
