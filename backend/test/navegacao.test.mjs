import { test } from 'node:test';
import assert from 'node:assert/strict';
import { criarNavegacao } from '../../frontend/src/v2/navegacao.js';

// histórico de mentira: go() avisa depois, como no navegador; `celular()` = o botão voltar do Android
function montar() {
  const ent = [null]; let i = 0, saiu = false, vista = 'home', nav;
  const vai = (d) => { if (i + d < 0) { saiu = true; return; } i = Math.min(i + d, ent.length - 1); nav.aoVoltar(ent[i]); };
  const h = { replaceState: (s) => { ent[i] = s; }, pushState: (s) => { ent.length = i + 1; ent.push(s); i += 1; }, go: (d) => setTimeout(() => vai(d)) };
  nav = criarNavegacao(h, { abas: new Set(['home', 'lista', 'notas', 'mais']), mostrar: (v) => { vista = v.id; } });
  const calma = () => new Promise((r) => setTimeout(r, 5));
  return { nav, calma, ver: () => vista, nivel: () => i, saiu: () => saiu, celular: async () => { vai(-1); await calma(); }, avancar: async () => { vai(1); await calma(); } };
}

test('voltar do celular: tela a tela, das abas para o Início, e só no Início sai do app', async () => {
  const x = montar();
  x.nav.ir('notas'); await x.calma(); x.nav.ir('recibo', { id: 7 }); await x.calma(); x.nav.ir('ficha'); await x.calma();
  for (const v of ['recibo', 'notas', 'home']) { await x.celular(); assert.equal(x.ver(), v); assert.equal(x.saiu(), false); }
  await x.celular(); assert.equal(x.saiu(), true);
});
test('a seta da tela e as abas deixam o histórico certo', async () => {
  const x = montar();
  x.nav.ir('mais'); await x.calma(); x.nav.ir('historico'); await x.calma(); x.nav.ir('ficha'); await x.calma();
  x.nav.voltar(); await x.calma(); assert.deepEqual([x.ver(), x.nivel()], ['historico', 2]);
  x.nav.ir('lista'); await x.calma(); assert.deepEqual([x.ver(), x.nivel()], ['lista', 1]);
  x.nav.ir('notas'); await x.calma(); assert.equal(x.nivel(), 1);
  await x.celular(); assert.equal(x.ver(), 'home');
});
test('painel aberto: o voltar fecha o painel e fica na tela', async () => {
  const x = montar(); let aberto = true;
  x.nav.ir('lista'); await x.calma(); const solta = x.nav.painel(() => { aberto = false; }); await x.calma();
  await x.celular(); solta(); await x.calma();
  assert.deepEqual([aberto, x.ver(), x.nivel()], [false, 'lista', 1]);
});
test('fechar no X, trocar de painel e abrir uma tela a partir dele não sobram no histórico', async () => {
  const x = montar(); let fechados = 0; const f = () => { fechados += 1; };
  x.nav.ir('lista'); await x.calma();
  const a = x.nav.painel(f); await x.calma(); a(); const b = x.nav.painel(f); await x.calma(); assert.equal(x.nivel(), 2);
  b(); await x.calma(); assert.equal(x.nivel(), 1);
  const c = x.nav.painel(f); await x.calma(); x.nav.ir('ficha'); c(); await x.calma(); assert.equal(x.nivel(), 2);
  await x.celular(); assert.deepEqual([x.ver(), fechados], ['lista', 0]);
});
test('replace não empilha; avançar do navegador não muda nada', async () => {
  const x = montar();
  x.nav.ir('mais'); await x.calma(); x.nav.ir('scanner'); await x.calma(); x.nav.ir('ficha', {}, { replace: true }); await x.calma();
  await x.celular(); assert.equal(x.ver(), 'mais');
  await x.avancar(); assert.deepEqual([x.ver(), x.nivel()], ['mais', 1]);
});
