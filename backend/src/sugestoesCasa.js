// SUGESTÕES AO ESCREVER NA LISTA (dono, 2027-01-02: "deixar apenas produtos"). Três origens, todas em PT-BR e no nome curto da lista:
//   1. o que a casa já ESCREVEU nas listas; 2. o que a casa já COMPROU (talões); 3. produtos comuns de mercado (produtosLista.js).
// Vem primeiro o que mais se escreve e compra. Cada uma: { nome, mostrar } — `nome` é o que vai para a lista (é com ele que se acha o
// preço), `mostrar` é o que se lê. A primeira parte é pura (testável); `sugestoesLista` lê a BD.
import { normAlfa, singularizar } from './normaliza/categoria.js';
import { PRODUTOS_LISTA, chaveProduto, comecaPorProduto, estaNaTabela } from './normaliza/produtosLista.js';
import { nomeNaLista, semDetalheNaLista } from './normaliza/nomeLista.js';
import { nomeBr, paraTalao, comecoNoTalao } from './normaliza/nomesBr.js';
import { formaGeral, formaLista } from './nomeGeral.js';
import { aMesmaVez } from './naVez.js';

const DIA = 86_400_000;
// o nome curto da lista, salvo quando o inteiro é que é o produto ("Lava Tudo" não é "Lava")
function mostrarDe(nome) {
  const curto = nomeBr(nomeNaLista(nome)), inteiro = nomeBr(nome);
  return !estaNaTabela(curto) && estaNaTabela(inteiro) ? inteiro : curto;
}
// códigos, restos de programa e palavras sem vogal não são nome de nada
export function pareceNome(nome) {
  const s = String(nome || '').trim(), ps = normAlfa(s).split(' ');
  if (!/^\p{L}/u.test(s) || ps.length > 6) return false;
  return !ps.some((w) => /^[a-z]{3,}$/.test(w) && !/[aeiou]/.test(w) && !comecaPorProduto(w)) && !(ps.length > 1 && /^[a-z]$/.test(ps.at(-1)));
}

// escritos: [{ nome, dias, ultima, so_scan }] · comprados: [{ nome, idas }] → lista pronta para procurar, sem repetidos
export function juntarProdutos(escritos, comprados, agora = Date.now()) {
  const m = new Map();
  const por = (nome, peso, casa) => {
    const mostrar = mostrarDe(nome), k = chaveProduto(mostrar); if (!k) return;
    const x = m.get(k);
    if (!x) { m.set(k, { nome, mostrar, peso, maior: peso, casa, nomes: new Set([nome]) }); return; }
    // vai para a lista o nome que a casa mais usa (acha o preço certo: "Leite Achocolatado", não "Achocolatado", que é o pó);
    // se for a mesma palavra escrita de outro jeito, fica a grafia da tabela
    if (peso > x.maior) { x.maior = peso; if (chaveProduto(nomeBr(nome)) !== chaveProduto(nomeBr(x.nome))) x.nome = nome; }
    x.peso += peso; x.casa ||= casa; x.nomes.add(nome);
  };
  const daCasa = new Set(escritos.filter((e) => !e.so_scan).map((e) => e.nome));
  for (const nome of PRODUTOS_LISTA) por(nome, 0, false); // primeiro: a grafia certa é a desta tabela ("Maçã", não "Maça")
  for (const c of [...comprados].sort((a, b) => b.idas - a.idas)) {
    const mostrar = mostrarDe(c.nome), conhecido = m.has(chaveProduto(mostrar));
    if (!pareceNome(c.nome) || !(comecaPorProduto(c.nome) || comecaPorProduto(mostrar))) continue;
    // fora da tabela só entra o que se repete: comprado uma vez, ou duas com nome comprido ou com número, é a descrição de um artigo.
    // E uma palavra sozinha que não está na tabela é um nome cortado ("Lava").
    const n = chaveProduto(mostrar).split(' ').length;
    if (!conhecido && (c.idas < 2 || n < 2 || (c.idas < 3 && (n > 2 || /\d/.test(mostrar))))) continue;
    por(c.nome, Number(c.idas), false);
  }
  for (const e of [...escritos].sort((a, b) => b.dias - a.dias)) {
    if (!pareceNome(e.nome)) continue;
    const conhecido = m.has(chaveProduto(mostrarDe(e.nome)));
    // um código de barras traz o nome do fabricante, às vezes noutra língua; o que se escreveu uma vez só, há mais de um mês, foi recado
    if (!conhecido && e.so_scan && !comecaPorProduto(e.nome)) continue;
    if (!conhecido && e.dias < 2 && agora - new Date(e.ultima).getTime() > 30 * DIA) continue;
    por(e.nome, Number(e.dias) * 3, !e.so_scan);
  }
  return [...m.values()].map(({ nomes, maior, ...x }) => {
    // outros nomes curtos do mesmo produto: quem escreve "requei" lê "Requeijão", embora na lista fique "Queijo Branco"
    const curtos = [...nomes].filter((n) => daCasa.has(n) || estaNaTabela(nomeBr(n))).map(nomeBr).filter((n) => chaveProduto(n).split(' ').length <= 2);
    return { ...x, ditos: [...new Set([x.mostrar, ...curtos])].map((n) => ({ n, t: normAlfa(n) })), guardados: [...new Set([...nomes].map(normAlfa))] };
  });
}

// quanto o texto escrito casa com um nome: 3 inteiro · 2 começa por ele · 1 está mais à frente · 0 não casa
const bate = (t, w) => w.startsWith(t) || (t.length > 3 && singularizar(t) === singularizar(w));
function casa(texto, q) {
  const toks = q.split(' '), ps = texto.split(' ');
  if (texto === q || (ps.length === toks.length && ps.every((w, i) => singularizar(w) === singularizar(toks[i])))) return 3;
  if (!toks.every((t) => ps.some((w) => bate(t, w)))) return 0;
  return bate(toks[0], ps[0]) ? 2 : q.length >= 3 ? 1 : 0; // com duas letras, só o que começa por elas
}
export function procurarProdutos(produtos, texto, limite = 8) {
  const q = normAlfa(texto); if (q.length < 2) return [];
  let achados = [];
  for (const x of produtos) {
    let n = 0, mostrar = x.mostrar;
    for (const d of x.ditos) { const c = casa(d.t, q); if (c > n) { n = c; mostrar = d.n; } }
    // pelo nome que vem no talão ("curgete", "queijo emmental"): vale menos e mostra-se o nome da casa
    if (!n && q.length >= 3 && x.guardados.some((g) => casa(g, q) > 1)) n = 1;
    if (n) achados.push({ x, n, mostrar });
  }
  if (!achados.some((a) => a.n > 1)) { // nada começa assim: procura-se também como as lojas daqui lhe chamam
    const talao = paraTalao(String(texto).toLowerCase().trim()), ja = new Set(achados.map((a) => a.x));
    for (const f of (normAlfa(talao) !== q ? [talao] : comecoNoTalao(texto)).map(normAlfa)) for (const x of produtos) {
      if (!ja.has(x) && x.guardados.some((g) => casa(g, f) > 1)) { ja.add(x); achados.push({ x, n: 1, mostrar: x.mostrar }); }
    }
  }
  achados.sort((a, b) => b.n - a.n || b.x.peso - a.x.peso || a.mostrar.length - b.mostrar.length || a.mostrar.localeCompare(b.mostrar));
  return achados.slice(0, limite).map(({ x, mostrar }) => ({ generico: true, casa: x.casa, nome: x.nome, mostrar, marca: null, tamanho: null, ean: null }));
}

// Os comprados só mudam com um talão: guardam-se e, passados 10 minutos, renovam-se por trás, sem ninguém esperar.
let guardados = null;
function lerComprados(pool) {
  const renovar = () => aMesmaVez('sugestoes-comprados', async () => {
    const [rs] = await pool.query(`
      SELECT COALESCE(NULLIF(s.nome_simplificado, ''), s.nome_canonico) AS nome, COUNT(DISTINCT i.fatura_id) AS idas
        FROM item i JOIN sku_normalizado s ON s.id = i.sku_id
       WHERE COALESCE(i.is_non_product, 0) = 0 GROUP BY s.id`);
    const linhas = [];
    for (const r of rs) if (r.nome) linhas.push({ nome: semDetalheNaLista(await formaGeral(pool, r.nome)), idas: Number(r.idas) });
    guardados = { em: Date.now(), linhas };
    return linhas;
  });
  if (!guardados) return renovar();
  if (Date.now() - guardados.em > 10 * 60_000) renovar().catch((e) => console.error('[sugestoes] comprados:', e.message));
  return guardados.linhas;
}
export async function produtosParaSugerir(pool) {
  const comprados = await lerComprados(pool);
  const [rs] = await pool.query(`
    SELECT SUBSTRING_INDEX(GROUP_CONCAT(nome ORDER BY criado_em DESC SEPARATOR '\\n'), '\\n', 1) AS nome,
           COUNT(DISTINCT DATE(criado_em)) AS dias, MAX(criado_em) AS ultima, MIN(ean IS NOT NULL) AS so_scan
      FROM lista_item GROUP BY LOWER(nome)`);
  const escritos = [];
  // por código de barras vem o nome completo ("Leite UHT Meio Gordo Continente"); o que a casa ESCREVEU fica como escreveu
  for (const r of rs) escritos.push({ nome: Number(r.so_scan) ? await formaLista(pool, r.nome) : r.nome, dias: Number(r.dias), ultima: r.ultima, so_scan: !!Number(r.so_scan) });
  return juntarProdutos(escritos, comprados);
}
export const sugestoesLista = async (pool, texto) => (normAlfa(texto).length < 2 ? [] : procurarProdutos(await produtosParaSugerir(pool), texto));
