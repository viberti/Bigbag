// Regressões achadas na revisão de código de 2026-12-15.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { distribuirDesconto, problemasLeitura } from '../src/ingest/reconcile.js';
import { compraDistintaNoDia } from '../src/ingest/persist.js';
import { religarItens } from '../src/ingest/reprocess.js';
import { casaNomeLista, reconciliarListaComFatura } from '../src/ingest/reconciliarLista.js';
import { extrairFormato, precoPorBase } from '../src/normaliza/formato.js';
import { expandirAlvo, likesPalavra } from '../src/queries.js';
import { autoCorrigirOutliers } from '../src/normaliza/autoCorrige.js';
import { mergeNomesIdenticos } from '../src/normaliza/matcher.js';
import { precoPecaImpresso } from '../src/normaliza/ppb.js';
import { ipPublico, validarUrl } from '../src/redeSegura.js';
import { enfileirar, aplicar } from '../../frontend/src/lista/estado.js';

test('total ilegível não é "bate certo" e nunca ganha a uma leitura com total', () => {
  const itens = [{ valor: 2 }, { valor: 3 }];
  const sem = distribuirDesconto(itens, { totalImpresso: null });
  assert.equal(sem.extracaoBate, false);
  assert.equal(sem.totalReconciliado, 5);
  const com = distribuirDesconto(itens, { totalImpresso: 6 });
  assert.ok(problemasLeitura(com, []) < problemasLeitura(sem, []));
  assert.equal(distribuirDesconto(itens, { totalImpresso: 5 }).extracaoBate, true);
});

test('dedup no mesmo dia: só nº diferente E horas afastadas provam outra compra', () => {
  const a = { numero: 'FS 1/100', instante: '2026-10-09T10:10:00' };
  assert.equal(compraDistintaNoDia(a, { numero_fatura: 'FS 1/180', instante: '2026-10-09T18:30:00' }), true);
  // nº lido de forma diferente no mesmo talão (casos reais): mesma hora → duplicado
  assert.equal(compraDistintaNoDia(a, { numero_fatura: '7006 012 770122', instante: '2026-10-09T10:10:03' }), false);
  assert.equal(compraDistintaNoDia(a, { numero_fatura: 'FS 1/100', instante: '2026-10-09T18:30:00' }), false);
  assert.equal(compraDistintaNoDia(a, { numero_fatura: null, instante: '2026-10-09T18:30:00' }), false);
  // hora não lida (meia-noite) não prova nada
  assert.equal(compraDistintaNoDia(a, { numero_fatura: 'X', instante: '2026-10-09T00:00:00' }), false);
});

test('reprocesso religa as fichas ao item certo', () => {
  const antigos = [{ id: 1, descricao_original: 'LEITE MG', ean: null, preco_liquido: '0.90' }, { id: 2, descricao_original: 'CEBOLA R0XA', ean: null, preco_liquido: '1.20' }, { id: 3, descricao_original: 'X', ean: '560', preco_liquido: '3.00' }];
  const novos = [{ id: 11, descricao_original: 'Leite MG', ean: null, preco_liquido: 0.9 }, { id: 12, descricao_original: 'CEBOLA ROXA', ean: null, preco_liquido: 1.2 }, { id: 13, descricao_original: 'Y', ean: '560', preco_liquido: 3 }];
  assert.deepEqual([...religarItens(antigos, novos)], [[1, 11], [2, 12], [3, 13]]);
  assert.equal(religarItens([antigos[1]], novos).size, 0); // nº de linhas mudou e o texto não bate → não adivinha
});

test('lista: o ingrediente/sabor não risca o produto', () => {
  assert.equal(casaNomeLista('Leite', ['Chocolate de Leite']), false);
  assert.equal(casaNomeLista('Tomate', ['Molho de Tomate']), false);
  assert.equal(casaNomeLista('Azeite', ['Atum em Azeite']), false);
  assert.equal(casaNomeLista('Pescada', ['Filetes de Pescada']), true);
  assert.equal(casaNomeLista('Ovos', ['Ovos de Galinha']), true);
  assert.equal(casaNomeLista('Queijo de cabra', ['Queijo de Cabra Curado']), true);
});

test('lista: a linha crua abreviada não contorna a regra; a marca pedida continua a riscar', async () => {
  const correr = async (nome, p) => {
    const pool = { async query(sql) { return sql.includes('FROM lista_item') ? [[{ id: 1, nome }]] : sql.startsWith('UPDATE') ? [{}] : [[p]]; } };
    return (await reconciliarListaComFatura(pool, 9)).comprados.length;
  };
  assert.equal(await correr('Leite', { d: 'CHOC LEITE 100G', c: 'Chocolate de Leite', ns: null }), 0);
  assert.equal(await correr('Nutella', { d: 'NUTELLA 400G', c: 'Creme de Avelã', ns: null }), 1);
  assert.equal(await correr('Leite', { d: 'LEITE MG 1L', c: null, ns: null }), 1);
});

test('€/un: 2 embalagens de 12 são 24 unidades; contagem lida como quantidade não duplica', () => {
  const f = extrairFormato('OVO M SOLO PD 12UN');
  assert.equal(precoPorBase({ preco_liquido: 6.18, quantidade: 2 }, f, 'un'), 0.2575);
  assert.equal(precoPorBase({ preco_liquido: 3.09, quantidade: 1 }, f, 'un'), 0.2575);
  assert.equal(precoPorBase({ preco_liquido: 3.09, quantidade: 12 }, f, 'un'), 0.2575);
});

test('pão à peça impresso como peso: o preço é o da peça', () => {
  const pao = { linha_peso: '15 kg x 0,15 EUR/kg', preco_liquido: '2.25', unidade_base: 'un' };
  assert.equal(precoPecaImpresso(pao), 0.15);
  assert.equal(precoPecaImpresso({ ...pao, unidade_base: 'kg' }), null);
  assert.equal(precoPecaImpresso({ ...pao, preco_liquido: '3.00' }), null); // a conta não bate
  assert.equal(precoPecaImpresso({ ...pao, linha_peso: '1,250 kg x 0,15 EUR/kg' }), null);
});

test('gastos: "gin" não apanha "original"; "sem álcool" não é bebida alcoólica', () => {
  assert.deepEqual(likesPalavra('gin'), ['% gin %', '% gins %', '% gines %']);
  assert.deepEqual(expandirAlvo('cerveja sem álcool'), ['cerveja sem álcool']);
  assert.deepEqual(expandirAlvo('gel'), ['gel']);
  assert.ok(expandirAlvo('bebidas alcoólicas').includes('vinho'));
});

test('correção automática não toca em €/kg impresso', async () => {
  let sql = '';
  await autoCorrigirOutliers({ async query(q) { sql = q; return [[]]; } });
  assert.match(sql, /linha_peso/);
});

test('fusão automática move fichas e nomes e recalcula €/base quando a unidade muda', async () => {
  const feito = [];
  const db = { async query(q, p) {
    feito.push(q);
    if (q.startsWith('SELECT s.id, s.nome_canonico')) return [[{ id: 1, nome_canonico: 'Arroz', unidade_base: 'kg', n: 5 }, { id: 2, nome_canonico: 'arroz', unidade_base: 'un', n: 1 }]];
    if (q.startsWith('SELECT 1')) return [[]];
    if (q.startsWith('SELECT DISTINCT unidade_base')) return [[{ unidade_base: 'kg' }, { unidade_base: 'un' }]];
    return q.startsWith('SELECT') ? [[]] : [{ affectedRows: 1 }, p];
  } };
  assert.deepEqual(await mergeNomesIdenticos(db), { grupos: 1, removidos: 1 });
  for (const t of ['item', 'sku_alias', 'produto_nome', 'produto_ean', 'produto_generico']) assert.ok(feito.some((q) => q.startsWith(`UPDATE ${t} SET sku_id`)), t);
  assert.ok(feito.some((q) => q.includes('WHERE i.sku_id = ?')));
});

test('importar receita só abre endereços públicos', () => {
  for (const ip of ['127.0.0.1', '10.1.2.3', '169.254.169.254', '192.168.1.1', '172.20.0.1', '0.0.0.0', '::1', 'fd00::1', 'fe80::1', '::ffff:127.0.0.1', '2002:7f00:1::']) assert.equal(ipPublico(ip), false, ip);
  for (const ip of ['89.58.29.220', '1.1.1.1', '2a00:1450:4003::1']) assert.equal(ipPublico(ip), true, ip);
  assert.throws(() => validarUrl('http://2130706433/')); // 127.0.0.1 em decimal
  assert.throws(() => validarUrl('http://[::1]/'));
  assert.throws(() => validarUrl('http://exemplo.com:6333/'));
  assert.equal(validarUrl('https://www.panelinha.com.br/receita/x').hostname, 'www.panelinha.com.br');
});

test('fila: toques feitos enquanto a 1.ª operação viaja não se perdem', () => {
  let f = enfileirar([], { op: 'inc', id: 1, inc: 1 });
  f = enfileirar(f, { op: 'inc', id: 1, inc: 1 }, true);
  assert.deepEqual(f, [{ op: 'inc', id: 1, inc: 1 }, { op: 'inc', id: 1, inc: 1 }]);
  assert.deepEqual(f.slice(1), [{ op: 'inc', id: 1, inc: 1 }]); // o servidor respondeu → sai só a 1.ª
  f = enfileirar([{ op: 'marcar', id: 1, marcado: true }], { op: 'marcar', id: 1, marcado: false }, true);
  assert.equal(f.length, 2);
});

test('fila: apagar um item cujo envio já vai a caminho apaga-o no servidor', () => {
  const add = { op: 'add', tmp: 'tmp1', nome: 'Sal' };
  assert.deepEqual(enfileirar([add], { op: 'remover', id: 'tmp1' }, true), [add, { op: 'remover', id: 'tmp1' }]);
  assert.deepEqual(enfileirar([add], { op: 'remover', id: 'tmp1' }, false), []); // ainda não seguiu → nunca existiu
});

test('fila: esvaziar e desfazer sem rede repõem os itens', () => {
  const antes = [{ id: 1, nome: 'Sal', estado: 'ativo' }];
  const f = enfileirar(enfileirar([], { op: 'limpar' }), { op: 'restaurar', itens: antes });
  assert.deepEqual(f.map((x) => x.op), ['limpar', 'restaurar']);
  assert.deepEqual(f.reduce((xs, op) => aplicar(xs, op), antes), antes);
});

// ── leitura rápida: saída compacta do VLM ──
test('completarItens: repõe os campos que o modelo omite e respeita os que vêm', async () => {
  const { completarItens } = await import('../src/ingest/extract.js');
  const [a, b] = completarItens([{ descricao_original: 'LEITE', valor: 0.86 }, { descricao_original: 'OVOS', valor: 5, quantidade: 2, is_clearance: true }]);
  assert.deepEqual([a.quantidade, a.desconto_direto, a.is_non_product, a.peso_kg, a.taxa_iva], [1, 0, false, null, null]);
  assert.deepEqual([b.quantidade, b.is_clearance, b.valor], [2, true, 5]);
  assert.equal(completarItens([{ descricao_original: 'X', valor: 1, quantidade: null }])[0].quantidade, 1);
});
