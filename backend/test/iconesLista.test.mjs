import test from 'node:test';
import assert from 'node:assert/strict';
import { COR_SECAO, corDaSecao, iconeDaLista } from '../../frontend/src/v2/iconesLista.js';
import { SEC_LABEL } from '../../frontend/src/listaFormato.js';
import { SVG } from '../../frontend/src/v2/iconesSvg.js';

const CASOS = { potequeijo: ['Cottage', 'Queijo Cottage'], requeijao: ['Queijo Branco', 'Requeijão', 'Requeijão Magro'], banana: ['Banana', 'Bananas'], hamburguer: ['Hambúrguer da Vazia'], paohamb: ['Pão para Hambúrguer', 'Pão de Hambúrguer Brioche'], folha: ['Rúcula'], ovos: ['Ovos'], clara: ['Claras'], paoforma: ['Pão de Forma Integral'],
  detergente: ['Detergente'], limpeza: ['Creme de Limpeza com Limão'], pastilha: ['Pastilha Máquina de lavar louça'], borrifador: ['Vinagre de limpeza'], roupa: ['Sabão para máquina de lavar roupa', 'Detergente para Roupa'], leite: ['Leite', 'Leite sem Lactose'], natas: ['Creme de leite', 'Natas para Culinária'], manteiga: ['Manteiga'],
  osso: ['Mini Stick Dental', 'Biscoito de Cachorro', 'Snacks Dentários para Cães Adultos'],
  iogurte: ['Sobremesa Láctea Natural + Proteínas', 'Iogurte'], iogurtegrego: ['Iogurte Grego', 'Iogurte Grego Light'], skyrfruta: ['Iogurte de Morango', 'Skyr de Morango', 'Iogurte Skyr de Morango'], skyr: ['Skyr', 'Skyr Natural'], peito: ['Peito de Frango'], bifefrango: ['Bife de Frango'], peru: ['Peito de peru'], lombinhos: ['Lombinhos de Frango'], frango: ['Coxas de Frango', 'Frango'],
  moida: ['Carne Moída', 'Carne Picada Bovina'], porco: ['Carne de porco', 'Lombinhos de Porco'], bife: ['Lombinho', 'Carne', 'Bife de Alcatra'], passata: ['Passata'], conserva: ['Polpa de tomate'], picles: ['Picles em Vinagre'], milho: ['Milho Doce'], amendoim: ['Manteiga de Amendoim'], leitecoco: ['Leite de coco'], azeite: ['Azeite'], ketchup: ['Ketchup'],
  papelassar: ['Papel para Assar', 'Papel Vegetal', 'Papel Manteiga'], papelaluminio: ['Papel Alumínio', 'Papel de Alumínio'],
  papel: ['Papel higiênico', 'Papel higiénico'], toalha: ['Toalha de papel', 'Papel Toalha', 'Papel de Cozinha'], pastadente: ['Pasta de dente', 'Pasta de dente para Gabriel'], escova: ['Escova de dente'], fiodental: ['Fio Dentário'], biscoito: ['Biscoito amanteigado', 'Cookies'], bolacha: ['Bolacha Digestive'], cracker: ['Cream Cracker'], suco: ['Suco de laranja', 'Sumo de laranja'],
  abobrinha: ['Abobrinha', 'Curgete'], pepino: ['Pepino'], maca: ['Maçã', 'Maça'], grao: ['Grão de bico'], feijao: ['Feijão Preto', 'Feijão'], feijaolata: ['Feijão em Lata', 'Feijão Preto Cozido'], pao: ['Pão de Queijo'], penne: ['Penne Rigate'], espaguete: ['Esparguete com Ovo'], lataatum: ['Atum em Azeite'], filete: ['Salmão', 'Bife de Atum'], peixe: ['Pescada'], sal: ['Sal grosso'], abobora: ['Abóbora'], brocolis: ['Brócolis'], couveflor: ['Couve flor', 'Couve-flor'], couve: ['Couve'],
  cafe: ['Café'], capsula: ['Café em Cápsulas'], xicara: ['Café Descafeinado'], sacola: ['XPTO sem sentido'], lampada: ['Vela Dourada de Número'], pizza: ['Pinsa'], queijo: ['Queijo', 'Queijo Fresco', 'Queijo Gouda'], mucarela: ['Muçarela', 'Muçarela Fatiada', 'Queijo Muçarela'], bolasqueijo: ['Muçarela de Búfala', 'Mozzarella di Bufala', 'Mini Muçarela'], burrata: ['Burrata'], caderno: ['Caderno Espiral A4'], xampu: ['Xampu Reparação'], croissant: ['Croissant'], painchoc: ['Croissant de Chocolate'] };
// o que a casa compra muitas vezes: nenhum desenho se repete (dono, 2026-12-23)
const DISTINTOS = `Banana;Maçã;Pera;Pêssego;Ameixa;Damasco;Nectarina;Uva;Mirtilo;Framboesa;Morango;Cereja;Laranja;Toranja;Clementina;Limão;Lima;Manga;Mamão;Kiwi;Abacate;Caqui;Figo;Figo Seco;Tâmara;Damasco Seco;Ameixa Desidratada;
Batata;Batata Doce;Cebola;Alho;Tomate;Tomate Cherry;Cenoura;Abobrinha;Pepino;Beterraba;Aspargos;Brócolis;Couve-flor;Abóbora;Pimentão;Cogumelo;Salada;Rúcula;Espinafres;Tomilho;Milho;
Leite;Creme de leite;Kefir;Iogurte;Iogurte Grego;Skyr;Skyr de Morango;Requeijão;Cottage;Ricota;Queijo;Muçarela;Parmesão;Muçarela de Búfala;Burrata;Manteiga;Ovos;Clara de Ovo;Achocolatado;Tofu;
Peito de Frango;Lombinhos de Frango;Coxas de Frango;Peito de Peru;Carne;Carne Moída;Lombinhos de Porco;Hambúrguer;Pernil de Porco;Presunto cozido;Presunto Serrano;Mortadela;Salame;Salsicha;Salmão;Pescada;Atum;Bacalhau;Camarão;
Pão;Pão de Forma;Pão de Hambúrguer;Pão com Nozes;Pão de Deus;Bicos de Pato;Baguete;Croissant;Croissant de Chocolate;Tortilhas;Pinsa;Panettone;Biscoito de Aveia;Cream Cracker;Cookie;Chocolate;Bombons;Barrita de Coco;Sorvete;
Arroz;Feijão;Feijão em Lata;Grão de Bico;Lentilha;Macarrão;Espaguete;Gnocchi;Ravioli;Farinha;Açúcar;Sal;Muesli;Cereais;Aveia;Chia;Canela;Azeite;Óleo;Vinagre Balsâmico;Ketchup;Mostarda;Leite de Coco;Passata;Polpa de Tomate;Palmito;Picles;Mel;Marmelada;Goiabada;Doce de Leite;Doce de Figo;
Noz;Amêndoa;Castanha do Brasil;Caju;Avelã;Amendoim;Café;Café em Cápsulas;Café Descafeinado;Filtro de Café;Chá;Infusão de Camomila;Água;Água com Gás;Gelo;Suco de Laranja;Coca-Cola;Cerveja;Vinho Tinto;Espumante;
Papel Higiênico;Papel Toalha;Guardanapos;Lenços de Bolso;Papel de Alumínio;Papel para Assar;Fermento;Farinha de Rosca;Massa de Alho;Farinha de Mandioca;Limpa Inox;Limpa Piso de Madeira;Leite da Merenda;Chocolate em Pó;Farinha de Linhaça;Azeite em Spray;Cereais Frosties;Cereais Integrais;Farinha de Amêndoa;Maizena;Aveia em Flocos;Farelo de Aveia;Alho Desidratado;Massa;Cebola Desidratada;Salmão Defumado;Truta;Orégano;Louro;Cominho;Cúrcuma;Noz-moscada;Páprica;Pimenta;Maionese;Molho de Soja;Cotonetes;Filme Plástico;Água Sanitária;Limpa Vidros;Limpador Multiuso;Bife de Frango;Pão Rústico;Leite com Proteínas;Saquinho;Biscoito de Cachorro;Saco de Lixo;Detergente;Detergente para Roupa;Amaciante;Creme de Limpeza;Pastilhas para Louça;Vinagre de Limpeza;Gel Sanitário;Abrilhantador;Esponja;Xampu;Condicionador;Sabonete;Sabonete Líquido;Gel de Banho;Desodorante;Protetor Solar;Pasta de Dentes;Escova de Dentes;Fio Dentário;Caderno`.split(/;\s*/);
test('o que se compra muito não repete desenho', () => {
  const dono = {}, vistos = new Map();
  for (const n of DISTINTOS) { const k = iconeDaLista(n); assert.equal(dono[k], undefined, `${n} repete o desenho de ${dono[k]} (${k})`); dono[k] = n; }
  for (const [k, [, corpo]] of Object.entries(SVG)) { assert.equal(vistos.get(corpo), undefined, `${k} é igual a ${vistos.get(corpo)}`); vistos.set(corpo, k); }
});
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
