// Correções de 2026-12-26: câmera que ficava ligada, "cereais" que somava pão, envio ao servidor num sítio só.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { familiaSkuIds, total_gasto } from '../src/queries.js';
import { lerCodigoBarras } from '../../frontend/src/leitorCodigo.js';

function camera() {
  const faixa = { ligada: true, stop() { this.ligada = false; } };
  let abrir; const aberta = new Promise((r) => { abrir = () => r({ getTracks: () => [faixa], getVideoTracks: () => [faixa] }); });
  const pedidos = { n: 0 };
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { mediaDevices: { getUserMedia: () => { pedidos.n += 1; return aberta; } } } });
  globalThis.window = { BarcodeDetector: class { static async getSupportedFormats() { return ['ean_13']; } async detect() { return []; } } };
  globalThis.requestAnimationFrame = () => 1; globalThis.cancelAnimationFrame = () => {};
  return { faixa, abrir, pedidos, video: { readyState: 0, play: async () => {} } };
}

test('sair antes de a câmera abrir: ela desliga-se assim que abre, sem mostrar erro', async () => {
  const c = camera(); const saiu = new AbortController(); let erro = 0;
  const p = lerCodigoBarras(c.video, () => {}, () => { erro += 1; }, { sinal: saiu.signal });
  saiu.abort(); c.abrir(); await p;
  assert.equal(c.faixa.ligada, false); assert.equal(erro, 0); assert.equal(c.video.srcObject, undefined);
});

test('sair com a câmera aberta desliga-a; quem já saiu nem a pede', async () => {
  const c = camera(); const saiu = new AbortController(); c.abrir();
  await lerCodigoBarras(c.video, () => {}, null, { sinal: saiu.signal });
  assert.equal(c.faixa.ligada, true); saiu.abort(); assert.equal(c.faixa.ligada, false);
  const n = c.pedidos.n; await lerCodigoBarras(c.video, () => {}, null, { sinal: saiu.signal }); assert.equal(c.pedidos.n, n);
});

const SKUS = [
  { id: 1, nome_canonico: 'Pão de Forma', grupo: 'padaria' }, { id: 2, nome_canonico: 'Cereais Frosties', grupo: 'mercearia' },
  { id: 3, nome_canonico: 'Flocos de Aveia Finos', grupo: 'mercearia' }, { id: 4, nome_canonico: 'Creme Barrar Aveia Cacau', grupo: 'doces' },
  { id: 5, nome_canonico: 'Bolacha Digestive de Aveia', grupo: 'doces' }, { id: 6, nome_canonico: 'Arroz Agulha', grupo: 'mercearia' },
  { id: 7, nome_canonico: 'Banana', grupo: 'frutas' }, { id: 8, nome_canonico: 'Batata', grupo: 'frutas' },
];
const pedidos = [];
const db = { async query(sql, p = []) {
  if (/FROM sku_normalizado WHERE grupo = \?/.test(sql)) return [SKUS.filter((s) => s.grupo === p[0])];
  pedidos.push({ sql, p }); return [[{ total: 0, n_itens: 0 }]];
} };

test('"cereais" são cereais: nem pão, nem bolacha com aveia', async () => {
  assert.deepEqual(await familiaSkuIds(db, 'cereais_pa'), [2, 3]);
  assert.deepEqual(await familiaSkuIds(db, 'fruta'), [7]);
  assert.deepEqual(await familiaSkuIds(db, 'vegetal'), [8]);
  for (const alvo of ['cereais', 'Cereal', 'cereais matinais']) {
    await total_gasto(db, { alvo }); const u = pedidos.at(-1);
    assert.match(u.sql, /i\.sku_id IN \(\?,\?\)/); assert.deepEqual(u.p.slice(2), [2, 3]);
  }
  await total_gasto(db, { alvo: 'padaria' }); assert.deepEqual(pedidos.at(-1).p.slice(2), ['padaria']);
});

test('publicar e voltar atrás usam o mesmo envio, que protege o que é gerado no servidor', () => {
  const ler = (f) => readFileSync(new URL(`../../scripts/${f}`, import.meta.url), 'utf8');
  for (const f of ['deploy.sh', 'rollback.sh']) { assert.match(ler(f), /source scripts\/_enviar\.sh/); assert.doesNotMatch(ler(f), /rsync -a/); }
  for (const x of [':- .gitignore', 'fretes_gratis.json', '.lidlplus_token', "'.env'", '/backend/uploads', '/frontend/dist']) assert.ok(ler('_enviar.sh').includes(x), x);
});
