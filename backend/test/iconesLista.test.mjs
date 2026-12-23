import test from 'node:test';
import assert from 'node:assert/strict';
import { COR_SECAO, corDaSecao, iconeDaLista } from '../../frontend/src/v2/iconesLista.js';
import { SEC_LABEL } from '../../frontend/src/listaFormato.js';
import { SVG } from '../../frontend/src/v2/iconesSvg.js';

const CASOS = { potequeijo: ['Cottage', 'Queijo Cottage', 'Requeijão', 'Queijo Ricota'], banana: ['Banana', 'Bananas'], hamburguer: ['Hambúrguer da Vazia', 'Pão para Hambúrguer'], folha: ['Espinafres', 'Rúcula'], ovos: ['Ovos', 'Claras'], paoforma: ['Pão de Forma Integral'], detergente: ['Detergente', 'Creme de Limpeza com Limão', 'Pastilha Máquina de lavar louça', 'Vinagre de limpeza', 'Sabão para máquina de lavar roupa', 'Limpa madeira'],
  leite: ['Leite', 'Creme de leite', 'Natas para Culinária'], manteiga: ['Manteiga'], iogurte: ['Sobremesa Láctea Natural + Proteínas', 'Iogurte Grego', 'Iogurte de Morango'], frango: ['Bife de Frango', 'Peito de peru', 'Lombinhos de Frango'], bife: ['Carne Moída', 'Carne de porco', 'Lombinho'],
  conserva: ['Polpa de tomate', 'Picles em Vinagre', 'Milho Doce'], amendoim: ['Manteiga de Amendoim'], garrafa: ['Leite de coco', 'Azeite', 'Ketchup'], papel: ['Papel higiênico', 'Papel higiénico', 'Toalha de papel'], escova: ['Pasta de dente', 'Escova de dente', 'Pasta de dente para Gabriel'],
  biscoito: ['Biscoito de aveia', 'Bolacha Digestive'], suco: ['Suco de laranja', 'Sumo de laranja'], pepino: ['Abobrinha'], maca: ['Maçã', 'Maça'], feijao: ['Grão de bico', 'Feijão Preto'], pao: ['Pão de Queijo'], massa: ['Penne Rigate', 'Esparguete com Ovo'], peixe: ['Atum em Azeite'], sal: ['Sal grosso'], abobora: ['Abóbora'], brocolis: ['Brócolis', 'Couve flor'], cafe: ['Café em Cápsulas'], sacola: ['XPTO sem sentido'], lampada: ['Vela Dourada de Número'], pizza: ['Pinsa'], queijo: ['Muçarela', 'Muçarela Fatiada', 'Queijo', 'Queijo Fresco'], bolasqueijo: ['Muçarela de Búfala', 'Mozzarella di Bufala', 'Mini Muçarela', 'Burrata'], lapis: ['Caderno Espiral A4'], frasco: ['Xampu Reparação'] };
test('o desenho vem do nome do produto', () => {
  for (const [k, nomes] of Object.entries(CASOS)) for (const n of nomes) assert.equal(iconeDaLista(n), k, n);
});
test('todo o desenho que a regra pode dar existe', () => {
  for (const g of ['frutas', 'carne', 'peixe', 'lacticinios', 'padaria', 'mercearia', 'bebidas', 'doces', 'congelados', 'higiene', 'outros']) assert.ok(SVG[iconeDaLista('zzz', g)], g);
  for (const k of Object.keys(CASOS)) assert.ok(SVG[k], k);
});
test('cada seção tem a sua cor, legível com letras brancas', () => {
  const lum = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)).reduce((s, c, i) => s + c * [0.2126, 0.7152, 0.0722][i], 0);
  assert.deepEqual(Object.keys(COR_SECAO).sort(), Object.keys(SEC_LABEL).sort());
  assert.equal(new Set(Object.values(COR_SECAO)).size, Object.keys(COR_SECAO).length);
  for (const [s, c] of Object.entries(COR_SECAO)) assert.ok(1.05 / (lum(c) + 0.05) >= 4.5, `${s} ${c}`);
  assert.equal(corDaSecao('laticinios'), corDaSecao('lacticinios')); assert.equal(corDaSecao(undefined), COR_SECAO.outros);
});
