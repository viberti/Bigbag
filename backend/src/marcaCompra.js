// MARCA E TAMANHO DE CADA COMPRA (dono, 2026-12-16: "é bom dizer marca e tamanho"; "o ketchup do
// Mercadona não é igual ao Heinz"). Um SKU junta por vezes a mesma coisa de marcas diferentes, por isso a
// marca do SKU não serve para dizer o que se comprou: quem sabe é a LINHA — o código de barras (ficha) ou
// o que o talão imprimiu. Sem nenhum dos dois não se inventa: fica a loja.
import { marcaDeterministica } from './normaliza/marca.js';
import { marcaEhTipo, normAlfa } from './normaliza/categoria.js';

// Tabelas de juízo humano. Revisão: dono, 2026-12-16.
// começo da marca → nome a mostrar (junta "Continente Equilíbrio", "Heinz Top Down", "Campo Largo Lidl"…)
const CASAS = [['continente', 'Continente'], ['cnt', 'Continente'], ['pingo doce', 'Pingo Doce'], ['auchan', 'Auchan'],
  ['heinz', 'Heinz'], ['oikos', 'Oikos'], ['campo largo', 'Campo Largo'], ['campolargo', 'Campo Largo']];
// palavras de talão que existem como "marca" nalgum catálogo mas descrevem o produto ("OVOS SOLO", "GOUDA FATIAS")
const NAO_MARCA = new Set(['solo', 'choco', 'fatias', 'slim', 'gold', 'arab', 'sublime', 'rossio', 'serra', 'saleiro', 'inteiro', 'campo',
  // revisão de 2026-12-16 (marcas guardadas nos produtos da casa): descritores, variedades, origens e linhas, não marcas
  ...`al sabor|america do sul|angus|alentejano|artesanal|azul|banho banho|bio|brioche|c chocolate|cacau|caracol|castanha|cherry
  |choco leite|classic|clementina|coca|cuida|cuida t|curado|desodor|double|familiar|fiambre|flor|forma|fruta|frutos vermelhos|fuji
  |gala|general|gorgonzola dop|h|jardim|laranja|lima|longevidas|ls|medjoul|modena|muesli|multi|mundo|munique|n 1|n a|naco
  |natura|noruega|oriental|ovos|paixao|pao de queijo|para|pele|penteia facil|pernil|pescada|pinho|portuguesa|prem|premium|protein
  |quantum|rama premium|red globe|reserva|rola|roll|rustica|sabor|salada|salgado|salmao|seia|selecao|sensitive|serras|serrano
  |skyr|soja|solar|spray|ultra|velvet|yo`.split('|').map((x) => x.trim())]);
const SO_LOJA = new Set(['mercadona', 'lidl', 'aldi', 'makro']); // insígnia sem linha própria com esse nome: já se mostra a loja

// Produtos em que a marca não costuma importar (dono, 2026-12-16: "no leite não precisa"): uma forma só, sem
// marca. Só o leite SIMPLES, com todas as palavras nesta lista — achocolatado, proteína ou coco já são outra escolha.
const MARCA_INDIFERENTE = [{ cabeca: 'leite', resto: new Set('de do dia vaca uht magro meio gordo inteiro fresco pasteurizado sem lactose com tampa'.split(' ')) }];
export function marcaIndiferente(nome) {
  const [c, ...r] = normAlfa(nome).split(' ').filter(Boolean);
  return MARCA_INDIFERENTE.some((m) => m.cabeca === c && r.every((t) => m.resto.has(t)));
}

// "Marca" que não é marca nenhuma: não se guarda no produto (separava o mesmo produto em dois, porque a
// procura de iguais compara a marca). A insígnia sem linha própria também não é marca do produto.
export function marcaFalsa(marca) {
  const k = normAlfa(marca || '').trim();
  return k.length < 2 || SO_LOJA.has(k) || NAO_MARCA.has(k);
}

// Marca limpa ou null. Rejeita a "marca" que é o próprio produto ("Fiambre", "Pinsa", "Queijo Minas Frescal").
export function marcaLimpa(marca, nomeProduto = '') {
  const m = String(marca || '').split(/[,/;(]/)[0].trim(); const k = normAlfa(m).trim();
  if (marcaFalsa(m) || marcaEhTipo(m)) return null;
  for (const [ini, nome] of CASAS) if (k === ini || k.startsWith(`${ini} `)) return nome;
  const doNome = new Set(normAlfa(nomeProduto).split(' '));
  return k.split(' ').every((t) => doNome.has(t)) ? null : m;
}
export const chaveMarca = (m) => normAlfa(m || '').trim();

// "250 g" | "1 kg" | "75 cl" → como está; "500 g (2 x 250 g)" ou texto livre → null.
export const tamanhoSimples = (q) => (/^\s*\d+([.,]\d+)?\s*(kg|gr?|l|lt|ml|cl)\s*$/i.test(String(q || '')) ? String(q).trim() : null);

// Junta as compras de um produto em formas: por marca; sem marca, por loja. Compra sem marca da mesma loja
// junta-se à marca dessa loja só quando a marca veio do CÓDIGO DE BARRAS (o talão nunca a imprime lá):
// "CERVEJA" ao lado de "CERVEJA HEINEKEN" é outra cerveja. `juntas` = fresco/a peso: uma forma só.
// Puro. `linhas` mais recentes primeiro: [{ fatura_id, loja, marca, impressa }].
export function agruparFormas(linhas, juntas = false) {
  if (juntas) return linhas.length ? [{ marca: null, linhas }] : [];
  const daLoja = new Map(); // loja → Map(chave → {marca, impressa})
  for (const l of linhas) if (l.marca) {
    const m = daLoja.get(l.loja) || daLoja.set(l.loja, new Map()).get(l.loja);
    const k = chaveMarca(l.marca); m.set(k, { marca: l.marca, impressa: !!(m.get(k)?.impressa || l.impressa) });
  }
  const grupos = new Map();
  for (const l of linhas) {
    let marca = l.marca;
    if (!marca) { const ms = [...(daLoja.get(l.loja)?.values() || [])]; if (ms.length === 1 && !ms[0].impressa) marca = ms[0].marca; }
    const k = marca ? `m:${chaveMarca(marca)}` : `l:${l.loja}`;
    (grupos.get(k) || grupos.set(k, { marca: marca || null, linhas: [] }).get(k)).linhas.push(l);
  }
  return [...grupos.values()];
}

// Preenche marca/impressa/tam_ean em linhas com { descr, ean, sku_nome }.
export async function marcarCompras(pool, linhas) {
  const eans = [...new Set(linhas.map((l) => l.ean && String(l.ean)).filter(Boolean))];
  const ficha = new Map();
  if (eans.length) {
    const [fs] = await pool.query("SELECT ean, MAX(NULLIF(marca,'')) AS marca, MAX(NULLIF(quantidade,'')) AS q FROM produto_ean WHERE ean IN (?) GROUP BY ean", [eans]);
    for (const f of fs) ficha.set(String(f.ean), f);
  }
  const porTexto = new Map(); // a mesma descrição na mesma loja é o mesmo artigo, com ou sem código
  for (const l of linhas) {
    const f = l.ean ? ficha.get(String(l.ean)) : null;
    const noTalao = marcaLimpa((await marcaDeterministica(pool, l.descr).catch(() => null))?.marca, l.sku_nome);
    l.marca = marcaLimpa(f?.marca, l.sku_nome) || noTalao;
    l.impressa = !!noTalao;
    l.tam_ean = tamanhoSimples(f?.q);
    if (l.marca && !noTalao) porTexto.set(`${l.loja}|${l.descr}`, l);
  }
  for (const l of linhas) if (!l.marca) l.marca = porTexto.get(`${l.loja}|${l.descr}`)?.marca || null;
  return linhas;
}
