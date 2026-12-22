// COMO VER A LISTA (dono, 2026-12-22), escolhido em "Minha conta": 'nomes' (linhas) ou, por omissão, 'figuras'
// (quadros com desenho e nome, no Início, na Lista e no talão aberto). Fica guardado neste telefone: cada um tem a sua.
import { useSyncExternalStore } from 'react';

const K = 'bb_visao'; const ouvintes = new Set();
const ler = () => { try { return localStorage.getItem(K) === 'nomes' ? 'nomes' : 'figuras'; } catch { return 'figuras'; } };
let atual = ler();
export function escolherVisao(v) { atual = v; try { localStorage.setItem(K, v); } catch { /* privado: vale até fechar */ } ouvintes.forEach((f) => f()); }
export const useVisao = () => useSyncExternalStore((f) => { ouvintes.add(f); return () => ouvintes.delete(f); }, () => atual);
