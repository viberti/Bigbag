// Talão na sua posição assim que se lê a loja/data/total, e repetido reconhecido cedo.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cabecalhoParcial } from '../src/ingest/extract.js';
import { lerFluxo } from '../src/openrouter.js';
import { mesmoTalao } from '../src/ingest/persist.js';
import { posicionarTaloes } from '../../frontend/src/v2/talaoPosicao.js';

const CAB = '{"loja":{"cadeia":"Lidl","nome":"Lidl"},"numero_fatura":"FS 1/2","data_compra":"2026-12-14T18:02:00","subtotal":5.1,"desconto_global":0,"iva":0,"total_impresso":12.34';
test('cabeçalho: só quando o total está completo', () => {
  assert.equal(cabecalhoParcial(CAB.slice(0, -1)), null); // "12.3" ainda a ser escrito
  assert.equal(cabecalhoParcial(CAB), null);
  assert.equal(cabecalhoParcial(`${CAB},"itens":[{"desc`).total_impresso, 12.34);
  assert.equal(cabecalhoParcial('```json\n' + CAB + ',').loja.cadeia, 'Lidl');
  assert.equal(cabecalhoParcial('{"itens":[],"total_impresso":3,'), null);
  assert.equal(cabecalhoParcial('{"loja":{},"total_impresso":null,').total_impresso, null);
});

async function* bytes(s, n) { const b = new TextEncoder().encode(s); for (let i = 0; i < b.length; i += n) yield b.slice(i, i + n); }
const ev = (o) => `data: ${JSON.stringify(o)}\n\n`;
test('fluxo: junta pedaços partidos (acentos incluídos), ignora comentários, devolve custo', async () => {
  const s = `: OPENROUTER PROCESSING\n\n${ev({ model: 'm', choices: [{ delta: { content: 'PÃO' } }] })}${ev({ choices: [{ delta: { content: ' ÃÇ' } }] })}${ev({ choices: [], usage: { cost: 1 } })}data: [DONE]\n\n`;
  for (const n of [1, 3, 999]) {
    const vistos = [];
    const r = await lerFluxo(bytes(s, n), (x) => { vistos.push(x); });
    assert.equal(r.choices[0].message.content, 'PÃO ÃÇ');
    assert.deepEqual([r.model, r.usage.cost, vistos], ['m', 1, ['PÃO', 'PÃO ÃÇ']]);
  }
  await assert.rejects(lerFluxo(bytes(ev({ error: { code: 502, message: 'x' } }), 5), () => {}), /502/);
});

test('repetido pelo cabeçalho: nº igual ou mesma hora; na dúvida, não', () => {
  const a = { numero_fatura: 'FS 1/2', data_compra: '2026-12-14T18:02:00' };
  assert.equal(mesmoTalao(a, { numero_fatura: 'FS 1/2', instante: null }), true);
  assert.equal(mesmoTalao(a, { numero_fatura: 'FS 1/3', instante: '2026-12-14T18:02:40' }), true);
  assert.equal(mesmoTalao(a, { numero_fatura: 'FS 1/3', instante: '2026-12-14T18:03:00' }), false);
  assert.equal(mesmoTalao({ data_compra: '2026-12-14T00:00:00' }, { instante: '2026-12-14T00:00:00' }), false);
  assert.equal(mesmoTalao({ data_compra: '2026-12-14' }, { instante: '2026-12-14' }), false);
});

test('posição na lista', () => {
  const notas = [{ id: 1, loja: 'Aldi', data: '2026-12-15', total: 1 }, { id: 2, loja: 'Lidl', data: '2026-12-01', total: 2 }];
  const j = { id: 9, estado: 'em_analise', loja_nome: 'Lidl', data_compra: '2026-12-10', total: '5.00' };
  assert.deepEqual(posicionarTaloes(notas, [j]).linhas.map((n) => n.id), [1, 'job-9', 2]);
  assert.equal(posicionarTaloes(notas, [{ id: 9, estado: 'em_analise' }]).topo.length, 1);
  // lido mas a lista ainda não chegou → continua na posição; quando chega, não aparece duas vezes
  const lido = { ...j, estado: 'pronto', fatura_id: 3 };
  assert.equal(posicionarTaloes(notas, [lido]).linhas.length, 3);
  assert.equal(posicionarTaloes([...notas, { id: 3, loja: 'Lidl', data: '2026-12-10' }], [lido]).linhas.length, 3);
  // repetido → aviso no topo, sem linha a mais; outra loja filtrada → cartão
  const rep = posicionarTaloes(notas, [{ ...lido, fatura_id: 2, duplicada: 1 }]);
  assert.deepEqual([rep.linhas.length, rep.topo.length], [2, 1]);
  assert.deepEqual([posicionarTaloes(notas, [j], 'Aldi').linhas.length, posicionarTaloes(notas, [j], 'Aldi').topo.length], [1, 1]);
});
