// Vários nomes num pedido: cada resposta só vale para a linha que ela própria diz ter lido.
import test from 'node:test';
import assert from 'node:assert/strict';
import { canonicalizarLote } from '../src/normaliza/canonical.js';
import { config } from '../src/config.js';
import { mesmaFamilia } from '../src/ingest/verificarNomes.js';
import { RESERVAS, modelosEmUso } from '../src/modelos.js';

const itens = [{ descricao: 'ARROZ AGULHA 1KG' }, { descricao: 'SAL FINO', marcaDetetada: 'Continente' }, { descricao: 'OLEO GIRASSOL' }];
const r = (n, descricao, nome_canonico, extra = {}) => ({ n, descricao, nome_canonico, unidade_base: 'kg', confianca: 0.9, ...extra });
const com = (resposta) => canonicalizarLote(itens, { cadeia: 'Continente', pedir: async () => (typeof resposta === 'string' ? resposta : JSON.stringify({ itens: resposta })) });

test('lote: alinha pela linha, seja qual for a ordem da resposta', async () => {
  const c = await com([r(3, 'Óleo Girassol', 'Óleo de Girassol'), r(1, 'ARROZ AGULHA 1KG', 'Arroz Agulha'), r(2, 'SAL FINO', 'Sal Fino')]);
  assert.deepEqual(c.map((x) => x.nome_canonico), ['Arroz Agulha', 'Sal Fino', 'Óleo de Girassol']);
});

test('lote: linha saltada, trocada ou sem nome → null (pergunta-se sozinha), nunca o produto do vizinho', async () => {
  const c = await com([r(1, 'ARROZ AGULHA 1KG', 'Arroz Agulha'), r(2, 'OLEO GIRASSOL', 'Óleo de Girassol'), r(3, 'OLEO GIRASSOL', '')]);
  assert.equal(c[0].nome_canonico, 'Arroz Agulha');
  assert.deepEqual(c.slice(1), [null, null]);
  assert.deepEqual(await com([]), [null, null, null]);
  await assert.rejects(com('isto não é json'));
});

test('conferência: outra família que o modelo que escolhe, com reserva e vigiada', () => {
  const { model, modelConfirma } = config.openrouter;
  assert.ok(!mesmaFamilia(model, modelConfirma));
  assert.ok(RESERVAS[modelConfirma] && mesmaFamilia(RESERVAS[modelConfirma], modelConfirma));
  assert.ok(modelosEmUso().includes(modelConfirma));
});
