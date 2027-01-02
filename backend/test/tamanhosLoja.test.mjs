import test from 'node:test';
import assert from 'node:assert/strict';
import { calcularPpb } from '../src/normaliza/ppb.js';
import { TODOS } from '../src/normaliza/tamanhosLoja.js';
const l = (o) => calcularPpb({ quantidade: 1, precos_com_iva: 1, unidade_base: 'kg', formato_valor: 1, nome_canonico: '', cadeia: 'Lidl', ...o });
test('tamanho que o talão não imprime vem da tabela da loja', () => {
  assert.equal(l({ descricao_original: 'METADES DE NOZ', preco_liquido: 5.98, quantidade: 2 }).ppb, 14.95);
  assert.equal(l({ descricao_original: 'LEITE MAGRO', preco_liquido: 25.8, quantidade: 30, unidade_base: 'L', formato_valor: 0.2 }).ppb, 0.86);
  assert.equal(l({ descricao_original: 'OVOSM GALINHAS CRIADAS SOLO', preco_liquido: 5.75, unidade_base: 'un', nome_canonico: 'Ovos Classe M' }).ppb, 0.2396);
});
test('preço fora da faixa, outra loja ou "não se sabe" → sem €/base', () => {
  assert.deepEqual(l({ descricao_original: 'NATAS PARA CULINARIA', preco_liquido: 1.99, unidade_base: 'L' }), { ppb: null, pesoEmFalta: 1 });
  assert.equal(l({ descricao_original: 'METADES DE NOZ', preco_liquido: 2.99, cadeia: 'Aldi' }).ppb, null);
  assert.equal(l({ descricao_original: 'FEIJAO PRETO COZIDO', preco_liquido: 1.15, formato_valor: 0.26 }).ppb, null);
});
test('o peso impresso e o código de barras mandam na tabela', () => {
  assert.equal(l({ descricao_original: 'AMENDOAS', preco_liquido: 2, linha_peso: '0,160 kg x 12,50 EUR/kg' }).ppb, 12.5);
  assert.equal(l({ descricao_original: 'AMENDOAS', preco_liquido: 2, conteudo_valor: 0.25, conteudo_unidade: 'kg' }).ppb, 8);
});
test('cada linha da tabela tem fonte, unidade e faixa', () => {
  for (const e of TODOS) if (e.valor != null) assert.ok(e.valor > 0 && ['kg', 'L', 'un'].includes(e.unidade) && e.min < e.max && e.fonte);
});

test('o mesmo nome impresso, dois produtos: o preço separa o feijão cru do cozido no Mercadona', async () => {
  const { nomePeloPreco } = await import('../src/normaliza/tamanhosLoja.js');
  const n = (cadeia, descricao, precoEmbalagem) => nomePeloPreco({ cadeia, descricao, precoEmbalagem });
  assert.equal(n('Mercadona', 'FEIJÃO PRETO', 0.85), 'FEIJAO PRETO COZIDO');
  assert.equal(n('Mercadona', 'FEIJÃO PRETO', 1.9), null);
  assert.equal(n('Continente', 'FEIJAO PRETO', 0.85), null);
});
