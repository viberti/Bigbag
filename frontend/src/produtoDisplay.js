// Helpers de EXIBIÇÃO de produto — os MESMOS da v1 (App.jsx), copiados verbatim
// para a v2 reutilizar SEM tocar na v1 (marca limpa/capitalizada, tamanho/formato,
// agregação de linhas iguais do talão). Se mudar, mudar nos dois (ou, mais tarde,
// a v1 importa daqui = fonte única).
import { nomeSemMarca } from '../../backend/src/normaliza/categoria.js';
import { nomeBr } from '../../backend/src/normaliza/nomesBr.js';
import { nomeLista, nomeNaLista, nomeQuadro } from '../../backend/src/normaliza/nomeLista.js';

const MARCAS_HOLDING = new Set(['sonae', 'jerónimo martins', 'jeronimo martins', 'auchan holding', 'schwarz']);
// 1.ª letra de cada palavra maiúscula, resto minúscula ("PINGO DOCE" → "Pingo Doce").
export const capMarca = (s) =>
  String(s || '').toLowerCase().replace(/(^|[\s\-/&.])([a-zà-ÿ])/g, (_, sep, ch) => sep + ch.toUpperCase());
export const limparMarca = (s) => {
  const partes = String(s || '').split(/[,/;]/).map((x) => x.trim()).filter(Boolean);
  const reais = partes.filter((p) => !MARCAS_HOLDING.has(p.toLowerCase()));
  return capMarca((reais[0] || partes[0] || '').trim());
};
// nome do talão: se vier TODO em maiúsculas (item não identificado, ex.: "PEITO
// FAMILIAR"), capitaliza; se já tiver minúsculas (nome canónico tratado), deixa.
// É por aqui que o nome fica em PT-BR ("Curgete" → "Abobrinha"): só para MOSTRAR, nunca para guardar ou procurar.
export const nomeTalao = (s) => nomeBr(/[a-zà-ÿ]/.test(String(s || '')) ? String(s || '') : capMarca(s));
// item da lista de compras: nome curto ("Hambúrguer da Vazia" → "Hambúrguer"); o detalhe vê-se ao abrir o item.
export const nomeItem = (s) => nomeTalao(nomeLista(s));
// Os nomes de uma lista inteira (id → nome): curtos e sem a marca. Se dois itens ficassem com o mesmo nome curto ("Queijo Fresco" e
// "Queijo Fresco Light"), esses mostram o nome maior: na loja têm de se distinguir. Quem COMPARA itens usa `nomeItem`.
export function nomesDaLista(itens) {
  const curto = (it) => nomeTalao(nomeNaLista(nomeSemMarca(it.nome, it.marca)));
  const vezes = new Map();
  for (const it of itens || []) { const k = curto(it).toLowerCase(); vezes.set(k, (vezes.get(k) || 0) + 1); }
  return new Map((itens || []).map((it) => { const c = curto(it); return [it.id, vezes.get(c.toLowerCase()) > 1 ? nomeItem(it.nome) : c]; }));
}
// quadro do talão: só o produto ("Queijo Ralado para Pizza Light" → "Queijo Ralado")
export const nomeCurto = (s) => nomeTalao(nomeQuadro(s));

function tamanhoTexto(s) {
  const m = String(s || '').match(/(\d+(?:[.,]\d+)?)\s*(cl|ml|lt|litros?|kg|gr|g|l)\b/i);
  if (!m) return null;
  const u = m[2].toLowerCase().replace(/^lt$/, 'l').replace(/^litros?$/, 'l').replace(/^gr$/, 'g');
  return `${m[1].replace('.', ',')} ${u}`;
}
const CONTENTORES = [
  { re: /\blatas?\b/i, label: 'lata' },
  { re: /\b(garrafas?|grf|gf)\b/i, label: 'garrafa' },
  { re: /\btp\b/i, label: 'garrafa' },
  { re: /\bbarril\b/i, label: 'barril' },
];
export function formatoProduto(it) {
  const desc = String(it.descricao_raw || '');
  let tam = tamanhoTexto(it.tamanho) || tamanhoTexto(desc);
  let cont = null;
  for (const c of CONTENTORES) if (c.re.test(desc)) { cont = c.label; break; }
  if (!tam && cont) { const b = desc.match(/\b(\d{2,3})\b/); if (b) tam = `${b[1]} cl`; } // bebida: nº ≈ cl
  return [tam, cont].filter(Boolean).join(' · ') || null;
}
// Junta as linhas do MESMO PRODUTO (dono, 2026-12-22), somando quantidade e valor: duas embalagens de frango com pesos diferentes são
// um item só. O produto é o SKU; códigos de barras diferentes não se juntam. `valores` = o que cada linha custou, quando não é igual.
// `separar`: leitura por conferir → uma linha por linha do papel (só junta as idênticas). Devoluções (valor negativo) ficam à parte.
export function agregarItensTalao(itens, { separar = false } = {}) {
  if (!Array.isArray(itens)) return [];
  const out = [];
  for (const it of itens) {
    const qtd = (Number(it.quantidade) || 1) * (Number(it.pecas) || 1); // pack de 6 leites = 6
    const linha = Number(it.preco) || 0, desc = Number(it.desconto_direto) || 0, unit = Math.round((linha / qtd) * 100);
    const ex = out.find((o) => {
      const identica = o.produto === it.produto && (o.ean || '') === (it.ean || '') && limparMarca(o.marca) === limparMarca(it.marca) && o.unit === unit;
      if (separar || linha < 0 || o.preco < 0 || !it.sku_id) return identica;
      return o.sku_id === it.sku_id && (!o.ean || !it.ean || o.ean === it.ean);
    });
    const kg = Number(it.peso_kg) || null; // o peso do conjunto só se todas as linhas o trouxerem
    if (!ex) { out.push({ ...it, peso_kg: kg, quantidade: qtd, preco: linha, desconto_direto: desc, is_clearance: !!it.is_clearance, unit, valores: [linha] }); continue; }
    if (ex.unit !== unit) ex.unit = null; // preços diferentes: "2 × média" seria inventado
    ex.peso_kg = ex.peso_kg && kg ? Math.round((ex.peso_kg + kg) * 1000) / 1000 : null;
    ex.valores.push(linha); ex.quantidade += qtd; ex.preco = Math.round((ex.preco + linha) * 100) / 100; ex.desconto_direto = Math.round((ex.desconto_direto + desc) * 100) / 100;
    ex.is_clearance = ex.is_clearance || !!it.is_clearance; ex.duvidoso = ex.duvidoso || it.duvidoso;
    if (!ex.ean && it.ean) Object.assign(ex, { ean: it.ean, produto: it.produto, marca: ex.marca || it.marca });
    ex.tem_dados = ex.tem_dados || it.tem_dados;
  }
  return out;
}
