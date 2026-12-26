// RESOLVEDOR ÚNICO da ficha por EAN (desenho fechado com o dono, 2026-06-13).
// Substitui a fusão "first-wins com remendos" espalhada por 5 módulos: recolhe
// TODAS as fontes locais do EAN e decide CAMPO A CAMPO pela tabela abaixo, com
// proveniência e divergências registadas (produto_ean.fusao, migração 052).
//
// ╔═ TABELA DE PRIORIDADES (a política única — alterações SÓ aqui) ═══════════╗
// ║ marca        catálogo (moda das lojas) > OFF > VLM                        ║
// ║   porquê: catálogo é curado; OFF marca terceiros como marca-própria       ║
// ║   (caso Felicia/Hacendado); compostos OFF ("Continente, Sonae").          ║
// ║ tamanho      VLM (rótulo real) > OFF > catálogo (formato real, não "Nun") ║
// ║ nome         candidatos PT, LIMPOS de marca+formato → colapso → consenso  ║
// ║   de tokens (≥2 fontes) > específico-confirmado; traduzido (nome_pt por   ║
// ║   léxico) vale menos que nativo de loja PT; nunca esvaziar; sem nenhum    ║
// ║   PT → melhor estrangeiro (a tradução LLM corre DEPOIS, fora da fusão).   ║
// ║ categoria    caminho de loja PT (o mais fundo) > OFF > VLM                ║
// ║ nutrição     catálogo-OFICIAL (tabela do fabricante, 047) > OFF > VLM     ║
// ║   plausível (nutricaoPlausivel) — INVERTIDO do legado (decisão do dono:   ║
// ║   OFF é crowdsourced). nutricao_confirmada=1 se catálogo/OFF; 0 se só VLM.║
// ║ ingredientes o MAIS COMPLETO (comprimento + alergénios destacados +       ║
// ║   percentagens), não por fonte — caso Penne: Auchan tinha "Contém glúten" ║
// ║   e o OFF só "sêmola, água".                                              ║
// ║ alergénios   OFF > VLM (campo dedicado; o catálogo embute nos ingredientes)║
// ║ validade     só VLM (vem do rótulo fotografado)                           ║
// ║ MANUAL       proveniência 'manual' NUNCA é sobrescrita pela re-fusão.     ║
// ╚════════════════════════════════════════════════════════════════════════════╝
//
// Sem LLM aqui dentro (determinístico, testável); OFF live e VLM entram como
// `extra` trazidos pelo chamador. Re-fusão barata: fontes_hash no JSON `fusao`.
import { createHash } from 'crypto';
import { norm, normAlfa, cortarQuantidadeNome } from './categoria.js';
import { nutricaoPlausivel, completarHidratos } from './validadores.js';
import { tituloProduto } from './titulo.js';
import { parseJsonCol } from '../db.js';

// Fontes cujo `nome` é PT FIÁVEL (lojas PT). NÃO inclui mercadona-off (nomes do OFF,
// ES/EN — ex. "Eggs"), mercadona (ES), lidl-fr (FR), leclerc (ES), piccantino/consum:
// essas só contribuem via nome_pt traduzido, senão caem na tradução LLM. Dono 2026-06-15.
// Fontes cujo `nome` é PT/PT-BR FIÁVEL (não vai à tradução LLM). Inclui lojas BR
// (VTEX) — nomes em PT-BR, idioma-base do app. (Multi-país: ver config.paises.)
const FONTES_PT = ['continente', 'auchan', 'lidl', 'pingodoce', 'nutripedia', 'aldi',
  'savegnago', 'zaffari', 'supernosso', 'comper', 'atacadao', 'supermuffato', 'prezunic',
  'zonasul', 'carone', 'giassi', 'mambo', 'condor', 'assai', 'dia-br', 'americanas',
  'mundial', 'gbarbosa', 'covabra', 'bretas', 'paulistao', 'paodeacucar', 'extra', 'rissul',
  'gigaatacado', 'apoio', 'festval', 'hiperideal', 'varanda', 'coopsupermercado', 'superprix',
  'obahortifruti', 'hortifruti'];

// ── helpers puros (exportados p/ testes) ─────────────────────────────────────

// Remove do nome a marca (tokens) e padrões de formato (500g, 1L, x4, 75cl…).
// Nunca esvazia: se sobrar nada (marca É o nome, ex. "Nutella"), devolve o original.
export function limparNomeProduto(nome, marca) {
  if (!nome) return nome;
  nome = cortarQuantidadeNome(nome); // "20 Saq"/"2 Rolos"/"… Saquetas" = quantidade, não nome
  const mt = new Set(normAlfa(marca || '').split(' ').filter(Boolean));
  // formato COLADO (500g, 1L, x4, 4x115g) sai em qualquer posição; número PURO
  // só sai no FIM do nome ("Chá Lipton 20") — no meio é nome ("Pão 7 Sementes",
  // "Pizza 4 Queijos"); o par "20 Saq" já saiu no cortarQuantidadeNome.
  const FORMATO = /^\d+([.,]\d+)?(g|gr|kg|mg|ml|cl|l|lt|un|uni)$|^x\d+$|^\d+x$|^\d+x\d+.*$/i;
  const palavras = String(nome).split(/\s+/).filter(Boolean);
  const limpas = palavras.filter((w, i) => {
    const t = normAlfa(w).replace(/\s/g, '');
    if (!t) return false;
    if (mt.has(t)) return false;
    if (FORMATO.test(t)) return false;
    if (/^\d+$/.test(t) && i === palavras.length - 1) return false;
    return true;
  });
  return (limpas.length ? limpas : palavras).join(' ');
}

// Escolhe o melhor NOME entre candidatos {texto, fonte, traduzido} JÁ limpos.
// Colapso por forma normalizada; consenso de tokens entre fontes distintas;
// especificidade só se confirmada (tokens extra existem noutro candidato).
export function escolherNome(cands) {
  const vivos = cands.filter((c) => c.texto && c.texto.trim());
  if (!vivos.length) return null;
  // agrupar por forma normalizada (colapso pós-limpeza)
  const grupos = new Map();
  for (const c of vivos) {
    const k = norm(c.texto);
    const g = grupos.get(k) || { k, texto: c.texto, fontes: new Set(), traduzido: true };
    g.fontes.add(c.fonte);
    g.traduzido = g.traduzido && !!c.traduzido; // só é "traduzido" se todos forem
    // preferir a grafia de um nativo dentro do grupo
    if (!c.traduzido) g.texto = c.texto;
    grupos.set(k, g);
  }
  const lista = [...grupos.values()];
  if (lista.length === 1) return lista[0].texto;
  // tokens com consenso (aparecem em ≥2 grupos·fontes distintas)
  const contagem = new Map();
  for (const g of lista) for (const t of new Set(norm(g.k).split(' '))) contagem.set(t, (contagem.get(t) || 0) + g.fontes.size);
  const score = (g) => {
    const toks = norm(g.k).split(' ').filter(Boolean);
    let s = 0;
    for (const t of toks) s += (contagem.get(t) || 0) > 1 ? 2 : -1; // consenso premeia, órfão penaliza
    s += Math.min(g.fontes.size, 3);                                // mais fontes = mais confiança
    if (g.traduzido) s -= 1;                                        // nativo > traduzido por léxico
    if (toks.length > 8) s -= (toks.length - 8);                    // verboso
    return s;
  };
  lista.sort((a, b) => score(b) - score(a) || b.fontes.size - a.fontes.size);
  return lista[0].texto;
}

// Ingredientes: o MAIS COMPLETO, não o da fonte mais "forte" — mas completo
// NÃO é só comprido: lixo-OCR e línguas estrangeiras perdem (achados do 1.º
// backfill: "PASTA Dl Wou Dl GRANO DURO… AlliiENTAlRES" vencia por comprimento;
// ES "Puede contener trazas" vencia o PT "Pode conter traços").
export function escolherIngredientes(cands) {
  const vivos = cands.filter((c) => c.texto && c.texto.trim().length >= 3);
  if (!vivos.length) return null;
  const score = (t) => {
    let s = Math.min(t.length, 600) / 10;            // comprimento (limitado)
    if (/[A-ZÁÉÍÓÚÂÊÔÃÕÇ]{4,}/.test(t)) s += 20;     // alergénios destacados (MAIÚSCULAS)
    if (/\d+\s*%/.test(t)) s += 10;                  // percentagens (rótulo a sério)
    if (/cont[eé]m|vest[ií]gios|pode conter/i.test(t)) s += 15; // frases de alergénio
    if (/pode conter|vest[ií]gios|cont[ée]m\b|tra[çc]os de|[ãõ]|água|açúcar|sêmola|óleo|dióxido|enxofre|molho/i.test(t)) s += 25; // PT > estrangeiro
    if (/puede contener|trazas?\b|may contain|peut contenir|pu[òo] contenere|ingredienti\b|huevos?\b|leche|pescado|aceite\b|\beau\b|s[ée]ch[ée]|conservateur|anhydride|farine|di grano|semola di|contiene|habas/i.test(t)) s -= 20;
    s -= (t.match(/\b\w*[a-z][A-Z]\w*\b/g) || []).length * 12; // lixo-OCR: minúscula→MAIÚSCULA dentro da palavra
    const curtos = (t.match(/(^|\s)[A-Z][a-z]?(?=\s|$)/g) || []).length;
    if (curtos > 3) s -= (curtos - 3) * 5;           // excesso de tokens de 1-2 letras = OCR
    return s;
  };
  // PRIORIDADE POR FONTE (dono 2026-06-25): Nutripédia > supermercados do país > OFF/VLM/anterior.
  // O OFF crowdsourced cola a lista PT+ES + frases de marketing → fica MAIS COMPRIDO mas é pior;
  // só entra quando as lojas curadas não têm ingredientes. Dentro do MESMO nível, a pontuação de
  // qualidade desempata (escolhe a loja mais limpa; e no último nível preserva a tradução PT do
  // 'anterior' a vencer um OFF estrangeiro).
  const tier = (f) => (f === 'manual' ? 0 : f === 'catalogo:nutripedia' ? 1 : f.startsWith('catalogo:') ? 2 : 3);
  vivos.sort((a, b) => tier(a.fonte) - tier(b.fonte) || score(b.texto) - score(a.texto));
  return vivos[0];
}

// Alergénios: alimentam os ALERTAS determinísticos do perfil (que trabalham em
// PT) — preferir texto PT a tags cruas do OFF ('en:milk') ou rótulo estrangeiro
// ('Leche'); o valor 'anterior' (tradução LLM) concorre e vence os crus.
export function escolherAlergenios(cands) {
  const vivos = cands.filter((c) => c.texto && String(c.texto).trim() !== '');
  if (!vivos.length) return null;
  const PT = /leite|gl[úu]ten|soja|ovos?\b|frutos de casca|amendoim|peixe|crust[áa]ceos?|s[ée]samo|gergelim|mostarda|aipo|sulfitos?|cevada|trigo|nozes|avel[ãa]|tremo[çc]o|moluscos?|dióxido/i;
  const score = (t) => {
    let s = 0;
    if (PT.test(t)) s += 10;
    if (/[áéíóúâêôãõç]/i.test(t)) s += 2;                     // desempate: 'glúten' > 'gluten'
    s += Math.min((t.match(/,/g) || []).length, 5);           // mais completo ('leite, soja' > 'LEITE')
    if (/\b[a-z]{2}:/.test(t)) s -= 10;                       // tags cruas 'en:milk'
    if (/milk|leche|huevos?|wheat|barley|cebada|orge|soybeans|eggs|fish\b|nuts\b|sulphur|sulphites|lupin\b/i.test(t)) s -= 8;
    if (/[[\]{}"]/.test(t)) s -= 15;                          // lixo serializado ('[{"value":…')
    return s;
  };
  let melhor = vivos[0];
  for (const c of vivos.slice(1)) if (score(String(c.texto)) > score(String(melhor.texto))) melhor = c;
  return melhor;
}

const moda = (valores) => {
  const c = new Map();
  for (const v of valores) if (v) c.set(v, (c.get(v) || 0) + 1);
  return [...c.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] || null;
};

// Rótulos de PACK/embalagem que NÃO são nome de produto (Mercadona "x4 Indivisível", Consum
// "Bipack Indivisible", "Pack 6 Latas"…). Limpa-os do nome; se sobrar lixo, o nome deriva da categoria.
const RE_PACK = /\b(?:bi|tri|multi)?pack\b|\bindivis[ií]ve(?:l|is)\b|\bindivisible\b|\blote\b|\bconjunto\b|\b\d+\s*(?:latas?|unidades?|uds?|un)\b|\bx\s*\d+\b/gi;
function limparPack(nome) {
  if (!nome) return null;
  const s = String(nome).replace(RE_PACK, ' ').replace(/\s{2,}/g, ' ').replace(/^[\s,.-]+|[\s,.-]+$/g, '').trim();
  return s || null;
}
// nome-lixo = nada de substância depois de tirar pack + números (ex.: "x4 Indivisível" → vazio)
const ehNomeLixo = (n) => { const t = limparPack(n); return !t || norm(t).replace(/[0-9]/g, '').trim().length < 3; };
// nome genérico da CATEGORIA (folha PT mais específica): "…,Atum,Atuns em lata,en:Tuna…" → "Atuns em lata"
// Plural→singular da CABEÇA de um rótulo de categoria (preserva acentos e caixa, ao contrário do
// `singularizar` que normaliza). Os rótulos de catálogo vêm no plural ("Atuns em lata", "Moldes"),
// mas o nome de um produto é singular ("Atum em lata"). Cobre as classes que aparecem em categorias.
function singularPt(w) {
  if (/ões$/i.test(w)) return w.replace(/ões$/i, 'ão');   // Limões→Limão
  if (/ns$/i.test(w)) return w.replace(/ns$/i, 'm');       // Atuns→Atum
  if (/[aeiouáéíóúâêôãõ]s$/i.test(w) && w.length > 3) return w.slice(0, -1); // Sardinhas→Sardinha, Pêssegos→Pêssego
  return w;
}
function nomeDaCategoria(categoria) {
  if (!categoria) return null;
  const segs = String(categoria).split(',').map((s) => s.trim()).filter((s) => s && !/^[a-z]{2,3}:/i.test(s));
  let leaf = segs[segs.length - 1];
  if (!leaf || leaf.length < 3) return null;
  leaf = leaf.replace(/^(\S+)/, (w) => singularPt(w)); // "Atuns em lata" → "Atum em lata"
  return tituloProduto(leaf);
}

// ── fusão principal ──────────────────────────────────────────────────────────
// Leitura nova das fotos por cima da guardada, campo a campo: a que falhou ({ erro }) ou só viu a frente do pacote não apaga a
// tabela nutricional que já se tinha (2026-12-24). Nomes sem nenhuma palavra em comum = era outro produto → vale só a nova.
const palavrasDe = (s) => new Set(norm(s || '').split(/[^a-z0-9]+/).filter((w) => w.length > 2));
const cheio = (v) => v != null && v !== '' && !(typeof v === 'object' && !Object.values(v).some((x) => x != null && x !== ''));
export function juntarLeitura(guardada, nova) {
  const boa = (l) => (l && !l.erro ? l : null);
  const a = boa(guardada), n = boa(nova);
  if (!a || !n) return n || a;
  const pa = palavrasDe(`${a.nome} ${a.nome_pt || ''}`), pn = palavrasDe(`${n.nome} ${n.nome_pt || ''}`);
  if (a.nome && n.nome && ![...pn].some((w) => pa.has(w))) return n;
  const r = { ...a };
  for (const [k, v] of Object.entries(n)) if (cheio(v) || !(k in r)) r[k] = v;
  // tabela lida pela metade (ex.: só as calorias, na frente do pacote): completa-se com a guardada
  if (cheio(a.nutricao_100g) && cheio(n.nutricao_100g)) r.nutricao_100g = { ...a.nutricao_100g, ...Object.fromEntries(Object.entries(n.nutricao_100g).filter(([, v]) => v != null)) };
  return r;
}

// Devolve { ficha, fusao } prontos a gravar. `extra`: { off, vlm } trazidos pelo
// chamador (OFF live / leitura de fotos); `atual`: linha produto_ean existente
// (para respeitar campos 'manual' e reaproveitar vlm_json/off_json gravados).
// Normaliza a quantidade/tamanho num valor humano LIMPO ("200 g", "1 L", "12 un"): tira lixo de
// OCR/VLM/fonte (℮, "neto/bruto", parênteses de breakdown "(6x125g)", "gram", "Unidades", unidade com
// letra colada "25 cle"/"150 ge") e fica com a 1.ª medida válida (número + unidade).
export function limparQuantidade(q) {
  if (!q) return null;
  let s = String(q).replace(/℮/g, ' ');
  s = s.replace(/\([^)]*\)/g, ' ');                                            // "(6x125g)" fora
  s = s.replace(/\b(peso\s+)?(neto|net|bruto|gross|escorrido|drained)\b/gi, ' ');
  s = s.replace(/(\d)\s*gram(as|os)?\b/gi, '$1 g');                            // "125 gram" → "125 g"
  s = s.replace(/(\d)\s*uds?\b/gi, '$1 un');                                   // "1ud"/"3 ud" → "1 un"
  s = s.replace(/\b(unidades?|teabags?|tea\s*bags?|saquetas?|saqs?|pieces?|pcs?)\b/gi, 'un');
  // 1.ª medida = número + unidade (tolera letra colada "ge"/"kge"/"cle" e ausência de espaço "0.25kg")
  const m = s.match(/(\d+(?:[.,]\d+)?)\s*(kg|mg|ml|cl|dl|lt|cc|gr|g|l|un)e?\b/i);
  if (m) {
    const u = m[2].toLowerCase();
    const val = parseFloat(m[1].replace(',', '.'));
    if (Number.isFinite(val)) {
      // ARMAZENAMENTO CANÓNICO (dono, 2026-06-28): peso SEMPRE em gramas, volume SEMPRE em ml,
      // contagem em un — para a comparação interna ser trivial. A formatação amiga (≥1 kg→kg,
      // ≥1 L→L) faz-se só na EXIBIÇÃO, com formatarMedida().
      if (u === 'kg') return `${Math.round(val * 1000)} g`;
      if (u === 'mg') return `${String(Math.round(val) / 1000).replace('.', ',')} g`;
      if (u === 'g' || u === 'gr') return `${Math.round(val)} g`;
      if (u === 'l' || u === 'lt') return `${Math.round(val * 1000)} ml`;
      if (u === 'cl') return `${Math.round(val * 10)} ml`;
      if (u === 'dl') return `${Math.round(val * 100)} ml`;
      if (u === 'ml' || u === 'cc') return `${Math.round(val)} ml`;
      if (u === 'un') return `${Math.round(val)} un`;
    }
  }
  // contagem com palavras pelo meio ("20 Pyramid un" → "20 un")
  const un = s.match(/^(\d+)\b/);
  if (un && /\bun\b/i.test(s)) return `${un[1]} un`;
  s = s.replace(/\s+e$/i, '').replace(/\s+/g, ' ').trim();
  return s || null;
}

// EXIBIÇÃO: a partir do valor CANÓNICO (g/ml/un), mostra na unidade amiga — ≥1000 g → kg,
// ≥1000 ml → L; abaixo fica em g/ml (dono, 2026-06-28). Idempotente sobre valores já amigos.
export function formatarMedida(canonica) {
  if (!canonica) return canonica;
  const m = String(canonica).match(/^(\d+(?:[.,]\d+)?)\s*(g|ml|un)$/i);
  if (!m) return canonica;
  const val = parseFloat(m[1].replace(',', '.'));
  if (!Number.isFinite(val)) return canonica;
  const u = m[2].toLowerCase();
  const num = (x) => (Number.isInteger(x) ? String(x) : String(Math.round(x * 1000) / 1000)).replace('.', ',');
  if (u === 'g') return val >= 1000 ? `${num(val / 1000)} kg` : `${Math.round(val)} g`;
  if (u === 'ml') return val >= 1000 ? `${num(val / 1000)} L` : `${Math.round(val)} ml`;
  return `${Math.round(val)} un`;
}

export async function fundirFichaEan(pool, ean, { extra = {}, atual = null } = {}) {
  const [cat] = await pool.query(
    `SELECT fonte, nome, nome_pt, marca, formato, COALESCE(NULLIF(categoria_path,''), categoria) AS categoria,
            nutricao, ingredientes, imagem_url FROM catalogo_produto WHERE ean = ? AND nome IS NOT NULL AND nome <> ''`, [ean]);
  const [[offDump]] = await pool.query('SELECT * FROM off_produto WHERE ean = ?', [ean]);
  // off_full (import 4,5M, 2026-06-15): nutrição em colunas planas + imagem; o dump
  // antigo (off_produto, 27k) raramente traz nutrição — o off_full é o backstop (ex.:
  // ketchup Heinz/Lidl tinham nutrição no OFF mas não no dump antigo).
  const [[offFullRow]] = await pool.query(
    `SELECT nome, marca, quantidade, categoria, ingredientes, alergenios, imagem_url,
            energia_kcal, gordura, gordura_sat, hidratos, acucares, proteinas, sal, fibra
       FROM off_full WHERE ean = ?`, [ean]);
  const parse = parseJsonCol; // fonte única (db.js): trata coluna JSON (objeto) ou string
  // OFF: o resultado LIVE (extra.off ou off_json gravado — já curado, PT quando
  // havia) vence o dump CAMPO A CAMPO; o dump (ES/EN cru) só preenche buracos.
  // (1.º backfill: o dump escondia o off_json e ES/lixo-OCR substituía PT.)
  const offLive = extra.off || (atual?.off_json ? parse(atual.off_json) : null);
  const offDumpNut = parse(offDump?.nutricao);
  const nutOffFull = offFullRow ? {
    energia_kcal: offFullRow.energia_kcal, gordura: offFullRow.gordura, gordura_saturada: offFullRow.gordura_sat,
    hidratos: offFullRow.hidratos, acucares: offFullRow.acucares, proteina: offFullRow.proteinas,
    sal: offFullRow.sal, fibra: offFullRow.fibra,
  } : null;
  const temNut = (n) => n && Object.values(n).some((v) => v != null);
  const offD = (offDump || offFullRow) ? {
    nome: offDump?.nome ?? offFullRow?.nome, nome_pt: offDump?.nome_pt ?? null,
    marca: offDump?.marca ?? offFullRow?.marca, quantidade: offDump?.quantidade ?? offFullRow?.quantidade,
    categoria: offDump?.categoria ?? offFullRow?.categoria,
    ingredientes: offDump?.ingredientes ?? offFullRow?.ingredientes,
    alergenios: offDump?.alergenios ?? offFullRow?.alergenios,
    nutricao_100g: temNut(offDumpNut) ? offDumpNut : (nutOffFull || offDumpNut),
  } : null;
  const off = offLive || offD ? {
    nome: offLive?.nome ?? offD?.nome, nome_pt: offLive?.nome_pt ?? offD?.nome_pt,
    marca: offLive?.marca ?? offD?.marca, quantidade: offLive?.quantidade ?? offD?.quantidade,
    categoria: offLive?.categoria ?? offD?.categoria,
    ingredientes: offLive?.ingredientes ?? offD?.ingredientes, // p/ ficha; na escolha entram os DOIS
    alergenios: offLive?.alergenios || offD?.alergenios,
    // nutrição: a do LIVE só vence se TIVER valores — senão cai para o dump/off_full.
    // (?? deixava um objeto VAZIO {} do off_json antigo bloquear o off_full bom — caso
    // do Leite Meio Gordo: off_full tinha 48kcal mas o {} guardado ganhava.)
    nutricao_100g: temNut(offLive?.nutricao_100g) ? offLive.nutricao_100g : (offD?.nutricao_100g ?? null),
  } : null;
  const vlm = juntarLeitura(atual?.vlm_json ? parse(atual.vlm_json) : null, extra.vlm);
  // ÁRBITRO multimodal (resolve conflito OFF↔VLM olhando as fotos) — vence OFF/VLM mas não o
  // catálogo curado. Só vem preenchido quando houve conflito no /identificar.
  const arbitro = extra.arbitro || null;
  const manual = new Set(Object.entries(parse(atual?.fusao)?.proveniencia || {}).filter(([, f]) => f === 'manual').map(([k]) => k));

  const prov = {}; const div = [];
  const escolhe = (campo, candidatos /* [{valor, fonte}] em ordem de prioridade */) => {
    if (manual.has(campo)) { prov[campo] = 'manual'; return atual?.[campo] ?? null; }
    const vivos = candidatos.filter((c) => c.valor != null && String(c.valor).trim() !== '');
    if (!vivos.length) {
      // NUNCA degradar: sem candidato, o valor já gravado fica (achado do 1.º backfill)
      if (atual?.[campo] != null && String(atual[campo]).trim() !== '') { prov[campo] = 'anterior'; return atual[campo]; }
      return null;
    }
    prov[campo] = vivos[0].fonte;
    const distintos = [...new Set(vivos.map((c) => norm(String(c.valor))))];
    if (distintos.length > 1) div.push({ campo, escolhido: vivos[0].valor, outros: vivos.slice(1).filter((c) => norm(String(c.valor)) !== norm(String(vivos[0].valor))).map((c) => ({ fonte: c.fonte, valor: String(c.valor).slice(0, 120) })) });
    return vivos[0].valor;
  };

  // MARCA: catálogo (moda) > ÁRBITRO (foto) > OFF > VLM
  const marcaCat = moda(cat.map((c) => c.marca));
  const marca = escolhe('marca', [
    { valor: marcaCat, fonte: 'catalogo' },
    { valor: arbitro?.marca, fonte: 'arbitro' },
    { valor: off?.marca, fonte: 'off' },
    { valor: vlm?.marca, fonte: 'vlm' },
  ]);

  // TAMANHO: VLM (rótulo) > OFF > catálogo (formato real)
  const fmtCat = cat.map((c) => c.formato).find((f) => f && !/^\d+ ?un$/i.test(f)) || null;
  const quantidade = escolhe('quantidade', [
    { valor: vlm?.quantidade, fonte: 'vlm' },
    { valor: off?.quantidade, fonte: 'off' },
    { valor: fmtCat, fonte: 'catalogo' },
  ]);

  // NOME: candidatos PT limpos (marca+formato fora) → colapso → consenso
  const candsNome = [];
  for (const c of cat) {
    // nome_pt IGUAL ao nome original não é tradução — é a tradução que falhou e
    // ficou ES gravada (caso "Queso Gouda": entrava como candidato "PT" e vencia)
    if (c.nome_pt && norm(c.nome_pt) !== norm(c.nome)) candsNome.push({ texto: limparNomeProduto(c.nome_pt, marca || c.marca), fonte: c.fonte, traduzido: true });
    if (FONTES_PT.includes(c.fonte)) candsNome.push({ texto: limparNomeProduto(c.nome, marca || c.marca), fonte: c.fonte, traduzido: false });
  }
  // mesmo guard das linhas de catálogo (acima): nome_pt IGUAL ao nome não é tradução
  // (off_produto tem nome_pt="Tomato Ketchup"=nome) — senão ganha o nome estrangeiro
  // a fingir de PT e vence o nome PT real do Continente.
  if (off?.nome_pt && norm(off.nome_pt) !== norm(off.nome)) candsNome.push({ texto: limparNomeProduto(off.nome_pt, marca), fonte: 'off', traduzido: true });
  // O VLM viu o PACOTE REAL → o `nome_pt` dele é a tradução mais fiável (do rótulo, não do OFF).
  // Entra como candidato PT: vence o fallback estrangeiro E a `garantirFichaPT` não re-traduz
  // (o nome já fica PT) — é a "1.ª tradução de graça" pedida ao VLM. (dono, 2026-06-17)
  if (vlm?.nome_pt && norm(vlm.nome_pt) !== norm(vlm.nome || '')) candsNome.push({ texto: limparNomeProduto(vlm.nome_pt, marca), fonte: 'vlm', traduzido: true });
  let nome, nomeEstrangeiro = false;
  if (manual.has('nome')) { nome = atual?.nome ?? null; prov.nome = 'manual'; }
  else if (candsNome.length) {
    nome = escolherNome(candsNome);
    prov.nome = candsNome.find((c) => norm(c.texto) === norm(nome))?.fonte || 'fusao';
  } else if (arbitro?.nome) {
    // sem nome PT de catálogo: o ÁRBITRO (que viu as fotos) resolve OFF↔VLM. Já vem em PT-BR.
    nome = limparNomeProduto(arbitro.nome, marca); prov.nome = 'arbitro';
  } else {
    // nenhum nome PT: melhor estrangeiro (OFF > VLM > catálogo de loja estrangeira,
    // ex. Mercadona-ES/Lidl-FR) — a tradução LLM corre depois. Sem o fallback de
    // catálogo, um produto só-Mercadona-ES/Lidl-FR sem OFF ficava SEM nome.
    const catEstr = cat.map((c) => c.nome).find(Boolean) || null;
    nome = limparNomeProduto(off?.nome || vlm?.nome || catEstr || null, marca);
    prov.nome = off?.nome ? 'off' : vlm?.nome ? 'vlm' : catEstr ? 'catalogo' : null;
    nomeEstrangeiro = !!nome;
    // o nome já gravado DIFERENTE do estrangeiro é (quase de certeza) a tradução
    // LLM da volta anterior — não a perder (caso Passata do 1.º backfill)
    if (nomeEstrangeiro && atual?.nome && norm(atual.nome) !== norm(nome)) {
      nome = atual.nome; prov.nome = 'anterior'; nomeEstrangeiro = false;
    }
    if (!nome && atual?.nome) { nome = atual.nome; prov.nome = 'anterior'; }
  }

  // CATEGORIA: caminho de loja PT mais fundo > OFF > VLM
  const catLoja = cat.filter((c) => FONTES_PT.includes(c.fonte) && c.categoria)
    .sort((a, b) => String(b.categoria).length - String(a.categoria).length
      || String(a.categoria).localeCompare(String(b.categoria)))[0]?.categoria || null;
  const categoria = escolhe('categoria', [
    { valor: catLoja, fonte: 'catalogo' },
    { valor: off?.categoria, fonte: 'off' },
    { valor: vlm?.categoria, fonte: 'vlm' },
  ]);

  // PACK não é nome (dono 2026-06-25, caso atum x4 Mercadona): tira os rótulos de embalagem; se o
  // nome ficar lixo ("Indivisível"), deriva-o da CATEGORIA (ex.: "Atuns em lata"). Se sobrar um nome
  // real (ex.: "Refresco Cola Bipack" → "Refresco Cola"), mantém-no já limpo.
  if (!manual.has('nome') && nome) {
    if (ehNomeLixo(nome)) {
      const ncat = nomeDaCategoria(categoria);
      if (ncat) { nome = ncat; prov.nome = 'categoria'; nomeEstrangeiro = false; } else nome = limparPack(nome);
    } else { const limpo = limparPack(nome); if (limpo && norm(limpo) !== norm(nome)) nome = limpo; }
  }

  // NUTRIÇÃO: catálogo-oficial > OFF > VLM-plausível (decisão do dono)
  const nutCat = cat.map((c) => parse(c.nutricao)).find((n) => n && nutricaoPlausivel(n)) || null;
  const nutOff = off?.nutricao_100g && nutricaoPlausivel(off.nutricao_100g) ? off.nutricao_100g : null;
  const nutVlm = vlm?.nutricao_100g && nutricaoPlausivel(vlm.nutricao_100g) ? vlm.nutricao_100g : null;
  let nutricao = null, nutConfirmada = 1;
  if (manual.has('nutricao')) { nutricao = parse(atual?.nutricao); prov.nutricao = 'manual'; }
  else if (nutCat) { nutricao = nutCat; prov.nutricao = 'catalogo-oficial'; }
  else if (nutOff) { nutricao = nutOff; prov.nutricao = 'off'; }
  else if (nutVlm) { nutricao = nutVlm; prov.nutricao = 'vlm'; nutConfirmada = 0; }
  // cópias antigas do OFF (off_json, off_produto, mercadona-off) ficaram sem hidratos: vêm do off_full
  if (!manual.has('nutricao')) nutricao = completarHidratos(nutricao, nutOffFull);

  // INGREDIENTES: o mais completo (live e dump do OFF concorrem em separado).
  // O valor JÁ GRAVADO concorre como 'anterior': é assim que a tradução LLM
  // (pós-fusão) sobrevive às re-fusões — ganha pela pontuação de língua PT,
  // mas um candidato novo melhor (ex. catálogo PT completo) ainda a bate.
  const ing = manual.has('ingredientes')
    ? { texto: atual?.ingredientes, fonte: 'manual' }
    : escolherIngredientes([
        ...cat.map((c) => ({ texto: c.ingredientes, fonte: `catalogo:${c.fonte}` })),
        { texto: offLive?.ingredientes, fonte: 'off' },
        { texto: offD?.ingredientes, fonte: 'off-dump' },
        { texto: vlm?.ingredientes, fonte: 'vlm' },
        { texto: atual?.ingredientes, fonte: 'anterior' },
      ]);
  if (ing) prov.ingredientes = ing.fonte;

  let alergenios = null;
  if (manual.has('alergenios')) { alergenios = atual?.alergenios ?? null; prov.alergenios = 'manual'; }
  else {
    const alg = escolherAlergenios([
      { texto: off?.alergenios, fonte: 'off' },
      { texto: vlm?.alergenios, fonte: 'vlm' },
      { texto: atual?.alergenios, fonte: 'anterior' },
    ]);
    if (alg) { alergenios = alg.texto; prov.alergenios = alg.fonte; }
  }
  const validade = escolhe('validade', [{ valor: vlm?.validade, fonte: 'vlm' }]);
  // IMAGEM na ficha (centralizar): loja PT curada > qualquer loja > off_full > a já gravada.
  // O read consome daqui em vez de ir ao catálogo/off_full a cada scan.
  const imagem = (manual.has('imagem_url') ? atual?.imagem_url : null)
    || cat.find((c) => FONTES_PT.includes(c.fonte) && c.imagem_url)?.imagem_url
    || cat.find((c) => c.imagem_url)?.imagem_url
    || offFullRow?.imagem_url || atual?.imagem_url || null;
  if (imagem) prov.imagem_url = imagem === atual?.imagem_url ? (prov.imagem_url || 'anterior') : 'catalogo/off';

  const fontesHash = createHash('sha1').update(JSON.stringify({ cat, off, vlm })).digest('base64').slice(0, 16);
  return {
    ficha: {
      nome: nome ? tituloProduto(nome) : null, marca: marca ? tituloProduto(marca) : null,
      // ℮ (símbolo "quantidade estimada" do rótulo) vira "e" no VLM → fora; + unidade com letra
      // colada ("25 cle"→"25 cl", "1 kge"→"1 kg", "125 gram"→"125 g") — lixo de OCR/VLM/fonte.
      quantidade: limparQuantidade(quantidade),
      categoria: categoria ? String(categoria).slice(0, 255) : null, // cap da coluna — senão re-fusões "mudam" sempre
      ingredientes: ing?.texto || null, alergenios: alergenios || null, validade: validade || null,
      nutricao, nutricao_confirmada: nutConfirmada, imagem_url: imagem || null,
    },
    fusao: { proveniencia: prov, divergencias: div, fontes_hash: fontesHash, fundido_em: new Date().toISOString().slice(0, 19) },
    nomeEstrangeiro, off, vlm,
  };
}
