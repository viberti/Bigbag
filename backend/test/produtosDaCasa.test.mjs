import test from 'node:test';
import assert from 'node:assert/strict';
import { indiceDaCasa, reconhecerSemTamanho, candidatosDaCasa, reconhecerNaCasa, tamanhoDe } from '../src/normaliza/produtosDaCasa.js';

const n = (sku_id, nome_canonico, descricao) => ({ sku_id, nome_canonico, descricao });
const indice = indiceDaCasa([
  n(1, 'Amora', 'AMORA'), n(2, 'Framboesa', 'FRAMBOESA 125G'), n(3, 'Feijão Preto', 'FEIJAO PRETO CONTINENTE 500G'),
  n(4, 'Uva Branca', 'UVA BRANCA'), n(5, 'Uva Branca Sem Grainha', 'UVA BRANCA 500G'), n(6, 'Skyr de Morango', 'SKYR MORANGO'),
  n(7, 'Sal Fino', 'SAL FINO 1KG'), n(8, 'Manteiga com Sal', 'MANT C/SAL 250G'), n(9, 'Ovos', null),
]);

test('mesmo nome com outro tamanho → sem IA; tamanho muito diferente ou nome já separado → não adivinha', () => {
  assert.equal(reconhecerSemTamanho(indice, 'AMORA 125 G'), 1);
  assert.equal(reconhecerSemTamanho(indice, 'Framboesa, 150 g'), 2);
  assert.equal(reconhecerSemTamanho(indice, 'FEIJAO PRETO CONTINENTE 260G'), null);
  assert.equal(reconhecerSemTamanho(indice, 'UVA BRANCA 400G'), null);
  assert.equal(reconhecerSemTamanho(indice, '500G'), null);
  assert.deepEqual(tamanhoDe('LEITE 6X1L'), { tipo: 'v', v: 6000 });
});

test('candidatos: acha por semelhança e exclui sabor em conflito', () => {
  assert.equal(candidatosDaCasa(indice, 'MANTEIGA SAL OUTRAMARCA')[0].id, 8);
  assert.ok(!candidatosDaCasa(indice, 'SKYR BAUNILHA').some((c) => c.id === 6));
});

test('escolha: nome igual ao lido basta 1 voto; nome diferente exige os 2; "nenhum" e desacordo → novo', async () => {
  const com = (...votos) => { const f = async () => { f.n++; return votos.shift(); }; f.n = 0; return f; };
  const q = { indice, desc: 'SAL FINO ESPECIAL', nomeCanonico: 'Sal Fino Especial' };
  let e = com(7, null); assert.equal((await reconhecerNaCasa(q, { escolher: e })).sku_id, null); assert.equal(e.n, 2);
  e = com(7, 7); assert.equal((await reconhecerNaCasa(q, { escolher: e })).sku_id, 7);
  e = com(7); assert.equal((await reconhecerNaCasa({ ...q, nomeCanonico: 'Sal fino' }, { escolher: e })).sku_id, 7); assert.equal(e.n, 1);
  e = com(null); assert.equal((await reconhecerNaCasa(q, { escolher: e })).sku_id, null); assert.equal(e.n, 1);
  await assert.rejects(reconhecerNaCasa(q, { escolher: async () => { throw new Error('402'); } }));
});
