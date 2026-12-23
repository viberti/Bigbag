// O VOLTAR DO CELULAR (2026-12-23): o botão/gesto do Android fechava o app em qualquer tela, porque as telas da v2 não passavam pelo
// histórico do navegador. Aqui cada passo (abrir uma tela ou um painel por cima dela) vale uma entrada do histórico, e voltar desfaz um
// passo: fecha o painel, senão volta à tela anterior. Nas abas volta à Lista (onde o app abre); na Lista sai do app.
// Lógica pura (recebe o `history`), testada em backend/test/navegacao.test.mjs.
export function criarNavegacao(historia, { abas, inicio = 'lista', mostrar }) {
  let atual = { id: inicio, p: {} };
  let pilha = [];      // o que cada "voltar" desfaz: { vista } = tela anterior · { fechar } = painel aberto
  let nivel = 0;       // entradas nossas no histórico
  let marcado = false;
  historia.replaceState({ v2: 0 }, '');
  // No fim do evento e não a cada mudança: trocar um painel por outro fecha e abre no mesmo instante, e o histórico não mexe.
  const acertar = () => {
    if (marcado) return; marcado = true;
    queueMicrotask(() => {
      marcado = false;
      const falta = pilha.length - nivel;
      nivel = pilha.length;
      if (falta < 0) historia.go(falta);
      for (let i = nivel - falta + 1; i <= nivel; i += 1) historia.pushState({ v2: i }, '');
    });
  };
  const ver = (v) => { atual = v; mostrar(v); };
  const semPaineis = () => { while (pilha.at(-1)?.fechar) pilha.pop(); };
  return {
    ir(id, p = {}, { replace = false } = {}) {
      if (abas.has(id)) pilha = id === inicio ? [] : [{ vista: { id: inicio, p: {} } }];
      else { semPaineis(); if (!replace && atual.id !== id) pilha.push({ vista: atual }); }
      ver({ id, p }); acertar();
    },
    voltar() { semPaineis(); ver(pilha.pop()?.vista || { id: inicio, p: {} }); acertar(); },
    painel(fechar) {
      const e = { fechar }; pilha.push(e); acertar();
      return () => { const i = pilha.indexOf(e); if (i >= 0) { pilha.splice(i, 1); acertar(); } }; // fechado sem o voltar
    },
    // popstate: a pessoa voltou no celular (n < pilha), ou é o eco do que fizemos em `acertar` (n = pilha)
    aoVoltar(estado) {
      const n = estado?.v2 || 0;
      nivel = n;
      while (pilha.length > n) { const e = pilha.pop(); if (e.fechar) e.fechar(); else ver(e.vista); }
      if (n > pilha.length) acertar(); // "avançar" do navegador: não há para onde
    },
  };
}
