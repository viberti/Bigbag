// O que se ESCREVE no campo da lista → produtos. Vários de uma vez, separados por vírgula ou linha
// ("leite, pão, 6 iogurtes"). Só um número no princípio, ou "x6" no fim, é quantidade; com unidade de
// medida ("2 kg de batata", "500 g fiambre") ou em "3 em 1" o texto fica como foi escrito.
import { ehOvoDuzia } from '../listaFormato.js';

const MEDIDA = /^(kg|quilos?|kilos?|g|gr|gramas?|l|lt|litros?|ml|cl|em|por|d[uú]zias?)\b/i;

export function lerProduto(texto) {
  const nome = String(texto || '').trim().replace(/\s+/g, ' ');
  const m = nome.match(/^(\d{1,2})\s*(?:x\s+|\s)(.+)$/i);
  const f = !m && nome.match(/^(.+?)\s+x\s?(\d{1,2})$/i);
  const q = Number(m ? m[1] : f ? f[2] : 0);
  const resto = m ? m[2] : f ? f[1] : nome;
  if (!q || MEDIDA.test(resto)) return { nome, quantidade: 1 };
  // ovos contam-se por dúzia na lista: "12 ovos" = 1; "6 ovos" não é dúzia nenhuma → fica escrito
  if (m && ehOvoDuzia(resto)) return q % 12 ? { nome, quantidade: 1 } : { nome: resto, quantidade: q / 12 };
  return { nome: resto, quantidade: q };
}

export const partes = (texto) => String(texto || '').split(/[,;\n]/);
const maiuscula = (p) => ({ ...p, nome: p.nome.charAt(0).toUpperCase() + p.nome.slice(1) });
export const lerTexto = (texto) => partes(texto).map(lerProduto).filter((p) => p.nome.length >= 2).map(maiuscula);
