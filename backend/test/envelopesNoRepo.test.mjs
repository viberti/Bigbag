// O servidor lê este ficheiro ao arrancar e, se faltar, a conferência da nutrição por família desliga-se
// sem aviso. Esteve assim: era gerado no servidor, fora do git, e cada publicação apagava-o (até 2027-01-01).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { confiancaNutricao } from '../src/normaliza/confiancaNutricao.js';

test('envelopes de nutrição estão no repo e apanham um valor improvável para a família', () => {
  const envelopes = JSON.parse(readFileSync(new URL('../data/envelopes_nutricao.json', import.meta.url), 'utf8'));
  assert.ok(Object.keys(envelopes).length >= 10);
  const familia = Object.keys(envelopes).find((f) => envelopes[f].energia_kcal?.p50 > 50);
  const { p50, p95 } = envelopes[familia].energia_kcal;
  const campos = { gordura_saturada: null, acucares: null, sal: null, gordura: null, proteina: null };
  const nivel = (kcal) => confiancaNutricao({ ...campos, energia_kcal: kcal }, { familia, confirmada: true, envelopes });
  assert.equal(nivel(p50).suspeitos.length, 0);
  assert.equal(nivel(p95 * 3).nivel, 'baixo');
});
