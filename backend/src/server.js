// Ponto de entrada do backend Bigbag.
// MVP do esqueleto: app Express + /health para smoke test (systemd/Apache).
// Rotas de upload e consulta entram nos Blocos 2 e 3, atrás de auth.
import { criarLimitador, ipCliente } from './limites.js';
import express from 'express';
import { config, paisCfg } from './config.js';
import { getPool } from './db.js';
import { faturasRouter } from './routes/faturas.js';
import { consultaRouter } from './routes/consulta.js';
import { vozRouter } from './routes/voz.js';
import { adminRouter } from './routes/admin.js';
import { explorarRouter } from './routes/explorar.js';
import { produtoRouter } from './routes/produto.js';
import { perfilRouter } from './routes/perfil.js';
import { listaRouter } from './routes/lista.js';
import { medicamentoRouter } from './routes/medicamento.js';
import { receitasRouter } from './routes/receitas.js';
import { requireAuth, invalidarLocale, assinarToken, verificarSenha, resolveLocale } from './auth.js';
import { telemetriaApi, registarEventos } from './telemetria.js';

const app = express();

app.use(express.json());

// Telemetria de uso: regista (no fim) cada pedido /api que casou rota. Não bloqueia.
app.use(telemetriaApi);

// Eventos de uso só-frontend (ações que não tocam noutro endpoint: trocar de vista,
// abrir menu, carrinho…). Em lote, fire-and-forget. Só QUAL ação, nunca o conteúdo.
app.post('/api/telemetria', requireAuth, (req, res) => {
  const eventos = Array.isArray(req.body?.eventos) ? req.body.eventos.slice(0, 50) : [];
  // um só INSERT para o lote inteiro (fire-and-forget)
  registarEventos(eventos.map((e) => ({
    fonte: 'ui',
    utilizador: req.user.id,
    sessao: e?.sessao || null,
    evento: e?.evento,
    props: e?.props && typeof e.props === 'object' ? e.props : null,
  })));
  res.json({ ok: true, n: eventos.length });
});

// Smoke test — usado para validar o deploy (systemd + Apache + HTTPS).
// Público de propósito: não toca na BD nem na chave OpenRouter.
app.get('/health', (_req, res) => {
  res.json({
    status: 'ok',
    service: 'bigbag-backend',
    env: config.nodeEnv,
  });
});

// LOGIN PRÓPRIO (email+senha → o nosso JWT). Público. Mensagem genérica (não revela se o
// email existe). Só entram utilizadores com senha definida (scripts/set_senha.mjs).
// FORÇA BRUTA (code-review 2026-10-16): sem limite, era possível tentar senhas sem fim. Falhas
// contadas por IP real e por email (15 min); acima do teto → 429 sem sequer verificar a senha.
// O scrypt corre SEMPRE (hash fictício p/ email inexistente): o tempo de resposta já não revela
// que emails existem.
const _loginIp = criarLimitador({ max: 10, janelaMs: 15 * 60 * 1000 });
const _loginEmail = criarLimitador({ max: 5, janelaMs: 15 * 60 * 1000 });
const HASH_FICTICIO = 'scrypt$' + '00'.repeat(16) + '$' + '00'.repeat(64);
app.post('/api/auth/login', async (req, res) => {
  const email = String(req.body?.email || '').trim().toLowerCase();
  const senha = String(req.body?.senha || '');
  if (!email || !senha) return res.status(400).json({ erro: 'Informe email e senha.' });
  const ip = ipCliente(req);
  if (_loginIp.bloqueado(ip) || _loginEmail.bloqueado(email)) {
    return res.status(429).json({ erro: 'Muitas tentativas. Tente de novo daqui a 15 minutos.' });
  }
  try {
    const [[u]] = await getPool().query('SELECT email, nome, senha_hash FROM usuario WHERE email = ?', [email]);
    const ok = verificarSenha(senha, u?.senha_hash || HASH_FICTICIO) && !!u?.senha_hash;
    if (!ok) {
      _loginIp.falhou(ip); _loginEmail.falhou(email);
      return res.status(401).json({ erro: 'Email ou senha inválidos.' });
    }
    _loginEmail.limpar(email);
    const token = await assinarToken({ email: u.email, nome: u.nome });
    res.json({ token, user: { id: u.email, email: u.email, nome: u.nome || null, via: 'local', ...(await resolveLocale(u.email)) } });
  } catch (e) { console.error('[auth/login]', e.message); res.status(500).json({ erro: 'Falha no login.' }); }
});

// Validação de sessão (usado pelo login da PWA).
app.get('/api/me', requireAuth, (req, res) => res.json({ user: req.user }));

// Mudar o PAÍS do utilizador (camada locale, Visao_Multi_Pais): PT/BR. Persiste em
// `usuario` + invalida o cache da auth → o próximo /api/me já reflete (frontend recarrega).
app.post('/api/me/pais', requireAuth, async (req, res) => {
  const pais = String(req.body?.pais || '').toUpperCase();
  if (!config.paises[pais]) return res.status(400).json({ erro: 'país inválido' });
  const email = (req.user.email || (String(req.user.id || '').includes('@') ? req.user.id : '')).toLowerCase();
  if (!email) return res.status(400).json({ erro: 'sem email para guardar o país' });
  try {
    await getPool().query('INSERT INTO usuario (email, pais) VALUES (?, ?) ON DUPLICATE KEY UPDATE pais = VALUES(pais)', [email, pais]);
    invalidarLocale(email);
    const c = paisCfg(pais);
    res.json({ pais, moeda: c.moeda, simbolo: c.simbolo });
  } catch (e) { console.error('[me/pais]', e.message); res.status(500).json({ erro: 'falha a guardar' }); }
});

// Histórico da conversa (a PWA mostra-o ao abrir).
app.get('/api/historico', requireAuth, async (req, res) => {
  try {
    const { listarHistorico } = await import('./historico.js');
    res.json({ mensagens: await listarHistorico(req.user.id) });
  } catch (e) {
    console.error('[historico] erro:', e.message);
    res.status(500).json({ erro: 'Falha a carregar histórico' });
  }
});

// Custos das chamadas ao modelo (por contexto e por modelo).
app.get('/api/custos', requireAuth, async (req, res) => {
  try {
    const { resumoCustos } = await import('./custo.js');
    res.json(await resumoCustos());
  } catch (e) {
    console.error('[custos] erro:', e.message);
    res.status(500).json({ erro: 'Falha a carregar custos' });
  }
});

// Qualidade da extração por modelo (sinal de reconciliação).
app.get('/api/qualidade', requireAuth, async (req, res) => {
  try {
    const { resumoQualidade } = await import('./custo.js');
    res.json(await resumoQualidade());
  } catch (e) {
    console.error('[qualidade] erro:', e.message);
    res.status(500).json({ erro: 'Falha a carregar qualidade' });
  }
});

// Lista de compras habitual (produtos recorrentes) — para o ícone 🛒 na PWA.
// Agrupa por nome simplificado (quando definido) e só conta produtos comprados
// ≥2 vezes nos ÚLTIMOS 60 DIAS, para a lista ser útil e atual.
app.get('/api/habituais', requireAuth, async (req, res) => {
  try {
    const { habituaisGerais } = await import('./habituais.js');
    const { getPool } = await import('./db.js');
    res.json({ produtos: await habituaisGerais(getPool()) });
  } catch (e) {
    console.error('[habituais] erro:', e.message);
    res.status(500).json({ erro: 'Falha a carregar lista habitual' });
  }
});

// Histórico de compras de um produto (data, loja, preço) — para o ícone 🧾 que
// se expande em cada item da Lista de compras na PWA.
app.get('/api/produto/historico', requireAuth, async (req, res) => {
  try {
    const nome = String(req.query.nome || '').trim();
    if (!nome) return res.json({ historico: [] });
    const { historico_produto } = await import('./queries.js');
    const { getPool } = await import('./db.js');
    res.json({ historico: await historico_produto(getPool(), { produto: nome }) });
  } catch (e) {
    console.error('[historico_produto] erro:', e.message);
    res.status(500).json({ erro: 'Falha a carregar histórico do produto' });
  }
});

// NOTA: havia aqui um GET '/api/perfil' (memória de factos do utilizador) que
// ENSOMBRAVA o perfilRouter mais abaixo (Express casa a 1.ª rota) → o GET dos
// MEMBROS nunca era alcançado e a lista de membros vinha sempre vazia. Removido:
// a memória de factos não tinha consumidor no frontend. /api/perfil é dos membros.

// Rotas de aplicação (protegidas por requireAuth lá dentro).
app.use('/api/faturas', faturasRouter);
app.use('/api/consulta', consultaRouter);
app.use('/api/voz', vozRouter);
app.use('/api/admin', adminRouter);
app.use('/api/explorar', explorarRouter);
app.use('/api/produto', produtoRouter);
app.use('/api/perfil', perfilRouter);
app.use('/api/lista', listaRouter);
app.use('/api/medicamento', medicamentoRouter);
app.use('/api/receitas', receitasRouter);

const server = app.listen(config.port, () => {
  console.log(`[bigbag-backend] a escutar na porta ${config.port} (${config.nodeEnv})`);
});

// Worker em fundo da fila de vetorização ("falha hoje, acerta amanhã"): baixa+vetoriza com
// calma as imagens OFF que deram timeout no caminho síncrono → upsert no Qdrant. Gentil
// (lote pequeno, baixa frequência) e unref (não segura o encerramento).
import('./ingest/filaVetor.js').then(({ iniciarWorkerFila }) => {
  iniciarWorkerFila(getPool(), { intervaloMs: 180000, lote: 5 });
}).catch((e) => console.error('[fila-vetor] não arrancou:', e.message));

// Fila de NOTAS (talões assíncronos): o POST cria o job + dispara o processamento; esta
// varredura é a REDE DE SEGURANÇA — re-apanha jobs 'em_analise' presos (reinício do serviço
// a meio de uma leitura) ou que falharam e ainda têm retentativas. Gentil + unref.
// A 1.ª volta (chamada quando o catálogo está pronto, abaixo) liberta primeiro os talões que o reinício
// interrompeu; se a BD ainda não responder, fica para a volta seguinte.
let varrerTaloes = async () => {};
import('./ingest/filaNotas.js').then(({ varrerPendentes, libertarInterrompidos }) => {
  let libertados = false;
  varrerTaloes = async () => {
    try {
      if (!libertados) {
        const n = await libertarInterrompidos(getPool());
        libertados = true;
        if (n) console.log(`[fila-notas] ${n} talão(ões) interrompido(s) pelo reinício: a retomar`);
      }
      await varrerPendentes(getPool());
    } catch (e) { console.error('[fila-notas]', e.message); }
  };
  setInterval(() => varrerTaloes(), 60000).unref();
}).catch((e) => console.error('[fila-notas] não arrancou:', e.message));

// Linhas de talão que ficaram sem produto (IA indisponível na altura): nova tentativa a cada 12 h.
Promise.all([import('./normaliza/matcher.js'), import('./naVez.js')]).then(([{ repescarSemProduto }, { naVez }]) => {
  const tick = () => naVez('produtos', () => repescarSemProduto(getPool()))
    .then((n) => n && console.log(`[sem-produto] ${n} descrições ligadas`)).catch((e) => console.error('[sem-produto]', e.message));
  setTimeout(tick, 10 * 60 * 1000).unref();
  setInterval(tick, 12 * 3600 * 1000).unref();
}).catch((e) => console.error('[sem-produto] não arrancou:', e.message));

// Catálogo em memória (usado para reconhecer os produtos do talão): carregar já, em lotes, para
// o 1.º talão depois de um reinício não esperar ~14 s. Falhou → carrega no 1.º uso, como antes.
setTimeout(async () => {
  try {
    const t = Date.now();
    const { aquecerCatalogo } = await import('./normaliza/resolverProduto.js');
    const { carregarGazetteer } = await import('./normaliza/marca.js');
    const n = await aquecerCatalogo(getPool());
    await carregarGazetteer(getPool());
    console.log(`[catalogo] em memória: ${n} linhas em ${Date.now() - t} ms`);
    varrerTaloes(); // só agora: retomar um talão precisa do catálogo, e carregá-lo duas vezes não cabe na memória
    await import('./sugestoesCasa.js').then((m) => m.produtosParaSugerir(getPool())); // senão a 1.ª busca na lista esperava ~5 s
    // promoções do que a casa já comprou (ícone na página inicial): o 1.º cálculo leva ~15 s
    const [{ promocoesCompradas }, { formaGeral }] = await Promise.all([import('./normaliza/promocoesLista.js'), import('./nomeGeral.js')]);
    console.log(`[promocoes] da casa: ${(await promocoesCompradas(getPool(), formaGeral)).length}`);
  } catch (e) { console.error('[catalogo] aquecer:', e.message); }
}, 3000).unref();

// Modelos de IA: avisar ANTES de um ser retirado (log + aba Custos do /admin). 1x/dia.
import('./modelos.js').then(({ verificarModelos }) => {
  const ver = () => verificarModelos().catch((e) => console.error('[modelos]', e.message));
  setTimeout(ver, 20000).unref();
  setInterval(ver, 24 * 3600 * 1000).unref();
}).catch((e) => console.error('[modelos] não arrancou:', e.message));

// Encerramento limpo para o systemd parar/reiniciar sem deixar a porta presa.
for (const sinal of ['SIGTERM', 'SIGINT']) {
  process.on(sinal, () => {
    console.log(`[bigbag-backend] recebido ${sinal}, a encerrar.`);
    server.close(() => process.exit(0));
  });
}

export { app };
