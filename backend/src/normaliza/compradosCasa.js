// O QUE A CASA JÁ COMPROU, para escolher com um toque em vez de ler códigos (dono, 2026-12-23): sugestões da Despensa e a escolha
// do Comparar. Puro: recebe as linhas dos talões já lidas da BD.
import { FAMILIAS, familiaPorNome } from './familia.js';

// Código do produto, e não o que a loja imprime na balança (13 dígitos começados por 2). Os de 8 dígitos começados por 2 são
// códigos a sério (marcas próprias do Lidl).
export function codigoDeProduto(ean) {
  const e = String(ean || '');
  if (!/^(\d{8}|\d{12,13})$/.test(e) || (e.length > 8 && /^0?2/.test(e))) return false;
  const d = [...e].map(Number), fim = d.pop(); // último dígito = controle
  return (10 - (d.reverse().reduce((s, n, i) => s + n * (i % 2 ? 1 : 3), 0) % 10)) % 10 === fim;
}

// `linhas`: mais recentes primeiro [{ sku_id, ean, nome, grupo, fatura_id, data, loja }]. `skus`/`eans`: o que já está na despensa.
// Despensa vazia → as últimas compras; com itens → só o talão mais recente. Uma vez cada produto.
export function sugestoesDespensa(linhas, { skus = new Set(), eans = new Set(), vazia = false, max = 12 } = {}) {
  const ultima = linhas[0], vistos = new Set(), itens = [];
  for (const l of linhas) {
    if (!vazia && l.fatura_id !== ultima.fatura_id) break;
    if (l.sku_id == null || vistos.has(l.sku_id) || skus.has(l.sku_id) || (l.ean && eans.has(String(l.ean)))) continue;
    vistos.add(l.sku_id);
    itens.push({ sku_id: l.sku_id, ean: codigoDeProduto(l.ean) ? String(l.ean) : null, nome: l.nome, grupo: l.grupo });
    if (vazia && itens.length >= max) break;
  }
  return { loja: ultima?.loja || null, data: ultima?.data || null, itens };
}

// Tipo do produto: a família do nome, só quando concorda com o corredor onde o produto está ("Linhaça Dourada" não é peixe;
// "Croissant com Chocolate" não é chocolate). Sem família, só a padaria faz um tipo que se compare.
const corredor = (g) => (g === 'laticinios' ? 'lacticinios' : g);
export function tipoComparavel(nome, grupo) {
  const f = familiaPorNome(nome);
  if (f && FAMILIAS[f] && corredor(FAMILIAS[f].grupo) === corredor(grupo)) return { id: f, nome: FAMILIAS[f].label };
  return grupo === 'padaria' ? { id: 'padaria', nome: 'Padaria' } : null;
}

// `linhas`: compras com código, mais recentes primeiro [{ ean, nome, marca, sku_nome, grupo, ppb, unidade, loja }]; `comNutricao`:
// códigos com tabela nutricional (sem ela não há o que comparar). → tipos com 2 produtos ou mais, os mais comprados primeiro.
export function produtosParaComparar(linhas, comNutricao) {
  const porEan = new Map();
  for (const l of linhas) {
    const ean = String(l.ean || '');
    if (!codigoDeProduto(ean) || !comNutricao.has(ean)) continue;
    const p = porEan.get(ean);
    if (p) { p.n += 1; if (p.preco_base == null && l.ppb > 0) Object.assign(p, { preco_base: Number(l.ppb), unidade: l.unidade }); continue; }
    const tipo = tipoComparavel(l.sku_nome || l.nome, l.grupo);
    if (tipo) porEan.set(ean, { ean, nome: l.nome, marca: l.marca || null, loja: l.loja, preco_base: l.ppb > 0 ? Number(l.ppb) : null, unidade: l.unidade, n: 1, tipo });
  }
  const tipos = new Map();
  for (const { tipo, ...p } of porEan.values()) { const g = tipos.get(tipo.id) || { ...tipo, n: 0, produtos: [] }; g.n += p.n; g.produtos.push(p); tipos.set(tipo.id, g); }
  return [...tipos.values()].filter((g) => g.produtos.length > 1).sort((a, b) => b.n - a.n)
    .map(({ id, nome, produtos }) => ({ id, nome, produtos: produtos.sort((a, b) => b.n - a.n).map(({ n, ...p }) => p) }));
}
