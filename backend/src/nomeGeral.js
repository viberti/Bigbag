// FORMA GERAL de um nome de produto para SUGERIR numa lista (dono, 2026-10-16): numa lista
// escreve-se "café descafeinado" ou "ovos frescos", não "Café Descafeinado Nestlé 250g" nem
// "24 OVOS Frescos". Fonte ÚNICA para o autocomplete (nomes que a casa já escreveu — muitos
// entraram por código de barras com o nome completo do produto), os chips "talvez precise de"
// e os genéricos do índice de pesquisa (construir_produto_busca).
import { frescoGeral, limparFormaGeral, semDetalheNaLista } from './normaliza/nomeLista.js';
import { marcaDeterministica } from './normaliza/marca.js';
import { marcaEhTipo, nomeSemMarca } from './normaliza/categoria.js';

// Forma geral completa: tira a MARCA quando o detetor a reconhece com posição plausível e não é
// um TIPO (ver marcaPlausivelNoNome), depois limpa tamanhos/maiúsculas. Nunca devolve vazio.
export async function formaGeral(pool, nome) {
  const md = (await marcaDeterministica(pool, nome).catch(() => null))?.marca || null;
  const semMarca = md && !marcaEhTipo(md) ? nomeSemMarca(nome, md) : nome;
  return frescoGeral(limparFormaGeral(semMarca) || limparFormaGeral(nome) || String(nome || ''));
}

export const formaLista = async (pool, nome) => semDetalheNaLista(await formaGeral(pool, nome));
export { frescoGeral, limparFormaGeral, semDetalheNaLista, pedeHabitual, oQueProcura } from './normaliza/nomeLista.js';
