// Liga os painéis ao voltar do celular (lógica em navegacao.js).
import { useEffect, useRef } from 'react';

let nav = null;
export const definirNavegacao = (n) => { nav = n; };
// Um painel (ou passo dentro da tela) aberto: o voltar do celular fecha-o em vez de sair da tela.
export function useVoltarFecha(fechar, aberto = true) {
  const f = useRef(fechar); f.current = fechar;
  useEffect(() => (aberto && nav ? nav.painel(() => f.current()) : undefined), [aberto]);
}
