// Preparação da foto no telefone: QR fiscal (partilhado com o servidor) e localização do talão.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lerQrFiscal, aplicarQr, mesmoDocumento, acharTalao, lojaPeloNif } from '../src/normaliza/qrFiscal.js';
import { localizarTalao } from '../../frontend/src/v2/talaoRecorte.js';

const QR = 'A:500000000*B:999999990*C:PT*D:FS*E:N*F:20261214*G:FS 0420/0199*H:ABCD1234-199*I1:PT*N:2.52*O:24.78*Q:abcd*R:1234';
test('QR fiscal: campos exatos; o que não é compra ou vem estragado → null', () => {
  const q = lerQrFiscal(QR);
  assert.deepEqual([q.nif, q.dia, q.numero, q.atcud, q.total], ['500000000', '2026-12-14', 'FS 0420/0199', 'ABCD1234-199', 24.78]);
  assert.equal(lerQrFiscal(QR.replace('H:ABCD1234-199', 'H:0')).atcud, null);
  for (const mau of [null, '', 'https://exemplo.pt', QR.replace('D:FS', 'D:NC'), QR.replace('20261214', '20261340'), QR.replace('O:24.78', 'O:'), QR.replace('A:500000000', 'A:5')]) assert.equal(lerQrFiscal(mau), null);
});

test('QR sobre a leitura: dia/nº/NIF ganham, total pago fica, outro papel não mexe', () => {
  const q = lerQrFiscal(QR);
  // depósito devolvido: pagou-se menos do que a fatura
  const a = aplicarQr({ loja: { cadeia: 'Lidl' }, data_compra: '2023-12-14T18:02:00', numero_fatura: 'x', total_impresso: 24.78 }, q);
  assert.deepEqual([a.usado, a.dados.data_compra, a.dados.numero_fatura, a.dados.loja], [true, '2026-12-14T18:02:00', 'FS 0420/0199', { cadeia: 'Lidl', nif: '500000000' }]);
  assert.equal(aplicarQr({ data_compra: '2026-12-14', total_impresso: 24.58 }, q).dados.total_impresso, 24.58);
  assert.deepEqual(aplicarQr({ data_compra: null, total_impresso: null }, q).dados.total_impresso, 24.78);
  assert.equal(aplicarQr({ data_compra: '2026-12-10', total_impresso: 5 }, q).usado, false);
  assert.equal(aplicarQr({ total_impresso: 5 }, null).usado, false);
});

test('mesmo documento: código único manda; sem ele, o nº', () => {
  const q = lerQrFiscal(QR);
  assert.equal(mesmoDocumento(q, { atcud: 'abcd1234-199', numero_fatura: 'outro' }), true);
  assert.equal(mesmoDocumento(q, { atcud: 'ABCD1234-200', numero_fatura: 'FS 0420/0199' }), false);
  assert.equal(mesmoDocumento(q, { atcud: null, numero_fatura: 'FS0420/0199' }), true);
  assert.equal(mesmoDocumento(q, { atcud: null, numero_fatura: null }), false);
  // série mal lida pela IA: vale o nº sequencial, só com o total igual
  assert.equal(mesmoDocumento(q, { atcud: null, numero_fatura: 'FS O42O/0199', total_impresso: '24.78' }), true);
  assert.equal(mesmoDocumento(q, { atcud: null, numero_fatura: 'FS O42O/0199', total_impresso: '9.10' }), false);
  assert.equal(mesmoDocumento(q, { atcud: null, numero_fatura: 'FS O42O/0200', total_impresso: '24.78' }), false);
});

test('talão repetido: a mesma procura no telefone e no servidor', () => {
  const q = lerQrFiscal(QR);
  const g = (x) => ({ id: 1, loja: 'Lidl', nif: 'PT500000000', data: '2026-12-14', numero_fatura: 'FS 0420/0199', atcud: null, total: '24.78', ...x });
  assert.equal(acharTalao(q, [g({ id: 9, numero_fatura: 'FS 0420/0200' }), g()]).id, 1);
  assert.equal(acharTalao(q, [g({ nif: '500000001' })]), null);               // outra loja
  assert.equal(acharTalao(q, [g({ data: '2026-12-13' })]), null);             // o nº recomeça noutro dia
  assert.equal(acharTalao(q, [g({ data: '2026-12-13', atcud: 'ABCD1234-199' })]).id, 1); // dia mal lido, código igual
  assert.equal(acharTalao(null, [g()]), null);
  assert.equal(acharTalao(q, null), null);
  assert.equal(lojaPeloNif('500000000', [g({ loja: 'LIDL X' }), g(), g()]), 'Lidl');
  assert.equal(lojaPeloNif('599999999', [g()]), null);
});

// foto com fundo liso e um papel com linhas de texto (traços escuros com intervalos)
function foto(w, h, fundo, [x0, y0, x1, y1], { texto = true } = {}) {
  const a = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const p = x >= x0 && x < x1 && y >= y0 && y < y1;
    const t = p && texto && (y - y0) % 8 < 3 && x > x0 + 8 && x < x1 - 8 && x % 5 < 3;
    a.set(t ? [60, 60, 60, 255] : p ? [235, 233, 228, 255] : fundo, (y * w + x) * 4);
  }
  return a;
}
test('recorte: só os lados, com o papel todo dentro; na dúvida não corta', () => {
  const W = 480, H = 640, mesa = [90, 70, 50, 255];
  const r = localizarTalao(foto(W, H, mesa, [170, 60, 320, 560]), W, H);
  assert.ok(r.x * W <= 170 && (r.x + r.w) * W >= 320 && r.w < 0.5, JSON.stringify(r));
  assert.equal(r.tocaFundo, false);
  assert.equal(localizarTalao(foto(W, H, mesa, [170, 60, 320, H]), W, H).tocaFundo, true);
  const a4 = localizarTalao(foto(W, H, mesa, [30, 0, 450, 640]), W, H); // folha que enche a foto
  assert.deepEqual([a4.x, a4.w], [0, 1]);
  assert.equal(localizarTalao(foto(W, H, mesa, [170, 60, 320, 560], { texto: false }), W, H), null);
  assert.equal(localizarTalao(new Uint8ClampedArray(0), 0, 0), null);
});
