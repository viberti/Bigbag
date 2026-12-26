// Quarta rodada (2026-12-26): reler um talão guarda os códigos de barras; na ficha só o que o operador mudou fica 'manual'.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { religarItens, eansReligados, substituirLeitura } from '../src/ingest/reprocess.js';
import { camposMudados, comManual, ehManual, juntarNutricao } from '../src/normaliza/fichaManual.js';

const L = (id, descricao_original, ean, preco_liquido) => ({ id, descricao_original, ean, preco_liquido });
const A = '5601192102203', B = '8424465834208';

test('linhas repetidas ligam-se uma a uma; juntas na releitura, partilham', () => {
  const antigos = [L(1, 'CROISSANT', B, 1), L(2, 'CROISSANT', B, 2)];
  assert.deepEqual([...religarItens(antigos, [L(11, 'CROISSANT', null, 2), L(12, 'CROISSANT', null, 1)])], [[1, 12], [2, 11]]);
  assert.deepEqual([...religarItens(antigos, [L(11, 'CROISSANT', null, 3)])], [[1, 11], [2, 11]]);
});

test('código vindo de fora do talão vence o relido; o do papel só preenche a falta', () => {
  const antigos = [L(1, 'LEITE', A, 1)], pares = new Map([[1, 11]]);
  assert.deepEqual([...eansReligados(antigos, [L(11, 'LEITE', null, 1)], pares)], [[11, A]]);
  assert.deepEqual([...eansReligados(antigos, [L(11, 'LEITE', B, 1)], pares)], [[11, A]]);
  assert.deepEqual([...eansReligados(antigos, [L(11, 'LEITE', B, 1)], pares, [A])], []);
  assert.deepEqual([...eansReligados(antigos, [L(11, 'LEITE', null, 1)], pares, [A])], [[11, A]]);
  assert.deepEqual([...eansReligados(antigos, [L(11, 'PAO', null, 1)], new Map())], []); // linha sumiu: não adivinha
});

test('substituirLeitura repõe o código na linha nova', async () => {
  const updates = []; let id = 100;
  const conn = {
    beginTransaction() {}, commit() {}, rollback() {}, release() {},
    async query(sql, v) {
      if (/^SELECT id, descricao_original/.test(sql)) return [[L(1, 'LEITE', A, '1.00'), L(2, 'PAO', null, '2.00')]];
      if (/^SELECT extracao_json/.test(sql)) return [[{ extracao_json: { itens: [{ ean: null }] } }]];
      if (/^SELECT/.test(sql)) return [[]];
      if (/^INSERT INTO item/.test(sql.trim())) return [{ insertId: ++id }];
      if (/^UPDATE item SET ean/.test(sql)) updates.push(v);
      return [{}];
    },
  };
  await substituirLeitura({ getConnection: async () => conn }, 9, {
    dados: {}, rec: {}, needsReview: false, extracaoJson: {},
    itens: [{ descricao_original: 'PAO', preco_liquido: 2 }, { descricao_original: 'Leite', preco_liquido: 1 }],
  });
  assert.deepEqual(updates, [[A, 102]]);
});

test('ficha: guardar o formulário inteiro só marca o que mudou', () => {
  const atual = { nome: 'Leite', marca: 'Agros', quantidade: null, ingredientes: 'a\nb', nutricao: { sal: 0.1, acucares: 5 } };
  const form = { nome: 'Leite', marca: ' Mimosa ', quantidade: '', ingredientes: 'a\r\nb', nutricao: { sal: '0,1', acucares: 5, fibra: '' } };
  assert.deepEqual(camposMudados(atual, form), { marca: 'Mimosa' });
  assert.deepEqual(camposMudados(atual, { ...form, marca: 'Agros' }), {});
  assert.deepEqual(camposMudados(atual, { nutricao: { sal: '', acucares: '' } }), { nutricao: null });
  assert.deepEqual(camposMudados({ ...atual, nutricao: '{"sal":0.1}' }, { nutricao: { sal: 0.2 } }), { nutricao: { sal: 0.2 } });
  assert.deepEqual(juntarNutricao(null, { sal: '1,5', fibra: 'x' }), { sal: 1.5 });
  const f = comManual({ proveniencia: { nome: 'off' }, fontes_hash: 'h' }, ['marca']);
  assert.deepEqual(f, { proveniencia: { nome: 'off', marca: 'manual' }, fontes_hash: 'h' });
  assert.ok(ehManual(JSON.stringify(f), 'marca') && !ehManual(f, 'nome') && !ehManual(null, 'marca'));
});
