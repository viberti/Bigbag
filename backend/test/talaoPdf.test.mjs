// Talões em PDF lidos por regras, sem IA. Dados INVENTADOS com o desenho real de cada cadeia (repo público).
import test from 'node:test';
import assert from 'node:assert/strict';
import { lerTalaoPdf, ehTaxaOuSaco } from '../src/ingest/talaoPdf.js';
import { linhasPorPosicao } from '../src/ingest/pdf.js';
import { distribuirDesconto, validarLinhas } from '../src/ingest/reconcile.js';

const ler = (t) => { let porque = null; const d = lerTalaoPdf(t.trim().split('\n'), { aviso: (m) => { porque = m; } }); return { d, porque }; };
const fecha = (d) => { const r = distribuirDesconto(d.itens, { descontoGlobal: d.desconto_global, totalImpresso: d.total_impresso, iva: d.iva });
  assert.ok(r.extracaoBate); assert.equal(validarLinhas(d.itens).length, 0); return r.itens.map((i) => i.preco_liquido); };

const PD = `
LISBOA
Tel.: 210000000
Pingo Doce -   Distribuição Alimentar,   S.A.
Registo C.R.C. Lisboa-Matrícula/NIPC:   500829993
Artigos
MERCEARIA + PET   FOOD
E   PANETT CLASSICO 1KG   7,99
Poupança   Imediata   (1,50)
E   FIAMBRE P EXTRA 120G   2 X 2,69   5,38
PADARIA/PASTELARIA
C   PÃO BICOS DE PATO   16,000 X 0,15   2,40
FRUTAS E VEGETAIS
C   MACA GALA KG   0,440 X 1,99   0,88
E   SACO PLASTICO RECICL   0,10
Resumo
TOTAL   16,75
TOTAL   POUPANÇA   (1,50)
TOTAL A PAGAR   15,25
Pagamentos
TOTAL   PAGO   15,25
Multibanco   10,25
Saldo EDP   5,00
Resumo   IVA
Taxa   Valor s/IVA   Valor IVA   Valor   c/IVA
C   6%   3,09   0,19   3,28
E   23%   9,73   2,24   11,97
059561 2026-01-05 16:45 0767 0067   0651
Fatura Simplificada   FS 00000000000000001/000123
1ª   Via Original   Data de emissão:05/01/2026
N.   Contribuinte:   ---------
ATCUD:ABCD1234-000123`;

test('Pingo Doce: poupança, unidades, peças, peso, saco e cabeçalho', () => {
  const { d } = ler(PD);
  assert.deepEqual(d.loja, { cadeia: 'Pingo Doce', nome: 'Pingo Doce', nif: '500829993', localizacao: 'LISBOA' });
  assert.equal(d.data_compra, '2026-01-05T16:45:00'); assert.equal(d.numero_fatura, 'FS 00000000000000001/000123'); assert.equal(d.atcud, 'ABCD1234-000123');
  assert.equal(d.forma_pagamento, 'cartao'); assert.equal(d.nif_comprador, null); assert.equal(d.desconto_global, 0);
  assert.deepEqual(d.itens.map((i) => i.descricao_original), ['PANETT CLASSICO 1KG', 'FIAMBRE P EXTRA 120G', 'PÃO BICOS DE PATO', 'MACA GALA', 'SACO PLASTICO RECICL']);
  assert.deepEqual(d.itens.map((i) => i.quantidade), [1, 2, 16, 1, 1]);
  assert.equal(d.itens[3].linha_peso, '0,44 kg x 1,99 EUR/kg'); assert.equal(d.itens[2].linha_peso, undefined);
  assert.deepEqual(d.itens.map((i) => i.taxa_iva), [0.23, 0.23, 0.06, 0.06, 0.23]);
  assert.deepEqual(d.itens.map((i) => i.is_non_product), [false, false, false, false, true]);
  assert.deepEqual(fecha(d), [6.49, 5.38, 2.4, 0.88, 0.1]); // a promoção baixa o preço do panetone, não a nota
});

test('Pingo Doce: saldo usado é desconto da nota; letras trocadas do PDF repostas', () => {
  const { d } = ler(PD.replace('Resumo\n', 'Descontos Extra\nSaldo Pingo Doce   (3,00)\nResumo\n').replace('POUPANÇA   (1,50)', 'POUPANÇA   (4,50)')
    .replace(/A PAGAR   15,25/, 'A PAGAR   12,25').replace('PÃO BICOS', 'PĂO BICOS'));
  assert.equal(d.desconto_global, 3); assert.equal(d.itens[2].descricao_original, 'PÃO BICOS DE PATO'); fecha(d);
});

test('à mínima dúvida vai para a IA', () => {
  const casos = {
    'linha que não conhece': PD.replace('Resumo\n', 'Preço reduzido hoje\nResumo\n'),
    'linha com preço negativo': PD.replace('Resumo\n', 'E   ANULADO   -1,00\nResumo\n'),
    'falta um produto': PD.replace(/C   PÃO.*\n/, ''),
    'código de IVA trocado': PD.replace('C   MACA', 'E   MACA'),
    'conta da linha não bate': PD.replace('2 X 2,69', '2 X 2,99'),
    'poupança que falta': PD.replace(/Poupança   Imediata.*\n/, ''),
    'saco por classificar': PD.replace('SACO PLASTICO RECICL', 'SACO GRANDE'),
    'sem hora': PD.replace('16:45', ''),
    'sem nº do documento': PD.replace(/Fatura Simplificada.*\n/, ''),
    'cortado a meio': PD.slice(0, PD.indexOf('Resumo')),
  };
  for (const [nome, t] of Object.entries(casos)) { const { d, porque } = ler(t); assert.equal(d, null, nome); assert.ok(porque, nome); }
  assert.equal(ler('LIDL\nPão 1,00\nTOTAL 1,00').d, null);
  assert.equal(lerTalaoPdf([]), null); assert.equal(lerTalaoPdf(null), null);
});

const CO = `
Continente Teste
CONTINENTE HIPERMERCADOS S.A.
Rua Exemplo, n 1 1000-001 LISBOA
NIF:   PT501591109|C.S:68.500.000,00|EUR Produtor:Emb.
Fatura Original
Nro:FT ABC001/000009 06/01/2026 09:57
Cliente: Fulano
NIF: PT999999990
Morada: Rua Exemplo
IVA   DESCRICAO   VALOR
Laticinios/Beb. Veg.:
(A)   LEITE UHT M/GOR ROSCA SLIM CONT
18 X 0,86   15,48
(A) IOG NATURAL 900G   4,79
POUPANCA   0,91
Charcutaria&Queijos:
(A)   QJ ST AGUR KG   2,41
Aprox. fim prazo validade
Padaria:
(C)   CROISSANT FOLHADO UN
3 X 0,75   2,25
SUBTOTAL   24,93
Desconto Cartao Utilizado   7,93
TOTAL A PAGAR   17,00
Cartao Cliente   0,50
Cartao Credito   16,50
Total de descontos e poupancas   0,91
%IVA   Total Liq.   IVA   Total
(A)   6,00%   14,00   0,84   14,84
(C)   23,00%   1,76   0,40   2,16
ATCUD:JABCDEF2-000009`;

test('Continente: quantidade na linha de baixo, poupança informativa, fim de validade, desconto do cartão', () => {
  const { d } = ler(CO);
  assert.deepEqual(d.itens.map((i) => [i.descricao_original, i.quantidade, i.valor]), [['LEITE UHT M/GOR ROSCA SLIM CONT', 18, 15.48], ['IOG NATURAL 900G', 1, 4.79], ['QJ ST AGUR', 1, 2.41], ['CROISSANT FOLHADO', 3, 2.25]]);
  assert.deepEqual(d.itens.map((i) => i.is_clearance), [false, false, true, false]);
  assert.equal(d.desconto_global, 7.93); assert.equal(d.nif_comprador, '999999990'); assert.equal(d.loja.nif, '501591109');
  assert.equal(d.data_compra, '2026-01-06T09:57:00');
  assert.deepEqual(fecha(d), [15.48, 4.79, 2.41, 2.25]);
  const s = ler(CO.replace('Fatura Original', 'Fatura Simplificada Original').replace('Nro:FT ABC001/000009 06/01/2026 09:57\nCliente: Fulano\nNIF: PT999999990\nMorada: Rua Exemplo', 'Nro:FS ABC001/000009 06/01/2026 09:57 | NIF:PT999999990')).d;
  assert.equal(s.numero_fatura, 'FS ABC001/000009'); assert.equal(s.nif_comprador, '999999990');
  assert.equal(ler(CO.replace('18 X 0,86   15,48\n', '')).d, null);
});

test('Continente até 2024: outra empresa, NIF em linha própria, peso, vale de doação e saldo ganho', () => {
  const { d } = ler(`
CBD Teste
Modelo Continente Hipermercados SA
Rua Exemplo, 5 1000-001 Lisboa
NIF: PT502011475
Fatura Simplificada Original
Nro: FS ABC008/000012 13/12/2024 15:44
NIF: PT999999990
IVA DESCRICAO VALOR
Mercearia Doce:
(C) BOLACHA TESTE 200G 0,65
ACUMULA EM CARTAO 0,16
L3P2 BOLACHA TESTE 0,25
Frutas e Legumes:
(A) MANGA PALMER AVIAO
0,400 X 3,99 1,60
Brand Marketing:
IS VALE BANCO ALIMENTAR 1 EURO 1,00
Nao sujeito ou nao tributado
TOTAL A PAGAR 3,25
Cartao Credito 3,25
%IVA Total Liq. IVA Total
IS 1,00 0,00 1,00
(A) 6,00% 1,51 0,09 1,60
(C) 23,00% 0,53 0,12 0,65
Total de descontos e poupancas 0,25
ATCUD:JABCDEF2-000012`);
  assert.equal(d.loja.nif, '502011475'); assert.equal(d.nif_comprador, '999999990');
  assert.deepEqual(d.itens.map((i) => [i.valor, i.peso_kg, i.is_non_product]), [[0.65, null, false], [1.6, 0.4, false], [1, null, true]]);
  assert.deepEqual(fecha(d), [0.65, 1.6, 1]);
});

const ME = `
**** 2ª VIA ****
AV EXEMPLO, 5
LISBOA
TELEFONE: 210000000
IRMÃDONA SUPERMERCADOS, UNIPESSOAL, LDA.
NIF: 514038942
Descrição   P. Unit   Valor (€)
3   HAMBÚRGUER DA VAZIA   4,00   12,00 B
1   + PROTEÍNAS NATURAL   1,65 B
1   CREAM CRACKER   0,70 D
1   24 OVOS FRESCOS   5,75 B
1   LARANJA
0,566 kg   1,85 €/kg   1,05 B
TOTAL   21,15
CARTÃO BANCÁRIO   21,15
Taxa   Valor s/IVA   Valor IVA   Valor c/IVA
B   6%   19,29   1,16   20,45
D   23%   0,57   0,13   0,70
FS 70060142026001/000001
Data de emissão: 07-01-2026 10:13
NIF: CONSUMIDOR FINAL
ATCUD: J6J39C7F-000001`;

test('Mercadona: preço unitário, peso na linha de baixo, ovos à unidade', () => {
  const { d } = ler(ME);
  assert.deepEqual(d.itens.map((i) => [i.descricao_original, i.quantidade]), [['HAMBÚRGUER DA VAZIA', 3], ['+ PROTEÍNAS NATURAL', 1], ['CREAM CRACKER', 1], ['OVOS FRESCOS', 24], ['LARANJA', 1]]);
  assert.equal(d.itens[4].linha_peso, '0,566 kg x 1,85 EUR/kg');
  assert.deepEqual(d.loja, { cadeia: 'Mercadona', nome: 'Mercadona', nif: '514038942', localizacao: 'AV EXEMPLO, 5 LISBOA' });
  assert.equal(d.data_compra, '2026-01-07T10:13:00'); assert.equal(d.numero_fatura, 'FS 70060142026001/000001'); assert.equal(d.nif_comprador, null);
  fecha(d);
  assert.equal(ler(ME.replace('3   HAMB', '2   HAMB')).d, null);
});

test('saco da caixa e depósito não são produtos; saco do lixo é; dúvida não se adivinha', () => {
  for (const n of ['SACO PLASTICO', 'SACO PAPEL RE CNT', 'SACO REUTILIZAV', 'VALOR DE DEPOSITO', 'DEPÓSITO']) assert.equal(ehTaxaOuSaco(n), true, n);
  for (const n of ['SACOS LIXO CONTINENTE 100L 10UN', 'SACOS DOGGYBAG', 'MAÇÃ KIDS SACO 1 KG', 'LEITE']) assert.equal(ehTaxaOuSaco(n), false, n);
  assert.equal(ehTaxaOuSaco('SACO GRANDE'), null);
});

test('linhas do PDF pela posição: junta à mesma altura, separa colunas, ignora a ordem dos pedaços', () => {
  const p = (x, y, width, str) => ({ str, width, transform: [1, 0, 0, 1, x, y] });
  assert.deepEqual(linhasPorPosicao([p(100, 50.5, 20, '1,99'), p(10, 50, 20, 'PÃ'), p(30.2, 50, 8, 'O'), p(10, 62, 30, 'Artigos'), p(5, 50, 1, ' ')]), ['Artigos', 'PÃO 1,99']);
});
