// Lidl, Aldi e Mercadona vendem quase só marcas PRÓPRIAS, que não existem noutros mercados. Por isso um
// produto deles só se liga ao catálogo de outra loja (e vice-versa) quando o TALÃO traz impressa a marca
// do candidato ("COCA-COLA ZERO" comprada no Mercadona). Vale para LIGAR códigos, não para comparar preços
// de tipos de produto. Um código lido da embalagem (scan) não passa por aqui: é facto.
// Medido em 2026-12-21: de 206 produtos destas cadeias já identificados, 6 existem noutra loja PT.
// Juízo do dono (Gustavo), revisto 2026-12-21.
import { normAlfa as norm } from './categoria.js';
import { detetarMarca } from './marca.js';

export const CADEIAS_ISOLADAS = {
  lidl: ['lidl', 'lidl-fr'],
  mercadona: ['mercadona', 'mercadona-off'],
  aldi: ['aldi', 'aldi-es'],
};

const donaDaFonte = (fonte) => Object.keys(CADEIAS_ISOLADAS).find((c) => CADEIAS_ISOLADAS[c].includes(fonte)) || null;

// candidato: { fonte: 'auchan+continente', marca }
export function podeLigar(cadeia, descricaoTalao, candidato) {
  const minha = norm(cadeia);
  const donas = String(candidato?.fonte || '').split('+').filter(Boolean).map(donaDaFonte);
  const isolada = minha in CADEIAS_ISOLADAS;
  if (donas.includes(isolada ? minha : null)) return true; // o catálogo é da própria cadeia, ou nenhum lado é isolado
  const marca = norm(candidato?.marca);
  if (!marca) return false;
  const impressa = detetarMarca(descricaoTalao, new Map([[marca, candidato.marca]]));
  return !!impressa && norm(impressa.marca) === marca;
}
