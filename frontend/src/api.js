// Cliente da API. Auth PRÓPRIA: login email+senha → o nosso JWT (Bearer). HTTP Basic
// (test-auth) fica como fallback para os e2e. O backend valida o JWT.
import { getToken, clearToken } from './auth/local.js';

const AUTH_KEY = 'bigbag_auth';

export const getAuth = () => localStorage.getItem(AUTH_KEY);
export const setAuth = (user, pass) => localStorage.setItem(AUTH_KEY, btoa(`${user}:${pass}`));
export const clearAuth = () => localStorage.removeItem(AUTH_KEY);

// Cabeçalho de sessão para TODOS os pedidos (o nosso JWT tem prioridade; Basic só nos testes).
// {} = sem sessão.
export function cabecalhosAuth() {
  const token = getToken();
  if (token) return { Authorization: `Bearer ${token}` };
  const auth = getAuth();
  return auth ? { Authorization: `Basic ${auth}` } : {};
}

export const temSessao = () => Object.keys(cabecalhosAuth()).length > 0;

export async function call(path, opts = {}) {
  const headers = { ...(opts.headers || {}), ...cabecalhosAuth() };
  const res = await fetch(path, { ...opts, headers });
  if (res.status === 401) { // token/credenciais inválidos (um pedido antigo que chega tarde não apaga a sessão de quem entrou entretanto)
    if (headers.Authorization === cabecalhosAuth().Authorization) { clearToken(); clearAuth(); }
    throw new Error('401');
  }
  if (res.status === 403) throw new Error('403');                  // autenticado mas SEM acesso
  return res;
}

// Pedidos da lista: seguem um de cada vez, por isso um preso (sinal fraco no mercado) parava tudo sem aviso. Ao fim de 15 s desiste-se
// e fica na fila do telefone; o reenvio leva o mesmo `op` e não soma duas vezes.
const callLista = (path, opts = {}) => call(path, { ...opts, signal: AbortSignal.timeout?.(15000) });

export async function verificarSessao() {
  const r = await call('/api/me');
  if (!r.ok) throw new Error('falha');
  return r.json();
}

// Muda o país do utilizador (camada locale): PT/BR. Devolve { pais, moeda, simbolo }.
export async function definirPais(pais) {
  const r = await call('/api/me/pais', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ pais }) });
  if (!r.ok) throw new Error('falha');
  return r.json();
}

export async function carregarConversa() {
  const r = await call('/api/historico');
  if (!r.ok) return [];
  const { mensagens } = await r.json();
  return mensagens || [];
}

export async function carregarHabituais() {
  // Lança em falha (rede ou HTTP) para o chamador poder cair na cache offline.
  // Um 200 com lista vazia É uma resposta válida (devolve []), não um erro.
  const r = await call('/api/habituais');
  if (!r.ok) throw new Error(`habituais ${r.status}`);
  const { produtos } = await r.json();
  return produtos || [];
}

export async function historicoProduto(nome) {
  const r = await call(`/api/produto/historico?nome=${encodeURIComponent(nome)}`);
  if (!r.ok) throw new Error(`historico ${r.status}`);
  const { historico } = await r.json();
  return historico || [];
}

export async function consultar(pergunta) {
  const r = await call('/api/consulta', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ pergunta }),
  });
  return r.json();
}

// Redimensiona/comprime uma imagem no BROWSER antes do upload (canvas). Limita pela
// LARGURA (maxLargura), com um teto de altura de segurança (maxAltura), e exporta
// JPEG na qualidade dada. A largura é o que manda: a legibilidade de um talão depende
// da resolução horizontal das suas colunas — limitar pelo lado maior over-encolhe
// talões altos e estreitos (testado: largura ~1200 reconcilia 3/3 no talão mais denso;
// abaixo de ~900 fica frágil). Reduz muito o tamanho (uploads móveis + memória do
// servidor) sem perda útil (o VLM reduz a resolução na mesma). Respeita a orientação
// EXIF. Não-imagens (PDF) ou já pequenas → original.
export async function redimensionarImagem(file, { maxLargura = 1200, maxAltura = 2600, qualidade = 0.78 } = {}) {
  if (!file || !/^image\//.test(file.type) || file.type === 'image/gif') return file;
  try {
    const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
    const escala = Math.min(1, maxLargura / bitmap.width, maxAltura / bitmap.height);
    if (escala >= 1 && file.size < 500_000) { bitmap.close?.(); return file; }
    const w = Math.round(bitmap.width * escala);
    const h = Math.round(bitmap.height * escala);
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    canvas.getContext('2d').drawImage(bitmap, 0, 0, w, h);
    bitmap.close?.();
    const blob = await new Promise((res) => canvas.toBlob(res, 'image/jpeg', qualidade));
    if (!blob || blob.size >= file.size) return file; // não piorar
    return new File([blob], String(file.name || 'foto').replace(/\.\w+$/, '') + '.jpg', { type: 'image/jpeg' });
  } catch {
    return file; // qualquer falha → envia o original
  }
}

// `qr`: texto do QR fiscal lido no telefone, ou null se não o leu (v2/talaoFoto.js). Ausente = v1.
// `envio`: id igual nos reenvios da mesma foto, para o servidor não a ler duas vezes.
export async function enviarFatura(file, origem, qr, envio) {
  const fd = new FormData();
  // a v2 já traz a foto recortada e reduzida (qr definido, mesmo null): aqui só se trava um original grande
  const limites = qr === undefined ? { maxLargura: 1100, qualidade: 0.72 } : { maxLargura: 1600, maxAltura: 12000, qualidade: 0.8 }; // a altura já vem tratada; os talões digitais vão inteiros
  const leve = qr !== undefined && file.size < 1_500_000;
  fd.append('fatura', leve ? file : await redimensionarImagem(file, limites));
  if (origem) fd.append('origem', origem);
  if (qr) fd.append('qr', qr);
  if (envio) fd.append('envio', envio);
  // rede presa: ao fim de 2 min desiste-se, e a foto (guardada no telefone) volta a ser enviada
  const r = await call('/api/faturas', { method: 'POST', body: fd, ...(envio && AbortSignal.timeout ? { signal: AbortSignal.timeout(120000) } : {}) });
  if (!r.ok && envio) throw Object.assign(new Error(`talao ${r.status}`), { status: r.status });
  return r.json();
}

export async function listarNotas() {
  const r = await call('/api/faturas');
  if (!r.ok) throw new Error(`notas ${r.status}`);
  const { notas } = await r.json();
  return notas || [];
}

// Jobs de leitura assíncrona (cartões "em análise"/"não consegui ler" + transição p/ "lido").
export async function listarJobsNota() {
  const r = await call('/api/faturas/jobs');
  if (!r.ok) throw new Error(`jobs ${r.status}`);
  const { jobs } = await r.json();
  return jobs || [];
}

export async function repetirLeitura(id) {
  const r = await call(`/api/faturas/jobs/${id}/retry`, { method: 'POST' });
  if (!r.ok) throw new Error(`retry ${r.status}`);
  return r.json();
}

export async function detalhesNota(id) {
  const r = await call(`/api/faturas/${id}`);
  if (!r.ok) throw new Error(`nota ${r.status}`);
  return r.json(); // { nota, itens }
}

// Leitura duvidosa comparada com o papel; `data` só quando se corrigiu o dia
export async function confirmarNota(id, data) {
  const r = await call(`/api/faturas/${id}/confirmar`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data ? { data } : {}) });
  if (!r.ok) throw new Error(`confirmar ${r.status}`);
  return r.json();
}
export async function fotoNota(id) {
  const r = await call(`/api/faturas/${id}/imagem`);
  if (!r.ok) throw new Error(`foto ${r.status}`);
  return URL.createObjectURL(await r.blob());
}

// Itens comprados (achatados) p/ a BUSCA LOCAL — replicados no telefone e pesquisados
// offline. Incremental por cursor de item.id. Devolve { itens, cursor, fim }.
export async function itensComprados(desde = 0, limite = 1500) {
  const r = await call(`/api/faturas/itens?desde=${Number(desde) || 0}&limite=${limite}`);
  if (!r.ok) throw new Error(`itens ${r.status}`);
  return r.json();
}

export async function identificarProduto({ ean, skuId, itemId, fotos }) {
  const fd = new FormData();
  if (ean) fd.append('ean', ean);
  if (skuId) fd.append('sku_id', skuId);
  if (itemId) fd.append('item_id', itemId);
  // Rótulos: texto pequeno (ingredientes, tabela nutricional) → um pouco mais de largura.
  const reduzidas = await Promise.all((fotos || []).map((f) => redimensionarImagem(f, { maxLargura: 1400, qualidade: 0.8 })));
  reduzidas.forEach((f) => fd.append('fotos', f));
  const r = await call('/api/produto/identificar', { method: 'POST', body: fd });
  if (!r.ok) {
    let msg = `identificar ${r.status}`;
    try { msg = (await r.json()).erro || msg; } catch { /* corpo não-JSON */ }
    throw new Error(msg);
  }
  return r.json(); // { ean, vlm, off, fonte, custo }
}

// Adotar a nutrição/imagem de um produto GÉMEO achado por nome (mesmo produto, outro
// EAN) — depois de o utilizador confirmar na ficha.
export async function adotarPorNome({ ean, ean_ref }) {
  const r = await call('/api/produto/adotar-nome', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ean, ean_ref }),
  });
  if (!r.ok) throw new Error(`adotar ${r.status}`);
  return r.json(); // { ok, ean, ean_ref, nutricao_100g, imagem_url }
}

export async function resumoGastos() {
  const r = await call('/api/faturas/gastos');
  if (!r.ok) throw new Error(`gastos ${r.status}`);
  return r.json(); // { atual, anterior, media, total_geral, variacao, serie, por_loja, por_categoria }
}
export async function gastosCategoria(grupos) {
  const r = await call(`/api/faturas/gastos/categoria?grupos=${encodeURIComponent((grupos || []).join(','))}`);
  if (!r.ok) throw new Error(`gastos-cat ${r.status}`);
  return r.json(); // { grupos, produtos:[{nome,marca,ean,sku_id,total,n,qtd}] }
}

export async function listarPorIdentificar() {
  const r = await call('/api/produto/por-identificar');
  if (!r.ok) throw new Error(`por-identificar ${r.status}`);
  const { itens } = await r.json();
  return itens || [];
}

export async function carregarPerfil({ nome, texto, demografia }) {
  const r = await call('/api/perfil', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ nome, texto, demografia }) });
  if (!r.ok) throw new Error(`perfil ${r.status}`);
  return r.json();
}
// Guarda as características de saúde do editor (ativas no resumo; inativas/demografia à parte).
export async function salvarSaude(id, { ativas, inativas, demografia, notas }) {
  const r = await call(`/api/perfil/${id}/saude`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ativas, inativas, demografia, notas }) });
  if (!r.ok) throw new Error(`saude ${r.status}`);
  return r.json();
}
export async function listarPerfis() {
  const r = await call('/api/perfil');
  if (!r.ok) throw new Error(`perfis ${r.status}`);
  const { perfis } = await r.json();
  return perfis || [];
}
export async function ativarPerfil(id) {
  const r = await call(`/api/perfil/${id}/ativar`, { method: 'POST' });
  if (!r.ok) throw new Error(`ativar ${r.status}`);
  return r.json();
}
export async function avaliacaoPersonalizada({ itemId, ean, skuId }) {
  const qs = itemId ? `item_id=${itemId}` : skuId ? `sku_id=${skuId}` : `ean=${encodeURIComponent(ean)}`;
  const r = await call(`/api/produto/personalizado?${qs}`);
  if (!r.ok) throw new Error(`personalizado ${r.status}`);
  return r.json(); // { perfil, alertas, avaliacao }
}

export async function lerEanFoto(file) {
  const fd = new FormData();
  // Código de barras: nitidez das barras é crítica → mantém mais largura/qualidade.
  fd.append('foto', await redimensionarImagem(file, { maxLargura: 1600, qualidade: 0.85 }));
  const r = await call('/api/produto/ler-ean', { method: 'POST', body: fd });
  if (!r.ok) throw new Error(`ler-ean ${r.status}`);
  return r.json(); // { ean }
}

// Busca por FOTO do produto: vetoriza a foto e devolve candidatos do catálogo por
// semelhança visual. 800px chega (o modelo redimensiona para a sua entrada; menos
// = upload mais leve). Devolve { candidatos: [{ean, score, nome, marca, imagem}] }.
export async function matchFoto(file) {
  const fd = new FormData();
  fd.append('foto', await redimensionarImagem(file, { maxLargura: 800, qualidade: 0.85 }));
  const r = await call('/api/produto/match-foto', { method: 'POST', body: fd });
  if (!r.ok) throw new Error(`match-foto ${r.status}`);
  return r.json();
}

export async function fotoInteligente(file) {
  const fd = new FormData();
  // Era a ÚNICA via que enviava a foto ORIGINAL (5–12 MB) — só para classificar.
  // 1600px preserva a leitura do código de barras pelo VLM (mesmo perfil do ler-ean);
  // se for talão, o fluxo volta a enviar o ORIGINAL via enviarFatura (que redimensiona).
  fd.append('foto', await redimensionarImagem(file, { maxLargura: 1600, qualidade: 0.85 }));
  const r = await call('/api/produto/foto', { method: 'POST', body: fd });
  if (!r.ok) throw new Error(`foto ${r.status}`);
  return r.json(); // { tipo, ean?, encontrado?, nome?, marca?, lido? }
}

export async function consultarProdutoEan(ean, { pt = false } = {}) {
  // pt=1 → o servidor espera a tradução PT do nome antes de responder (scan→lista),
  // para o nome estrangeiro do OFF (FR/EN/ES) não chegar à lista de compras.
  const r = await call(`/api/produto/consultar?ean=${encodeURIComponent(ean)}${pt ? '&pt=1' : ''}`);
  if (!r.ok) throw new Error(`consultar ${r.status}`);
  return r.json(); // { ean, encontrado, fonte, nome }
}

// Compara 2-6 produtos (EANs) à luz do perfil ativo (ou factual, sem perfil).
export async function compararProdutos(eans) {
  const r = await call('/api/produto/comparar', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ eans }),
  });
  if (!r.ok) throw new Error(`comparar ${r.status}`);
  return r.json(); // { perfil, resumo, ranking, produtos, custo }
}

export async function consultarProdutoNome(nome) {
  const r = await call(`/api/produto/por-nome?nome=${encodeURIComponent(nome)}`);
  if (!r.ok) throw new Error(`por-nome ${r.status}`);
  return r.json(); // { encontrado, sku_id, nome, tipo }
}
// Autocomplete da busca (lista/nutrição): genéricos primeiro, depois específicos.
export async function autocompleteProduto(q, modo = 'lista') {
  const r = await call(`/api/produto/autocomplete?q=${encodeURIComponent(q)}&modo=${modo}`);
  if (!r.ok) throw new Error(`autocomplete ${r.status}`);
  return r.json(); // { sugestoes: [{generico, nome, marca, tamanho, ean, tem_nutricao}] }
}
export async function buscarProduto(q) {
  const r = await call(`/api/produto/buscar?q=${encodeURIComponent(q)}`);
  if (!r.ok) throw new Error(`buscar ${r.status}`);
  return r.json(); // { produtos:[{ean?,sku_id?,nome,marca,grupo,fresco?}], total }
}

// Medicamentos (Brasil) — comparação de preço entre farmácias.
export async function buscarMedicamento(q) {
  const r = await call(`/api/medicamento/buscar?q=${encodeURIComponent(q)}`);
  if (!r.ok) throw new Error(`med-buscar ${r.status}`);
  return r.json(); // { q, resultados:[{ean,produto,substancia,laboratorio,generico,dosagem,forma,menor_preco,preco_por_dose,n_farmacias}] }
}
export async function infoMedicamento(ean) {
  const r = await call(`/api/medicamento/info?ean=${encodeURIComponent(ean)}`);
  if (r.status === 404) return null; // EAN não está na base CMED
  if (!r.ok) throw new Error(`med-info ${r.status}`);
  return r.json(); // { ean, identidade, tetos, ofertas, melhor, comparacao, equivalentes, mais_barato_equivalente }
}
// "Para que serve" em linguagem simples (LLM, cacheado por princípio ativo).
export async function explicacaoMedicamento(ean) {
  const r = await call(`/api/medicamento/explicacao?ean=${encodeURIComponent(ean)}`);
  if (!r.ok) throw new Error(`med-explicacao ${r.status}`);
  return r.json(); // { substancia, para_que_serve, como_usar, cuidados }
}
// Preço + frete AO VIVO (no clique): consulta todas as farmácias em paralelo p/ o CEP.
export async function precosAoVivo(ean, cep) {
  const r = await call(`/api/medicamento/precos-ao-vivo?ean=${encodeURIComponent(ean)}${cep ? `&cep=${encodeURIComponent(cep)}` : ''}`);
  if (!r.ok) throw new Error(`med-vivo ${r.status}`);
  return r.json(); // { ean, cep, agora, fontes:[{fonte,preco,frete,prazo,total,entrega,retira}], melhor_entrega }
}
// CATÁLOGO hierárquico de uma marca (público): apresentações com rótulo de força CURADO
// (ordem clínica, COM_OFERTA primeiro) → farmácias (preço/preco_cond/disponivel/frescor_h)
// + sinal QUALITATIVO de programa de laboratório (postura 2, só onde validado).
export async function catalogoMedicamento(marca) {
  const r = await call(`/api/medicamento/catalogo?marca=${encodeURIComponent(marca)}`);
  if (r.status === 404) return null; // marca sem apresentações na CMED
  if (!r.ok) throw new Error(`med-catalogo ${r.status}`);
  return r.json(); // { marca, substancia, forma, tarja, n_apresentacoes, com_oferta, apresentacoes:[{ean,rotulo_forca,estado,farmacias:[{fonte,preco,preco_cond,disponivel,frescor_h,url,programa?}],...}] }
}
// AUTENTICADO. Mediana de mercado (com estoque) p/ pré-preencher o baseline do "acompanhar".
export async function sugestaoMonitor(ean) {
  const r = await call(`/api/medicamento/monitor-usuario/sugestao?ean=${encodeURIComponent(ean)}`);
  if (!r.ok) throw new Error(`med-sugestao ${r.status}`);
  return r.json(); // { ean, mediana, menor, n_ofertas }
}
// AUTENTICADO. Cria/reativa o monitor por-usuário (baseline DECLARADO; dado de saúde sensível).
// origem: 'aceito_sugerido' (aceitou a mediana) | 'declarado' (corrigiu). NÃO liga envio (dry-run).
export async function criarMonitor({ ean, baseline, origem }) {
  const r = await call('/api/medicamento/monitor-usuario', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ean, baseline_declarado: baseline, baseline_origem: origem }),
  });
  if (!r.ok) throw new Error(`med-monitor ${r.status}`);
  return r.json(); // a linha usuario_monitor criada/atualizada
}

export async function listarDespensa({ todos } = {}) { // todos (v2): também os produtos sem código de barras
  const r = await call(`/api/produto/despensa${todos ? '?todos=1' : ''}`);
  if (!r.ok) throw new Error(`despensa ${r.status}`);
  const { produtos } = await r.json();
  return produtos || [];
}
// Põe um produto (scaneado) na despensa = "tenho isto em casa". Upsert por EAN.
export async function adicionarDespensa(ean, nome, skuId) {
  const r = await call('/api/produto/despensa', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ean, nome, sku_id: skuId }),
  });
  if (!r.ok) throw new Error(`despensa add ${r.status}`);
  return r.json();
}
// O que a casa comprou por último e ainda não está na despensa → { loja, data, itens }
export async function sugestoesDespensa() {
  const r = await call('/api/produto/despensa/sugestoes');
  if (!r.ok) throw new Error(`despensa sug ${r.status}`);
  return r.json();
}
// Produtos já comprados que dá para comparar, por tipo → [{ id, nome, produtos }]
export async function comparaveisDaCasa() {
  const r = await call('/api/produto/comparaveis');
  if (!r.ok) throw new Error(`comparaveis ${r.status}`);
  return (await r.json()).tipos || [];
}
export async function removerDespensa(ean) {
  const r = await call(`/api/produto/despensa/${encodeURIComponent(ean)}`, { method: 'DELETE' });
  if (!r.ok) throw new Error(`despensa del ${r.status}`);
  return r.json();
}

export async function infoProduto({ itemId, ean, skuId }) {
  const qs = itemId ? `item_id=${itemId}` : skuId ? `sku_id=${skuId}` : `ean=${encodeURIComponent(ean)}`;
  const r = await call(`/api/produto/info?${qs}`);
  if (!r.ok) throw new Error(`info ${r.status}`);
  return r.json(); // { ean, vlm, off, fonte, fotos, existe }
}

export async function alternativasProduto({ itemId, ean, skuId }) {
  const qs = itemId ? `item_id=${itemId}` : skuId ? `sku_id=${skuId}` : `ean=${encodeURIComponent(ean)}`;
  const r = await call(`/api/produto/alternativas?${qs}`);
  if (!r.ok) throw new Error(`alternativas ${r.status}`);
  return r.json(); // { grupo, produto:{nome,nutricao}, alternativas:[...] }
}

// Histórico de produtos consultados: regista (fire-and-forget, nunca lança p/ não
// estragar a abertura da ficha) e lista os mais recentes.
export async function registarHistoricoProduto({ ean, skuId, nome, marca }) {
  if (!nome) return;
  try {
    await call('/api/produto/consultados', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ean: ean || null, sku_id: skuId || null, nome, marca: marca || null }),
    });
  } catch { /* offline / 401 — o histórico não é crítico */ }
}
export async function listarHistoricoProduto(limite = 10) {
  const r = await call(`/api/produto/consultados?limite=${limite}`);
  if (!r.ok) throw new Error(`historico ${r.status}`);
  return r.json(); // { produtos:[{ean,sku_id,nome,marca,n_consultas,ultima_em}], total }
}

export async function analiseProduto({ itemId, ean, skuId, forcar }) {
  // o mesmo identificador dos outros pedidos da ficha: o servidor monta-a uma vez para todos
  const qs = itemId ? `item_id=${itemId}` : skuId ? `sku_id=${skuId}` : `ean=${encodeURIComponent(ean)}`;
  const r = await call(`/api/produto/analise?${qs}${forcar ? '&forcar=1' : ''}`);
  if (!r.ok) throw new Error(`analise ${r.status}`);
  return r.json(); // { analise, custo?, cacheada }
}

// Foto de produto (rota com auth → não dá para usar em <img src> direto).
// Busca o blob com o header e devolve um object URL.
export async function fotoProdutoUrl(id) {
  const r = await call(`/api/produto/foto/${id}`);
  if (!r.ok) throw new Error(`foto ${r.status}`);
  return URL.createObjectURL(await r.blob());
}

// Lista de compras PARTILHADA da família (servidor = fonte de verdade).
// `so`: lista feita para esse mercado (preços, produtos e promoções só de lá)
export async function obterLista(mercado, etag, so = false) {
  // ETag/304: enquanto a folha está aberta batemos aqui de 3 em 3s. Quando nada
  // mudou o servidor responde 304 e nem resolve preços — devolvemos { naoMudou }
  // e o cliente mantém a lista atual (poupa CPU no servidor e bateria no telefone).
  const r = await callLista(
    `/api/lista${mercado ? `?mercado=${encodeURIComponent(mercado)}${so ? '&so=1' : ''}` : ''}`,
    etag ? { headers: { 'If-None-Match': etag } } : {},
  );
  if (r.status === 304) return { naoMudou: true, etag };
  if (!r.ok) throw new Error(`lista ${r.status}`);
  const data = await r.json();
  return { ...data, etag: r.headers.get('ETag') }; // { itens, lojas, mercado, etag }
}
export async function adicionarListaItem({ nome, quantidade, categoria, somar, ean, op }) { // op: id igual nos reenvios (o servidor não soma duas vezes)
  const r = await callLista('/api/lista', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ nome, quantidade, categoria, somar, ean, op }),
  });
  if (!r.ok) throw new Error(`lista add ${r.status}`);
  return r.json();
}
// Sugestões por cadência ("provavelmente está a acabar") — determinístico.
// O que a casa mais compra e mais põe na lista, na forma geral ("iogurte grego", sem marca): [{ produto, vezes }]
export async function habituaisDaLista() {
  const r = await call('/api/lista/habituais?n=120');
  if (!r.ok) throw new Error(`lista/habituais ${r.status}`);
  return (await r.json()).produtos || [];
}
export async function sugestoesLista() {
  const r = await call('/api/lista/sugestoes');
  if (!r.ok) throw new Error(`sugestoes ${r.status}`);
  const { sugestoes } = await r.json();
  return sugestoes || [];
}
// Promoções de tipos de produto que a casa já comprou (qualquer marca).
export async function promocoesCasa() {
  const r = await call('/api/lista/promocoes');
  if (!r.ok) throw new Error(`promocoes ${r.status}`);
  const { promocoes = [], paradas = [] } = await r.json(); // paradas = lojas sem leitura recente
  return { promocoes, paradas };
}
// Conselho: a que mercado ir com esta lista (talões da casa + promoções em vigor).
export async function ondeIrLista() {
  const r = await call('/api/lista/onde-ir');
  if (!r.ok) throw new Error(`onde-ir ${r.status}`);
  return r.json();
}
// Refeições possíveis com a lista atual (LLM cacheado por hash da lista).
export async function refeicoesLista() {
  const r = await call('/api/lista/refeicoes');
  if (!r.ok) throw new Error(`refeicoes ${r.status}`);
  const { refeicoes } = await r.json();
  return refeicoes || [];
}
// RECEITAS: sugere a partir da despensa + compras dos últimos 7 dias (aprende com 👍/👎).
export async function sugerirReceitas(excluir = []) {
  const ex = excluir.length ? `?ex=${encodeURIComponent(excluir.join('||'))}` : '';
  const r = await call(`/api/receitas${ex}`);
  if (!r.ok) throw new Error(`receitas ${r.status}`);
  return r.json(); // { receitas, base?, poucos? }
}
export async function avaliarReceita(nome, voto, extra = {}) {
  const r = await call('/api/receitas/avaliar', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ nome, voto, ...extra }) });
  return r.ok;
}
// Receitas importadas da internet (partilhar/colar link)
export async function importarReceitaUrl(url) {
  const r = await call('/api/receitas/importar', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ url }) });
  if (!r.ok) throw new Error(`importar ${r.status}`);
  return r.json(); // { ok, receita }
}
export async function listarReceitasImportadas() {
  const r = await call('/api/receitas/importadas');
  if (!r.ok) throw new Error(`importadas ${r.status}`);
  return (await r.json()).receitas || [];
}
export async function apagarReceitaImportada(id) {
  const r = await call(`/api/receitas/importada/${id}`, { method: 'DELETE' });
  if (!r.ok) throw new Error(`apagar ${r.status}`);
  return r.json();
}
export async function receitasGostei() {
  const r = await call('/api/receitas/gostei');
  if (!r.ok) return [];
  const { receitas } = await r.json();
  return receitas || [];
}
// Variantes habituais de um item ("iogurte" → os iogurtes que a casa compra).
export async function variantesLista(nome) {
  const r = await call(`/api/lista/variantes?nome=${encodeURIComponent(nome)}`);
  if (!r.ok) throw new Error(`lista variantes ${r.status}`);
  const { variantes } = await r.json();
  return variantes || [];
}
export async function atualizarListaItem(id, dados) {
  const r = await callLista(`/api/lista/${id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(dados),
  });
  if (!r.ok) throw new Error(`lista patch ${r.status}`);
  return r.json();
}
export async function removerListaItem(id) {
  const r = await callLista(`/api/lista/${id}`, { method: 'DELETE' });
  if (!r.ok) throw new Error(`lista del ${r.status}`);
  return r.json();
}
export async function limparListaCompras() {
  const r = await call('/api/lista/limpar', { method: 'POST' });
  if (!r.ok) throw new Error(`lista limpar ${r.status}`);
  return r.json(); // { ok, limpos: [{id, estado}] } — p/ o Desfazer
}
export async function concluirLista() { // os riscados saem como COMPRADOS
  const r = await callLista('/api/lista/concluir', { method: 'POST' });
  if (!r.ok) throw new Error(`lista concluir ${r.status}`);
  return r.json();
}
export async function restaurarLista(itens) {
  const r = await callLista('/api/lista/restaurar', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ itens }),
  });
  if (!r.ok) throw new Error(`lista restaurar ${r.status}`);
  return r.json();
}

// Lista PESSOAL do membro (itens que só ele consome → "+" passa à lista da casa).
export async function obterListaPessoal() {
  const r = await call('/api/lista/pessoal');
  if (!r.ok) throw new Error(`pessoal ${r.status}`);
  const { itens } = await r.json();
  return itens || [];
}
export async function adicionarListaPessoal(nome) {
  const r = await call('/api/lista/pessoal', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ nome }),
  });
  if (!r.ok) throw new Error(`pessoal add ${r.status}`);
  return r.json();
}
export async function removerListaPessoal(id) {
  const r = await call(`/api/lista/pessoal/${id}`, { method: 'DELETE' });
  if (!r.ok) throw new Error(`pessoal del ${r.status}`);
  return r.json();
}

// Ditado da lista de compras: áudio → nomes de produtos (adicionar ao carrinho).
export async function vozParaLista(blob) {
  const fd = new FormData();
  const ext = (blob.type.split('/')[1] || 'webm').split(';')[0];
  fd.append('audio', blob, `lista.${ext}`);
  // timeout próprio (15s): sem ele, o botão do micro ficava "preso" até 25s+ à
  // espera do LLM — melhor falhar visivelmente e deixar repetir.
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 15000);
  try {
    const r = await call('/api/voz/lista', { method: 'POST', body: fd, signal: ctrl.signal });
    if (!r.ok) throw new Error(`voz-lista ${r.status}`);
    return r.json(); // { produtos: [{nome, quantidade}] }
  } finally {
    clearTimeout(t);
  }
}

// Adicionar VÁRIOS itens (ditado por voz) num só round-trip; devolve a lista
// completa atualizada + `adicionados` (para a barra de confirmação editável).
export async function adicionarListaLote(produtos, mercado, so) {
  const r = await call('/api/lista/lote', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ produtos: produtos.map(({ oid, ...p }) => (oid ? { ...p, op: oid } : p)), mercado, so }),
  });
  if (!r.ok) throw new Error(`lista lote ${r.status}`);
  return r.json(); // { itens, lojas, mercado, adicionados }
}

export async function vozParaProduto(blob) {
  const fd = new FormData();
  const ext = (blob.type.split('/')[1] || 'webm').split(';')[0];
  fd.append('audio', blob, `produto.${ext}`);
  const r = await call('/api/voz/produto', { method: 'POST', body: fd });
  if (!r.ok) throw new Error(`voz-produto ${r.status}`);
  return r.json(); // { produto: "carne de porco" }
}

export async function enviarVoz(blob) {
  const fd = new FormData();
  const ext = (blob.type.split('/')[1] || 'webm').split(';')[0];
  fd.append('audio', blob, `nota.${ext}`);
  const r = await call('/api/voz', { method: 'POST', body: fd });
  return r.json();
}
