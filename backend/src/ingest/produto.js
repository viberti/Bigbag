// Identificação/enriquecimento de produto a partir de FOTOS dos rótulos + EAN.
// Duas fontes: (1) VLM sobre as fotos — descobre o máximo possível; (2) OFF pelo
// EAN — dados autoritativos se o produto existir na base. Devolve ambos para
// comparar (ambiente de teste). Ver docs/Visao_Conselheiro_Saude_Alimentar.md.
import { config } from '../config.js';
import { parseJsonLoose } from './extract.js';
import { getPool, parseJsonCol } from '../db.js';
import { registrarCusto } from '../custo.js';
import { comReserva } from '../modelos.js';
import { nutricaoGenerica } from '../normaliza/taco.js';

const PROMPT = `És um extrator de RÓTULOS de produtos de supermercado. Vês uma ou mais fotos do MESMO produto, possivelmente de FACES DIFERENTES (frente, verso, lista de ingredientes, tabela nutricional, código de barras, fundo/aba com a validade). COMBINA a informação de todas as fotos. Descobre o MÁXIMO possível e devolve SÓ um objeto JSON, sem texto à volta:
{
  "nome": string|null,            // nome do produto como na embalagem (na língua do rótulo)
  "nome_pt": string|null,         // o "nome" traduzido para PT-BR (VER REGRAS); = nome se já estiver em PT
  "idioma": string|null,          // idioma do texto do rótulo (código curto: pt, es, fr, en, de, it…)
  "marca": string|null,
  "quantidade": string|null,      // peso/volume LÍQUIDO (ex.: "500 g", "1 L", "4 x 125 g")
  "ean": string|null,             // os DÍGITOS do código de barras, se visível na foto
  "categoria": string|null,       // tipo de produto (ex.: "iogurte grego", "bolacha digestive", "leite UHT")
  "tipo_no_pacote": string|null,  // o texto de TIPO que o FABRICANTE imprimiu, VERBATIM (VER REGRAS)
  "tipo_inferido": {              // o teu JUÍZO do que é o produto, COM a evidência (VER REGRAS)
    "tipo": string|null,          // ex.: "massa seca", "achocolatado em pó", "anchovas em conserva", "detergente"
    "evidencia": string|null      // o que te levou lá (texto do pacote + forma visível + uso/cozedura)
  },
  "termos_busca": [string]|null,  // 2-5 palavras-chave p/ ENCONTRAR este produto noutra base (VER REGRAS)
  "ingredientes": string|null,    // VER REGRAS ABAIXO
  "alergenios": string|null,      // alergénios destacados (ex.: "leite, glúten")
  "validade": string|null,        // texto da validade como impresso (VER REGRAS)
  "validade_iso": string|null,    // a MESMA data normalizada: "AAAA-MM-DD", ou "AAAA-MM" se só houver mês/ano
  "nutricao_100g": {              // valores POR 100 g/ml; null o que não estiver legível
    "energia_kcal": number|null, "gordura": number|null, "gordura_saturada": number|null,
    "hidratos": number|null, "acucares": number|null, "proteina": number|null, "sal": number|null, "fibra": number|null
  }
}

REGRAS DA VALIDADE (importante):
- Procura a data junto a: "Validade", "Val.", "VAL", "Consumir até", "Cons. de preferência antes de", "Cons. pref.", "Best before", "BB", "EXP", "Use by".
- NÃO confundas com o LOTE ("Lote", "L", "LOT") nem com a data de FABRICO/produção/embalamento. O lote costuma vir colado a um código alfanumérico; ignora-o.
- Se houver VÁRIAS datas, a validade é a marcada como tal (ou, na dúvida, a mais TARDIA).
- Formatos comuns: "DD/MM/AAAA", "DD-MM-AA", "DD.MM.AAAA", "MM/AAAA", "fim de <mês> AAAA". Em "validade" mete o texto tal como impresso; em "validade_iso" mete a data normalizada (AAAA-MM-DD; usa AAAA-MM se só houver mês e ano).
- Se não vires nenhuma data de validade nas fotos, mete null nos dois campos (não inventes).

REGRAS DOS INGREDIENTES (importante):
- Transcreve a lista COMPLETA e VERBATIM, na ordem impressa, INCLUINDO percentagens (ex.: "tomate 90%") e sub-ingredientes entre parênteses.
- NÃO resumas, NÃO traduzas, NÃO omitas itens, NÃO reordenes. Copia o texto.
- Se a lista aparecer em VÁRIAS línguas, usa a versão PORTUGUESA (PT-PT); se não houver, a que estiver.
- Mantém o destaque dos alergénios (MAIÚSCULAS/negrito) tal como aparece no rótulo, e repete-os em "alergenios".
- Se a lista de ingredientes não estiver visível/legível em nenhuma foto, mete null (não inventes ingredientes a partir do nome do produto).

REGRAS DO TIPO (importante — ajuda a classificar o produto, sobretudo quando o NOME é ambíguo):
- "tipo_no_pacote": COPIA, tal como impresso, qualquer DECLARAÇÃO DE TIPO que o fabricante ponha na embalagem — ex.: "Massa Alimentícia", "Pasta alimenticia de calidad superior", "Bebida de aveia", "Detergente para loiça", "Azeite virgem extra", "Cacao soluble". É o tipo nas PALAVRAS DO FABRICANTE. null se não houver nenhuma.
- "tipo_inferido.tipo": na tua melhor leitura, que TIPO de produto é isto (curto e concreto). "tipo_inferido.evidencia": o que te levou lá — junta os sinais que viste: o texto declarado, a FORMA visível do produto (ex.: pérolas/forminhas de massa, pó, líquido), e pistas de USO/COZEDURA ("12-14 min" + panela → massa/arroz; "dissolver no leite" → achocolatado).
- IMPORTANTE: o teu juízo do tipo NÃO altera o "nome" nem a "marca" — esses são o que ESTÁ ESCRITO; o tipo é a tua leitura à PARTE. Ex.: se o nome é "Pérolas" e vês "massa alimentícia/sêmola de trigo", o "nome" continua "Pérolas" e o tipo vai para "tipo_no_pacote"/"tipo_inferido".
- Não inventes um tipo a partir só do nome se a embalagem não der pistas; null é válido.

REGRAS DOS TERMOS DE BUSCA (para CASAR este produto com o MESMO produto noutra base):
- Dá 2-5 PALAVRAS-CHAVE que melhor o identificariam numa busca: o substantivo-cabeça (o que É: "achocolatado", "creme barrar", "bolacha") + o(s) qualificador(es) distintivo(s) (sabor/variedade: "morango", "integral", "sem lactose").
- MINÚSCULAS. NÃO incluas: peso/volume/contagem, palavras de marketing ("novo", "promoção", "edição especial", "+ grátis", "leve mais pague menos"), nem a MARCA (já vai em "marca").
- É o conjunto MÍNIMO de palavras que numa busca achariam este produto noutra loja — corta o ruído da embalagem. Ex.: "Fortificante Ovomaltine 400g" → ["achocolatado"]; "Creme Vegetal Becel Original 250g" → ["creme","barrar","vegetal"].

REGRA DO IDIOMA E DA TRADUÇÃO (importante — tu vês o pacote REAL, és a melhor fonte para traduzir):
- "idioma": o idioma PREDOMINANTE do texto do rótulo (código curto: pt, es, fr, en, de, it…).
- "nome_pt": o "nome" traduzido para PORTUGUÊS DO BRASIL. Traduz as palavras DESCRITIVAS (ex.: "Queso"→"Queijo", "Geschnitten"→"Fatiado", "Sparkling"→"com gás"), mas NÃO traduzas MARCAS nem denominações próprias (Mozzarella, Gorgonzola, Hacendado). Se o nome JÁ estiver em português, repete-o EXATAMENTE igual.
- CUIDADO a NÃO trocar o TIPO do produto: "Queso"=queijo (NUNCA "ovo"), "Leche"=leite, "Atún"=atum. O nome_pt tem de ser o MESMO produto que vês na foto.

Não inventes — null no que não conseguires ler com confiança. Só o JSON.`;

// VLM sobre N fotos do mesmo produto. fotos: [{ base64, mime }].
// `contexto.marcaProvavel`: marca derivada do PREFIXO do EAN (ean_empresa, coerência alta).
// Entra como PISTA para confirmar/desempatar — NUNCA para assumir (o rótulo manda).
export async function extrairProdutoFotos(fotos, { timeoutMs, contexto } = {}) {
  const pista = contexto?.marcaProvavel
    ? `\n\nPISTA (vem do CÓDIGO DE BARRAS escaneado, NÃO do rótulo — usa só para CONFIRMAR/desempatar): a marca provável deste código é "${contexto.marcaProvavel}". Se bater com o que vês, confirma; se o pacote mostrar OUTRA marca, escreve a do PACOTE (o rótulo manda).`
    : '';
  const content = [
    { type: 'text', text: PROMPT + pista },
    ...fotos.map((f) => ({ type: 'image_url', image_url: { url: `data:${f.mime};base64,${f.base64}` } })),
  ];
  // RETRY (2 tentativas): o VLM é não-determinístico e ÀS VEZES devolve JSON malformado
  // (truncado/aspas mal-escapadas) → uma única falha de parse matava TODA a identificação por
  // foto (caso real: ficha caía de volta no OFF errado). Mesmo padrão do avaliarParaPerfil.
  let ultimoErro;
  for (let tent = 0; tent < 2; tent++) {
    const ctrl = new AbortController();
    const to = setTimeout(() => ctrl.abort(), timeoutMs || 40000);
    try {
      const res = await fetch('https://openrouter.ai/api/v1/chat/completions', {
        method: 'POST',
        headers: { Authorization: `Bearer ${config.openrouter.apiKey}`, 'Content-Type': 'application/json', 'X-Title': 'Bigbag' },
        body: JSON.stringify({ ...comReserva(config.openrouter.modelExtracao), messages: [{ role: 'user', content }], response_format: { type: 'json_object' }, usage: { include: true } }),
        signal: ctrl.signal,
      });
      if (!res.ok) throw new Error(`OpenRouter ${res.status}`);
      const data = await res.json();
      registrarCusto({ contexto: 'identificar_foto', modelo: data.model, usage: data.usage });
      const dados = parseJsonLoose(data.choices?.[0]?.message?.content ?? '{}'); // parse falhado → retry
      return { dados, custo: Number(data.usage?.cost) || 0 };
    } catch (e) { ultimoErro = e; } finally { clearTimeout(to); }
  }
  throw ultimoErro;
}

// ÁRBITRO MULTIMODAL de NOME/MARCA (dono, 2026-06-16): quando o OFF e o VLM DISCORDAM no
// nome/marca, em vez de uma regra fixa de prioridade, um VLM OLHA PARA AS FOTOS do pacote (a
// verdade) + os dois textos e decide qual é o NOME e qual é a MARCA — resolve trocas (OFF com
// nome↔marca invertidos) e genéricos em QUALQUER língua (ex.: 'Sauerkraut' no campo marca).
// Só corre no CONFLITO (barato à escala). Retry 2x (VLM às vezes devolve JSON malformado).
const PROMPT_ARBITRO = `Vês as FOTOS do pacote de UM produto alimentar e o NOME/MARCA que duas fontes leram e que DISCORDAM: (A) base pública Open Food Facts (dados de utilizadores — ÀS VEZES com o nome e a marca TROCADOS, ou um TIPO de alimento metido no campo da marca) e (B) outra leitura por IA. OLHA PARA O PACOTE NAS FOTOS e decide, com base no que VÊS, qual é o NOME do produto e qual é a MARCA (o fabricante/insígnia impressos no pacote). REGRAS: a MARCA é o fabricante (ex.: Nestlé, All Seasons, Continente); o NOME descreve o produto (ex.: Chucrute, Iogurte Grego). Uma palavra que é um TIPO de alimento (chucrute, iogurte, leite, atum…) NUNCA é marca. Se as fontes estão trocadas, corrige pelo que vês. O NOME em português do Brasil; NÃO traduzas a MARCA; os textos são pistas, a FOTO manda. Devolve SÓ JSON: {"nome": string, "marca": string|null, "confianca": "alta"|"media"|"baixa"}`;

export async function arbitrarMarcaNome({ off, vlm, fotos }, { timeoutMs } = {}) {
  if (!fotos?.length) throw new Error('arbitro sem fotos');
  const linhas = [];
  if (off) linhas.push(`Fonte A (base pública): nome="${off.nome || ''}", marca="${off.marca || ''}"`);
  if (vlm) linhas.push(`Fonte B (IA): nome="${vlm.nome || ''}", marca="${vlm.marca || ''}"${Array.isArray(vlm.termos_busca) && vlm.termos_busca.length ? `, termos=${JSON.stringify(vlm.termos_busca)}` : ''}`);
  const content = [
    { type: 'text', text: PROMPT_ARBITRO + '\n\nLeituras das fontes:\n' + linhas.join('\n') },
    ...fotos.map((f) => ({ type: 'image_url', image_url: { url: `data:${f.mime};base64,${f.base64}` } })),
  ];
  let ultimoErro;
  for (let tent = 0; tent < 2; tent++) {
    const ctrl = new AbortController();
    const to = setTimeout(() => ctrl.abort(), timeoutMs || 30000);
    try {
      const res = await fetch('https://openrouter.ai/api/v1/chat/completions', {
        method: 'POST',
        headers: { Authorization: `Bearer ${config.openrouter.apiKey}`, 'Content-Type': 'application/json', 'X-Title': 'Bigbag' },
        body: JSON.stringify({ ...comReserva(config.openrouter.modelExtracao), messages: [{ role: 'user', content }], response_format: { type: 'json_object' }, usage: { include: true } }),
        signal: ctrl.signal,
      });
      if (!res.ok) throw new Error(`OpenRouter ${res.status}`);
      const data = await res.json();
      registrarCusto({ contexto: 'arbitro_marca', modelo: data.model, usage: data.usage });
      const d = parseJsonLoose(data.choices?.[0]?.message?.content ?? '{}');
      return { nome: d.nome || null, marca: d.marca || null, confianca: d.confianca || null, custo: Number(data.usage?.cost) || 0 };
    } catch (e) { ultimoErro = e; } finally { clearTimeout(to); }
  }
  throw ultimoErro;
}

const PROMPT_ANALISE = `És um documentalista de nutrição. Recebes os dados de UM produto alimentar (nome, categoria, ingredientes, nutrição por 100 g, e Nutri-Score/NOVA quando existirem). Produz uma análise FACTUAL e NÃO CLÍNICA — só factos sobre o produto, SEM conselhos médicos, diagnósticos nem recomendações personalizadas. Idioma: português do Brasil (trata o leitor por "você"). Devolve SÓ um objeto JSON:
{
  "resumo": string,                          // 1-2 frases, linguagem simples: do que se trata
  "nivel_processamento": {
    "nova": 1|2|3|4|null,                     // grupo NOVA (usa o fornecido se existir)
    "rotulo": string,                         // ex.: "ultraprocessado", "processado", "in natura"
    "porque": string                          // 1 frase factual
  },
  "nutriscore": { "grau": "A"|"B"|"C"|"D"|"E"|null, "porque": string },  // explica pelos NUTRIENTES (ver regras)
  "ingredientes": [                           // UM objeto por ingrediente, na ordem do rótulo
    {
      "nome": string,
      "tipo": string,                         // ex.: "base", "regulador de acidez", "estabilizador", "conservante", "antiaglomerante"
      "e_numero": string|null,                // o E-número do aditivo (ver regras)
      "funcao": string,                       // para que serve, 1 frase simples
      "origem": string|null,                  // ex.: "alga", "leguminosa", "mineral", "leite"
      "nota": string|null                     // facto relevante, se houver (ex.: "fonte de fósforo adicionado")
    }
  ],
  "alergenios": [string],
  "destaques": [                              // factos que saltam à vista
    { "tom": "atencao"|"bom"|"neutro", "texto": string }   // ex.: sal alto, gordura saturada, nº de aditivos, fósforo adicionado, sem açúcar adicionado
  ],
  "parecer": string                           // VER REGRAS (comentário estilo nutricionista)
}
Regras:
- E-NÚMEROS: para aditivos bem conhecidos, INCLUI o E-número correto (ex.: ácido cítrico→E330, fosfato dissódico→E339, citrato trissódico→E331, fosfato tricálcico→E341, agar-agar→E406, farinha de sementes de alfarroba/goma de alfarroba→E410, goma de tara→E417, sorbato de potássio→E202). Usa null SÓ para ingredientes que não são aditivos com E-número (leite, nata, sal, água, fermentos) ou se realmente desconheceres.
- NUTRI-SCORE: usa o grau fornecido se existir; no "porque", explica-o pelos NUTRIENTES concretos (ex.: "penalizado pela gordura saturada alta e pelo sal; pouca fibra/proteína a compensar"). Se não for fornecido, estima e di-lo.
- NOVA: usa o fornecido se existir; senão deriva (presença de aditivos cosméticos → 4).
- PARECER: NO MÁXIMO 3 frases curtas (cabe em ~7 linhas no telemóvel). Tom de CONVERSA, como um amigo que por acaso é nutricionista a comentar contigo — descontraído, direto e humano. Diz só o essencial: o que é, 1 ponto menos bom E 1 ponto bom (sempre os dois). Trata por "você". PROIBIDO arranques e fechos professorais ("É importante notar…", "Vale lembrar…", "para fazer escolhas informadas…") — entra logo no assunto. Sem prescrever ("deve evitar"), sem julgar, sem diagnóstico. Exemplo do REGISTO certo (não copies, é só o tom): "Esse aqui é um queijo de barrar bem cremoso. O lado fraco é que carrega bastante gordura saturada, sal e uma boa lista de aditivos pra ficar com essa textura — em compensação, te dá uma proteína bacana."
- Sê factual, nunca prescritivo (nada de "deve evitar"/"é saudável"). Só o JSON.`;

// Análise FACTUAL (não clínica) de um produto a partir dos dados consolidados.
// p: { nome, categoria, ingredientes, nutricao_100g, nutriscore, nova }.
export async function analisarProduto(p, { timeoutMs } = {}) {
  const payload = {
    nome: p.nome || null,
    categoria: p.categoria || null,
    ingredientes: p.ingredientes || null,
    nutricao_100g: p.nutricao_100g || null,
    nutriscore: p.nutriscore || null,
    nova: p.nova ?? null,
  };
  const ctrl = new AbortController();
  const to = setTimeout(() => ctrl.abort(), timeoutMs || 30000);
  try {
    const res = await fetch('https://openrouter.ai/api/v1/chat/completions', {
      method: 'POST',
      headers: { Authorization: `Bearer ${config.openrouter.apiKey}`, 'Content-Type': 'application/json', 'X-Title': 'Bigbag' },
      body: JSON.stringify({
        ...comReserva(config.openrouter.modelConsulta),
        messages: [
          { role: 'system', content: PROMPT_ANALISE },
          { role: 'user', content: 'Dados do produto:\n' + JSON.stringify(payload, null, 2) },
        ],
        response_format: { type: 'json_object' },
        usage: { include: true },
      }),
      signal: ctrl.signal,
    });
    if (!res.ok) throw new Error(`OpenRouter ${res.status}`);
    const data = await res.json();
    registrarCusto({ contexto: 'analise_produto', modelo: data.model, usage: data.usage });
    const analise = parseJsonLoose(data.choices?.[0]?.message?.content ?? '{}');
    return { analise, custo: Number(data.usage?.cost) || 0 };
  } finally {
    clearTimeout(to);
  }
}

const PROMPT_CARACT = `És uma base de composição de alimentos. Recebes o NOME de um produto de supermercado (em português) e classificas + dás a nutrição típica. Devolve SÓ JSON:
{
  "tipo": "fresco" | "basico" | "processado",
  "alimento": string,              // alimento genérico identificado (ex.: "banana", "arroz cozido", "pão de forma")
  "categoria": string,
  "nutricao_100g": {               // por 100 g
    "energia_kcal": number|null, "gordura": number|null, "gordura_saturada": number|null,
    "hidratos": number|null, "acucares": number|null, "proteina": number|null, "sal": number|null, "fibra": number|null
  }
}
Regras de TIPO (decide pela NATUREZA do alimento, não pela embalagem nem por ter código de barras):
- "fresco" = alimento inteiro/minimamente processado, vendido a peso/unidade, SEM rótulo: fruta, legume, hortaliça, carne/peixe fresco, ovos, frutos secos/leguminosas a granel.
- "basico" = staple/commodity cuja nutrição é PADRÃO da classe (NÃO varia com a marca), mesmo que embalado: arroz, massa/esparguete simples, farinha, pão e padaria (pão de forma, baguete, broa, croissant, pão de deus), aveia/flocos naturais, leguminosas secas, frutos secos ao natural, açúcar, sal, azeite/óleo simples.
- "processado" = embalado de MARCA/RECEITA onde a nutrição VARIA (iogurte, queijo, bolacha, cereais de pequeno-almoço de marca/açucarados, conserva, refeição pronta, charcutaria, molho composto, snack, bebida…).
Para "fresco" e "basico": dá os valores TÍPICOS por 100 g (bem conhecidos das tabelas de composição). Para "processado": mete TODOS os campos de nutricao_100g a NULL — a nutrição vem do rótulo, não inventes.
Na dúvida entre basico e processado, escolhe "processado".
Só o JSON.`;

// Classifica um produto pelo NOME (fresco vs. embalado) e, se fresco, devolve a
// nutrição típica por 100 g (sem precisar de EAN nem rótulo).
export async function caracterizarProdutoNome(nome, { timeoutMs } = {}) {
  // 1 retry: o LLM às vezes devolve JSON truncado ("Unexpected end of JSON input").
  let ultimoErro;
  for (let tent = 0; tent < 2; tent++) {
    const ctrl = new AbortController();
    const to = setTimeout(() => ctrl.abort(), timeoutMs || 20000);
    try {
      const res = await fetch('https://openrouter.ai/api/v1/chat/completions', {
        method: 'POST',
        headers: { Authorization: `Bearer ${config.openrouter.apiKey}`, 'Content-Type': 'application/json', 'X-Title': 'Bigbag' },
        body: JSON.stringify({
          ...comReserva(config.openrouter.modelConsulta),
          messages: [{ role: 'system', content: PROMPT_CARACT }, { role: 'user', content: `Produto: "${nome}"` }],
          response_format: { type: 'json_object' },
          usage: { include: true },
        }),
        signal: ctrl.signal,
      });
      if (!res.ok) throw new Error(`OpenRouter ${res.status}`);
      const data = await res.json();
      registrarCusto({ contexto: 'caracterizar', modelo: data.model, usage: data.usage });
      const dados = parseJsonLoose(data.choices?.[0]?.message?.content ?? '{}');
      if (dados.tipo !== 'fresco' && dados.tipo !== 'basico') dados.nutricao_100g = null; // só processado-de-marca é que vem do rótulo
      return { dados, custo: Number(data.usage?.cost) || 0 };
    } catch (e) {
      ultimoErro = e;
    } finally {
      clearTimeout(to);
    }
  }
  throw ultimoErro;
}

// Garante a caracterização genérica (nutrição-por-NOME) de um SKU, com CACHE em
// produto_generico: chama o LLM SÓ na 1.ª vez; nas seguintes devolve o que está
// guardado. É a cache partilhada por SKU (o mesmo produto = uma entrada). Usada
// pelo fluxo da foto/identificação para frescos sem EAN (ex.: "fraldinha").
export async function garantirGenericoSku(pool, skuId, nome) {
  if (!skuId) return null;
  const [[g]] = await pool.query(
    'SELECT tipo, alimento, categoria, nutricao FROM produto_generico WHERE sku_id = ?', [skuId]);
  if (g) {
    const nut = typeof g.nutricao === 'string' ? parseJsonLoose(g.nutricao) : g.nutricao;
    return { tipo: g.tipo, alimento: g.alimento, categoria: g.categoria, nutricao_100g: nut || null, cacheada: true, custo: 0 };
  }
  if (!nome) return null;
  const { dados, custo } = await caracterizarProdutoNome(nome);
  const tipo = ['fresco', 'basico'].includes(dados.tipo) ? dados.tipo : 'processado';
  // Composição oficial (TACO BR + FAO/INFOODS peixes/leguminosas): se houver alimento genérico
  // correspondente, a sua nutrição por 100g substitui a ESTIMATIVA do LLM (dados reais > guess).
  // Grátis; cobre arroz/feijão/frango/frutas/pescados… que o OFF/retalho BR não tem. O LLM continua
  // a dar tipo/alimento/categoria. fonte = 'taco' | 'fao'.
  const gen = await nutricaoGenerica(pool, dados.alimento || nome).catch(() => null);
  const nutricao = gen?.nutricao_100g || dados.nutricao_100g || null;
  const modelo = gen ? gen.fonte : config.openrouter.modelConsulta;
  await pool.query(
    `INSERT INTO produto_generico (sku_id, tipo, alimento, categoria, nutricao, modelo) VALUES (?,?,?,?,?,?)
       ON DUPLICATE KEY UPDATE tipo=VALUES(tipo), alimento=VALUES(alimento), categoria=VALUES(categoria), nutricao=VALUES(nutricao), modelo=VALUES(modelo)`,
    [skuId, tipo, dados.alimento || null, dados.categoria || null,
      nutricao ? JSON.stringify(nutricao) : null, modelo],
  );
  return { tipo, alimento: dados.alimento || null, categoria: dados.categoria || null, nutricao_100g: nutricao, cacheada: false, custo, fonte_nutricao: gen ? gen.fonte : 'llm' };
}

const PROMPT_NOME = `És um normalizador de nomes de produtos de supermercado. Recebes VÁRIAS variantes do nome do MESMO produto (de talões, rótulos e bases de dados — podem estar em línguas diferentes, em MAIÚSCULAS, abreviadas ou com códigos). Escolhe/compõe o MELHOR nome canónico em PORTUGUÊS. Devolve SÓ JSON: {"nome": string}.
Regras:
- Português (PT). Capitalização normal: Primeira Letra Maiúscula nas palavras principais (minúsculas em "de/da/do/com/e/para").
- SEM códigos de loja, SEM quantidades/pesos/embalagem (ex.: "2KG", "X4", "TP 25", "500 G").
- NOME GENÉRICO (de FAMÍLIA): NÃO incluas a MARCA comercial (fabricante ou marca-de-loja: Heinz, Mythos, SerraMel, Hacendado, Continente, Milbona, Kania…). O nome normalizado é a FAMÍLIA que engloba VÁRIAS marcas e tamanhos — o mesmo nome serve produtos de lojas diferentes. Ex.: "Ketchup" (NÃO "Ketchup Heinz"), "Iogurte Grego Natural" (NÃO "... Mythos"), "Doce de Leite" (NÃO "... Chimbote").
- Mantém o TIPO e a VARIEDADE que DEFINEM a família (ex.: "Grego", "Ligeiro", "Biológico", "Curado 7 Meses", "de Rosmaninho", "Grana Padano" — este é um tipo de queijo, não uma marca). Só a MARCA comercial é que sai.
- Claro e natural. Se uma das variantes já for um bom nome PT genérico, usa-a (limpa).
- Só o JSON.`;

// Sugere o melhor nome canónico GENÉRICO (PT, sem marca) das variantes de nome.
export async function sugerirNomeCanonico(variantes, { timeoutMs } = {}) {
  const lista = [...new Set((variantes || []).map((v) => String(v || '').trim()).filter(Boolean))];
  if (!lista.length) return { nome: null, custo: 0 };
  const ctrl = new AbortController();
  const to = setTimeout(() => ctrl.abort(), timeoutMs || 20000);
  try {
    const res = await fetch('https://openrouter.ai/api/v1/chat/completions', {
      method: 'POST',
      headers: { Authorization: `Bearer ${config.openrouter.apiKey}`, 'Content-Type': 'application/json', 'X-Title': 'Bigbag' },
      body: JSON.stringify({
        ...comReserva(config.openrouter.modelConsulta),
        messages: [{ role: 'system', content: PROMPT_NOME }, { role: 'user', content: 'Variantes:\n- ' + lista.join('\n- ') }],
        response_format: { type: 'json_object' },
        usage: { include: true },
      }),
      signal: ctrl.signal,
    });
    if (!res.ok) throw new Error(`OpenRouter ${res.status}`);
    const data = await res.json();
    registrarCusto({ contexto: 'sugerir_nome', modelo: data.model, usage: data.usage });
    const j = parseJsonLoose(data.choices?.[0]?.message?.content ?? '{}');
    return { nome: (j.nome || '').trim() || null, custo: Number(data.usage?.cost) || 0 };
  } finally {
    clearTimeout(to);
  }
}

// Lê os DÍGITOS do código de barras de uma foto (fallback quando o scanner ao vivo
// falha — ex.: telemóvel antigo). foto: { base64, mime }. O chamador valida o EAN.
export async function lerEanDeFoto(foto, { timeoutMs } = {}) {
  const content = [
    { type: 'text', text: 'Vês a foto de um CÓDIGO DE BARRAS de um produto de supermercado. Devolve SÓ os DÍGITOS do número impresso (EAN-13, EAN-8 ou UPC), lendo com atenção dígito a dígito. JSON: {"ean": string|null}. null se não der para ler.' },
    { type: 'image_url', image_url: { url: `data:${foto.mime};base64,${foto.base64}` } },
  ];
  const ctrl = new AbortController();
  const to = setTimeout(() => ctrl.abort(), timeoutMs || 25000);
  try {
    const res = await fetch('https://openrouter.ai/api/v1/chat/completions', {
      method: 'POST',
      headers: { Authorization: `Bearer ${config.openrouter.apiKey}`, 'Content-Type': 'application/json', 'X-Title': 'Bigbag' },
      body: JSON.stringify({ ...comReserva(config.openrouter.modelExtracao), messages: [{ role: 'user', content }], response_format: { type: 'json_object' }, usage: { include: true } }),
      signal: ctrl.signal,
    });
    if (!res.ok) throw new Error(`OpenRouter ${res.status}`);
    const data = await res.json();
    registrarCusto({ contexto: 'ler_ean_foto', modelo: data.model, usage: data.usage });
    const dados = parseJsonLoose(data.choices?.[0]?.message?.content ?? '{}');
    return { ean: dados.ean ? String(dados.ean).replace(/\D/g, '') : null, custo: Number(data.usage?.cost) || 0 };
  } finally {
    clearTimeout(to);
  }
}

// Classifica uma foto da câmara: TALÃO, PRODUTO (embalagem) ou outro. Se produto,
// extrai nome/marca/EAN(se legível). Para a câmara "inteligente" do rodapé.
export async function analisarFotoProduto(foto, { timeoutMs } = {}) {
  const content = [
    { type: 'text', text: `Classifica esta imagem. Devolve SÓ JSON:
- se for um TALÃO/recibo de supermercado: {"tipo":"talao"}
- se for a FOTO de UM PRODUTO (embalagem/rótulo de um único artigo): {"tipo":"produto","nome":string,"marca":string|null,"ean":string|null,"categoria":string|null}  (ean = dígitos do código de barras SE legíveis, senão null)
- outra coisa qualquer: {"tipo":"outro"}` },
    { type: 'image_url', image_url: { url: `data:${foto.mime};base64,${foto.base64}` } },
  ];
  const ctrl = new AbortController();
  const to = setTimeout(() => ctrl.abort(), timeoutMs || 25000);
  try {
    const res = await fetch('https://openrouter.ai/api/v1/chat/completions', {
      method: 'POST',
      headers: { Authorization: `Bearer ${config.openrouter.apiKey}`, 'Content-Type': 'application/json', 'X-Title': 'Bigbag' },
      body: JSON.stringify({ ...comReserva(config.openrouter.modelExtracao), messages: [{ role: 'user', content }], response_format: { type: 'json_object' }, usage: { include: true } }),
      signal: ctrl.signal,
    });
    if (!res.ok) throw new Error(`OpenRouter ${res.status}`);
    const data = await res.json();
    registrarCusto({ contexto: 'analise_foto', modelo: data.model, usage: data.usage });
    return { dados: parseJsonLoose(data.choices?.[0]?.message?.content ?? '{}'), custo: Number(data.usage?.cost) || 0 };
  } finally {
    clearTimeout(to);
  }
}

// Procura no Open Food Facts por NOME (texto) e devolve o EAN do melhor resultado.
export async function buscarOffPorNome(query) {
  const q = String(query || '').trim();
  if (q.length < 3) return null;
  try {
    const u = `https://world.openfoodfacts.org/cgi/search.pl?search_terms=${encodeURIComponent(q)}&search_simple=1&action=process&json=1&page_size=3&fields=code,product_name,brands`;
    const r = await fetch(u, { headers: { 'User-Agent': 'Bigbag/0.1 (laboratorio pessoal)' } });
    const j = await r.json();
    const p = (j.products || []).find((x) => x.code && /^\d{8,14}$/.test(String(x.code)));
    return p ? String(p.code) : null;
  } catch {
    return null;
  }
}

// Valida o dígito verificador de um código GTIN (EAN-8/UPC-12/EAN-13/GTIN-14).
// Apanha a maioria dos erros de leitura do VLM (ex.: 1.º dígito 4→2) sem internet.
export function eanValido(cod) {
  const s = String(cod || '').replace(/\D/g, '');
  if (![8, 12, 13, 14].includes(s.length)) return false;
  const d = s.split('').map(Number);
  const check = d.pop();
  let sum = 0;
  for (let i = d.length - 1, w = 3; i >= 0; i--, w = w === 3 ? 1 : 3) sum += d[i] * w;
  return (10 - (sum % 10)) % 10 === check;
}

// Consulta o Open Food Facts pelo EAN (dados autoritativos do produto exato).
// 1.º o EXTRATO LOCAL do dump (off_produto, migração 038 — Lidl/Aldi/PT em massa):
// instantâneo, offline, sem rate-limit; só depois a API.
// Nutrição "vazia" = objeto sem chaves ou com todos os valores nulos. Uma linha do
// dump local pode ter nome/marca/Nutri-Score mas faltar-lhe a nutrição (o snapshot
// não a trouxe) — nesse caso vale a pena completar pela API live.
const semNutricao = (nut) => !nut || Object.values(nut).every((v) => v == null);

// API live do Open Food Facts (fallback quando o dump local não tem ou está incompleto).
async function consultarOffLive(cod) {
  try {
    const u = `https://world.openfoodfacts.org/api/v2/product/${cod}?fields=product_name,brands,quantity,categories,categories_tags,food_groups_tags,labels_tags,ingredients_text,allergens,nutriscore_grade,nova_group,nutriments,image_url`;
    // TIMEOUT (2,5s): sem isto, a API live do OFF a pendurar bloqueava a consulta segundos —
    // e numa comparação de N produtos somava +8s. Falha → null (usa o local; foto trata o resto).
    const r = await fetch(u, { headers: { 'User-Agent': 'Bigbag/0.1 (laboratorio pessoal)' }, signal: AbortSignal.timeout(2500) });
    const j = await r.json();
    if (j.status !== 1 || !j.product) return null;
    const p = j.product, n = p.nutriments || {};
    return {
      nome: p.product_name || null, marca: p.brands || null, quantidade: p.quantity || null,
      categoria: p.categories || null, ingredientes: p.ingredients_text || null, alergenios: p.allergens || null,
      // DAG de categorias do OFF (âncora da classificação facetada — vem de graça
      // na mesma resposta; persistir agora evita um backfill impossível depois)
      categorias_tags: p.categories_tags || null, grupos_alimento: p.food_groups_tags || null, labels: p.labels_tags || null,
      nutriscore: (p.nutriscore_grade || '').toUpperCase() || null, nova: p.nova_group || null, imagem: p.image_url || null,
      nutricao_100g: {
        energia_kcal: n['energy-kcal_100g'] ?? null, gordura: n.fat_100g ?? null, gordura_saturada: n['saturated-fat_100g'] ?? null,
        hidratos: n.carbohydrates_100g ?? null, acucares: n.sugars_100g ?? null, proteina: n.proteins_100g ?? null, sal: n.salt_100g ?? null, fibra: n.fiber_100g ?? null,
      },
    };
  } catch {
    return null;
  }
}

// Local-first: o dump (off_produto) cobre a maioria de graça. MAS se a linha local
// não tiver nutrição, completa-se pela API live (o site tem o que o snapshot não
// trouxe — ex.: o kefir Milbona do Lidl) e cura-se o dump para não repetir a chamada.
export async function consultarOFF(ean) {
  const cod = String(ean || '').replace(/\D/g, '');
  if (cod.length < 8) return null;
  let local = null;
  try {
    const [[l]] = await getPool().query('SELECT * FROM off_produto WHERE ean = ?', [cod]);
    if (l) {
      const j = parseJsonCol; // fonte única (db.js) — antes faltava try/catch
      local = {
        nome: l.nome_pt || l.nome, marca: l.marca, quantidade: l.quantidade,
        categoria: l.categoria, ingredientes: l.ingredientes, alergenios: l.alergenios,
        categorias_tags: j(l.categorias_tags), grupos_alimento: j(l.grupos_alimento), labels: j(l.labels),
        nutriscore: l.nutriscore || null, nova: l.nova ?? null, imagem: null,
        nutricao_100g: j(l.nutricao) || {},
      };
    }
  } catch { /* tabela ainda não existe / erro → cai para a API */ }

  // off_full (import 4,5M, 2026-06-15): completa o que o dump antigo (27k) não tem —
  // sobretudo NUTRIÇÃO e IMAGEM. Cobre milhões de EANs sem ir à API live.
  if (!local || semNutricao(local.nutricao_100g) || !local.imagem) {
    let f = null;
    try { [[f]] = await getPool().query('SELECT * FROM off_full WHERE ean = ?', [cod]); } catch { /* tabela ainda não existe */ }
    if (f) {
      const nutF = {
        energia_kcal: f.energia_kcal, gordura: f.gordura, gordura_saturada: f.gordura_sat, hidratos: f.hidratos,
        acucares: f.acucares, proteina: f.proteinas, sal: f.sal, fibra: f.fibra,
      };
      const full = {
        nome: f.nome, marca: f.marca, quantidade: f.quantidade, categoria: f.categoria,
        ingredientes: f.ingredientes, alergenios: f.alergenios,
        categorias_tags: f.categorias_tags ? String(f.categorias_tags).split(',').map((s) => s.trim()) : null,
        grupos_alimento: null, labels: null,
        nutriscore: (f.nutriscore || '').toUpperCase() || null, nova: f.nova ?? null, imagem: f.imagem_url || null,
        nutricao_100g: nutF,
      };
      if (!local) local = full;
      else {
        if (semNutricao(local.nutricao_100g) && !semNutricao(nutF)) local.nutricao_100g = nutF;
        for (const k of ['ingredientes', 'alergenios', 'quantidade', 'nutriscore', 'nova', 'imagem', 'categoria', 'categorias_tags']) {
          if (local[k] == null && full[k] != null) local[k] = full[k];
        }
      }
    }
  }
  // DECISÃO (dono, 2026-06-17): se o produto está no nosso OFF local (off_full, dump COMPLETO de
  // 4,5M) mas sem nutrição, ASSUMIMOS que a API live também não a tem → NÃO chamamos a live para
  // a nutrição (era custo/rate-limit desperdiçado e, do datacenter, pendurava segundos/produto →
  // o caso da comparação no ALDI). A ficha fica magra → o fluxo de foto trata o resto.
  if (local) return local;

  // SEM linha local em fonte nenhuma (nem no dump de 4,5M) → produto desconhecido: a API live é a
  // única hipótese de o identificar. Rara; com timeout (2,5s em consultarOffLive).
  return await consultarOffLive(cod);
}

// Consulta o CATÁLOGO LOCAL por EAN (scrapes Auchan/Continente/Mercadona):
// nome/marca/categoria/tamanho e — desde a 047 — NUTRIÇÃO oficial de loja +
// ingredientes (o Auchan publica a tabela completa no HTML; ~12k EANs). Prefere
// a linha COM nutrição, depois a com marca. Cobre o que o OFF não tem
// (marcas próprias, cervejas, não-alimentares; dump OFF só 16% c/ nutrição).
export async function consultarCatalogo(ean) {
  const [[c]] = await getPool().query(
    // nome_pt existe para o catálogo Mercadona (ES) — é o nome em português; preferi-lo
    // evita servir "Yogur Griego" num app PT (decisão do dono, 2026-06-12). Os outros
    // catálogos têm nome_pt NULL → cai no nome original (já PT-PT).
    `SELECT COALESCE(NULLIF(nome_pt,''), nome) AS nome, marca, COALESCE(NULLIF(categoria_path,''), categoria) AS categoria, formato AS quantidade, fonte,
            nutricao, ingredientes
       FROM catalogo_produto
      WHERE ean = ? AND nome IS NOT NULL AND nome <> ''
      ORDER BY (nutricao IS NOT NULL) DESC, (marca IS NOT NULL AND marca <> '') DESC, id LIMIT 1`,
    [ean],
  );
  if (!c) return null;
  c.nutricao = parseJsonCol(c.nutricao); // coluna JSON (objeto) ou string
  return c;
}
