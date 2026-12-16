// Nomes BR ↔ PT do mesmo produto: a casa escreve "Abobrinha", o talão diz "Curgete".
import test from 'node:test';
import assert from 'node:assert/strict';
import { tokenCasa, chaveItemLista, grupoDeNome, grafiasDe } from '../src/normaliza/categoria.js';
import { casaNomeLista } from '../src/ingest/reconciliarLista.js';
import { doMesmoTipo } from '../src/normaliza/referenciaCatalogo.js';

test('matching nos dois sentidos, com plurais', () => {
  for (const [a, b] of [['curgete', 'abobrinha'], ['courgettes', 'abobrinhas'], ['brocolos', 'brocolis'], ['brocolis', 'brocolo']]) {
    assert.ok(tokenCasa(a, b), `${a}/${b}`);
    assert.ok(tokenCasa(b, a), `${b}/${a}`);
  }
  assert.ok(!tokenCasa('abobora', 'abobrinha'));
  assert.ok(!tokenCasa('brocolo', 'couve'));
});
test('secção pelo nome brasileiro', () => {
  assert.equal(grupoDeNome('Abobrinha'), 'frutas');
  assert.equal(grupoDeNome('Brócolis'), 'frutas');
  assert.equal(grupoDeNome('Brócolis congelado'), 'congelados');
});
test('lista: o mesmo produto com os dois nomes é um só item', () => {
  assert.equal(chaveItemLista('Abobrinhas'), chaveItemLista('Curgete'));
  assert.equal(chaveItemLista('Brócolis'), chaveItemLista('Brócolos'));
  assert.notEqual(chaveItemLista('Abobrinha'), chaveItemLista('Abóbora'));
});
test('o talão risca o que se escreveu em PT-BR', () => {
  assert.ok(casaNomeLista('Abobrinha', ['Curgete Verde']));
  assert.ok(casaNomeLista('Brócolis', ['Brócolos']));
  assert.ok(casaNomeLista('Curgete', ['Courgette']));
  assert.ok(!casaNomeLista('Abobrinha', ['Abóbora']));
  assert.ok(!casaNomeLista('Abobrinha', ['Sopa de Curgete']));
});
test('busca no catálogo inclui as outras grafias', () => {
  assert.ok(grafiasDe('abobrinha').includes('curgete'));
  assert.deepEqual(grafiasDe('arroz'), ['arroz']);
  assert.equal(doMesmoTipo('Abobrinha', [{ nome: 'Curgete Verde Continente' }, { nome: 'Sopa de Curgete' }]).length, 1);
});
