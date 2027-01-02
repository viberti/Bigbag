// ──────────────────────────────────────────────────────────────────────────
// BigBag v2 — app com o design "cartoon" do handoff, ligado aos dados reais.
// MESMAS funções da v1 (reusa ../api.js), DESIGN novo (./cartoon.css, ./icons.js,
// ./brand.js). Router próprio (tela + pilha de voltar). A v1 (App.jsx) fica intacta.
// NOTA (fase protótipo): copy PT-BR embutido como no handoff; passar por i18n depois.
// ──────────────────────────────────────────────────────────────────────────
import React, { useState, useEffect, useLayoutEffect, useRef, useCallback, useMemo } from 'react';
import { corDaSecao, iconeDaLista } from './iconesLista.js';
import { SVG } from './iconesSvg.js';
import { escolherVisao, useVisao } from './visao.js';
import { criarNavegacao } from './navegacao.js';
import { definirNavegacao, useVoltarFecha } from './voltarFecha.js';
import { createPortal } from 'react-dom';
import { norm as normCat, singularizar, grupoDeNome, seccaoLista, chaveItemLista, grupoNaLista } from '../../../backend/src/normaliza/categoria.js';
import { parseDia } from '../../../backend/src/normaliza/dia.js';
import {
  verificarSessao, temSessao, setAuth, clearAuth,
  listarJobsNota, repetirLeitura, detalhesNota, confirmarNota, fotoNota, resumoGastos, gastosCategoria, listarDespensa, adicionarDespensa, removerDespensa, sugestoesDespensa, comparaveisDaCasa,
  listarHistoricoProduto, registarHistoricoProduto, infoProduto, analiseProduto,
  avaliacaoPersonalizada, alternativasProduto, compararProdutos, consultarProdutoNome, consultarProdutoEan,
  listarPerfis, ativarPerfil, carregarPerfil, salvarSaude, matchFoto, vozParaProduto, buscarProduto, identificarProduto,
  promocoesCasa, ondeIrLista, vozParaLista, autocompleteProduto,
  adotarPorNome, definirPais, sugestoesLista, habituaisDaLista, variantesLista,
  sugerirReceitas, avaliarReceita, receitasGostei,
  importarReceitaUrl, listarReceitasImportadas, apagarReceitaImportada,
  buscarMedicamento, infoMedicamento, precosAoVivo, explicacaoMedicamento,
  catalogoMedicamento, sugestaoMonitor, criarMonitor,
} from '../api.js';
import { lerCodigoBarras } from '../leitorCodigo.js';
import { t } from '../i18n.js';
import { posicionarTaloes, semCabecalho } from './talaoPosicao.js';
import { fichaLocal, sincronizarFichasBulk, registarHitLocal } from '../baseLocal.js';
import { sincronizarCompras, refazerCompras, buscarCompras, sugestoesCompras, normBusca } from '../compras.js';
import { limparMarca, nomeTalao, nomeItem, nomeCurto, nomesDaLista, formatoProduto, agregarItensTalao } from '../produtoDisplay.js';
import { setMoeda as setMoedaLista, agruparSec, fmtMedida, fmtTamanho, qtdTxt, precoLista, SEM_PRECO, promoPartes, cupomCurto, cupomQuando } from '../listaFormato.js';
import { lerLista, lerMudancas, listaGuardada, mudar, juntar as juntarFila, novoTmp, repor, idAtual } from './listaFila.js';
import { gruposParaMontar, secaoDoQuadro } from './montarLista.js';
import { lerMontar, gravarMontar, esquecerMontar } from './montarGuardado.js';
import { voar } from './voo.js';
import { NOME_GERAL, grupoGeral, juntarGerais, geralSemPreco, pedidoGeral, secaoGeral } from '../../../backend/src/normaliza/gruposLista.js';
import { useTelaAcesa } from './telaAcesa.js';
import { aplicar } from '../lista/estado.js';
import { lerMercado, gravarMercado } from './mercadoDoDia.js';
import { partes, lerProduto, lerTexto } from './listaTexto.js';
import { enviarTalao, guardarTalao, repetirTalao, descartarTalao, taloesPorEnviar, reenvioAutomatico, aoMudarEnvio } from './talaoEnvio.js';
import { notasGuardadas, atualizarNotas, talaoGuardado, esquecerNotas } from './taloesLocais.js';
import { prepararFoto } from './talaoFoto.js';
import { ICON } from './icons.js';
import { BIGBAG_MARK } from './brand.js';
import { login as loginLocal, logout as logoutLocal, getToken } from '../auth/local.js';
import './cartoon.css';

const APP_VERSION = typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : 'dev';

/* ── helpers ─────────────────────────────────────────────────────────────── */
const Ico = ({ name, size = 24, stroke, color, fill }) =>
  <span style={{ display: 'inline-grid' }} dangerouslySetInnerHTML={{ __html: ICON(name, { size, stroke, color, fill }) }} />;
const Mk = ({ size = 30, chip }) =>
  <span style={{ display: 'inline-grid' }} dangerouslySetInnerHTML={{ __html: BIGBAG_MARK({ size, chip }) }} />;
// Moeda do utilizador (camada locale): definida no load da sessão (/api/me). `eur`
// mantém o nome por compatibilidade mas formata na moeda corrente (PT €, BR R$).
let MOEDA = 'EUR';
const setMoeda = (m) => { if (m) MOEDA = m; setMoedaLista(m); };
const fmtPreco = (v, moeda = MOEDA) => {
  if (v == null || Number.isNaN(Number(v))) return '—';
  // ponto de milhar + vírgula decimal (R$ 2.234,99 / 2.234,99 €) — pt-BR e pt-PT partilham a convenção
  const s = Number(v).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return moeda === 'BRL' ? `R$ ${s}` : `${s} €`;
};
const eur = (v) => fmtPreco(v);
const MES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
// `parseDia` (data-calendário como Date LOCAL, sem deslocar o dia por fuso) vem do módulo
// partilhado normaliza/dia.js — testado no gate.
function dataCurta(s) {
  if (!s) return '';
  const d = parseDia(s); if (!d) return String(s).slice(0, 10);
  const a = new Date(d); a.setHours(0, 0, 0, 0); const hoje = new Date(); hoje.setHours(0, 0, 0, 0);
  const dias = Math.round((hoje - a) / 86400000);
  if (dias === 0) return 'Hoje'; if (dias === 1) return 'Ontem';
  return `${d.getDate()} ${MES[d.getMonth()]}`;
}
const inicial = (s) => (String(s || '?').trim()[0] || '?').toUpperCase();
const lojaCor = (nome) => { const n = String(nome || '').toLowerCase();
  if (n.includes('continente')) return ['#e2231a', 'CO']; if (n.includes('pingo')) return ['#0a8a3f', 'PD'];
  if (n.includes('lidl')) return ['#0050aa', 'LI']; if (n.includes('aldi')) return ['#1f3a93', 'AL'];
  if (n.includes('minipre')) return ['#e94e1b', 'MP']; if (n.includes('auchan')) return ['#e2231a', 'AU'];
  return ['#67b2c9', (nome || '?').slice(0, 2).toUpperCase()]; };
// Logo quadrado da loja; sem logo, o quadrado de cor com as iniciais. Loja nova = pôr o ficheiro em
// v2/logos com o nome da cadeia (minúsculas, sem acentos, hífens).
const LOGOS = Object.entries(import.meta.glob('./logos/*.webp', { eager: true, import: 'default' }))
  .map(([f, url]) => [f.slice(8, -5).replace(/-/g, ' '), url]);
const logoDaLoja = (nome) => {
  const n = ` ${String(nome || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()} `;
  return LOGOS.find(([k]) => n.includes(` ${k} `))?.[1];
};
function LojaLogo({ nome, size = 40 }) {
  const url = logoDaLoja(nome); const st = { width: size, height: size, borderRadius: Math.round(size * 0.26) };
  if (url) return <img className="fdot logo" src={url} alt="" style={st} />;
  const [c, ini] = lojaCor(nome);
  return <span className="fdot" style={{ ...st, background: c, fontSize: Math.round(size * 0.36) }}>{ini}</span>;
}
// DESPENSA: classificação MAIS FINA que a lista. A lista quer corredores grossos (guiar no mercado);
// a despensa é o inventário de casa → detalha. seccaoLista divide a mercearia em CONDIMENTOS (azeites/
// molhos/sal/temperos) e CAFÉ-CHÁ, e separa a CHARCUTARIA — secções próprias com rótulo e ordem.
const SEC_LABEL_DET = {
  frutas: 'Frutas e vegetais', carne: 'Açougue', charcutaria: 'Frios', peixe: 'Peixe e marisco',
  laticinios: 'Laticínios e ovos', padaria: 'Padaria', congelados: 'Congelados',
  massas: 'Massas', arroz: 'Arroz', farinhas: 'Farinhas e amidos', cereais: 'Cereais e aveia',
  leguminosas: 'Leguminosas', conservas: 'Conservas e enlatados', frutos_secos: 'Frutos secos e desidratados',
  azeites_oleos: 'Azeites e óleos', molhos: 'Molhos', temperos: 'Sal, temperos e especiarias',
  cafe_cha: 'Café, chá e infusões', doces: 'Doces e snacks', bebidas: 'Bebidas', higiene: 'Higiene e limpeza',
  mercearia: 'Mercearia', condimentos: 'Molhos, azeites e temperos', outros: 'Outros', // fallback (não-LLM)
};
const SEC_ORDER_DET = ['frutas', 'carne', 'charcutaria', 'peixe', 'laticinios', 'padaria', 'congelados',
  'massas', 'arroz', 'farinhas', 'cereais', 'leguminosas', 'conservas', 'frutos_secos', 'mercearia',
  'azeites_oleos', 'molhos', 'temperos', 'condimentos', 'cafe_cha', 'doces', 'bebidas', 'higiene', 'outros'];
const secDetId = (it) => it.seccao || seccaoLista(it.grupo || grupoDeNome(it.nome), it.nome); // it.seccao = secção canónica (LLM)
function agruparDespensa(itens) {
  const ord = [...itens].sort((a, b) => ((SEC_ORDER_DET.indexOf(secDetId(a)) + 1) || 99) - ((SEC_ORDER_DET.indexOf(secDetId(b)) + 1) || 99));
  const grupos = []; let last = null;
  ord.forEach((it) => { const id = secDetId(it); if (!last || last.id !== id) { last = { id, s: SEC_LABEL_DET[id] || 'Outros', itens: [] }; grupos.push(last); } last.itens.push(it); });
  return grupos;
}

const MOTIF = `<svg class="bg-motif" viewBox="0 0 390 844" preserveAspectRatio="xMidYMid slice"><defs>
  <g id="lf"><path d="M0 0C-10 6-13 18-8 27 1 18 10 9 9 -3 5 -2 1 -1 0 0Z" fill="#d6e6bf"/></g>
  <g id="dr"><path d="M0 -8c5 7 7 10 7 13a7 7 0 1 1-14 0c0-3 2-6 7-13Z" fill="#cfe3e0"/></g></defs>
  <use href="#lf" x="34" y="150"/><use href="#dr" x="356" y="170"/><use href="#lf" x="366" y="360" transform="rotate(40 366 360)"/>
  <use href="#dr" x="24" y="380"/><use href="#lf" x="30" y="600" transform="rotate(-30 30 600)"/><use href="#dr" x="360" y="560"/><use href="#lf" x="352" y="730"/></svg>`;
const Motif = () => <span dangerouslySetInnerHTML={{ __html: MOTIF }} />;

function Ctop({ title, sub, back, amber, av, action, onBack, onAv }) {
  return (
    <div className="ctop">
      {back ? <button className="bk" onClick={onBack} aria-label="Voltar"><Ico name="back" size={24} stroke={2.2} /></button>
        : <span className={`mk ${amber ? 'amber' : ''}`}><Mk size={30} /></span>}
      <div className="hi"><b dangerouslySetInnerHTML={{ __html: title }} />{sub && <span dangerouslySetInnerHTML={{ __html: sub }} />}</div>
      {action}
      {av && <button className="av" onClick={onAv} aria-label={t('mais.conta')}>{av}</button>}
    </div>
  );
}
// BARRA DE BAIXO (2026-12-17): o botão central faz SEMPRE a mesma coisa — ler um talão, a ação mais
// usada. Antes mudava com a tela; o que fazia em cada uma está em docs/UI_Simplificacao_2026-12.md.
function Nav({ cur, go, onTalao }) {
  const fileRef = useRef(null);
  const tabs = [['list', t('nav.lista'), 'lista'], ['receipt', t('nav.compras'), 'notas'], ['more', t('nav.mais'), 'mais']];
  const Tab = ([ic, lb, id]) => (
    <button key={id} className={`nb ${cur === id ? 'on' : ''}`} onClick={() => go(id)}>
      <span className="ni"><Ico name={ic} size={23} stroke={2} /></span>{lb}
    </button>
  );
  return (
    <div className="cnav">
      {tabs.slice(0, 1).map(Tab)}
      <button className="nb nb-talao" onClick={() => fileRef.current?.click()}>
        <span className="nb-scan"><Ico name="camera" size={28} stroke={2.2} color="#5a4410" /></span>{t('nav.lerTalao')}
      </button>
      {tabs.slice(1).map(Tab)}
      <input ref={fileRef} type="file" accept="image/*" capture="environment" style={{ display: 'none' }}
        onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) onTalao(f); }} />
    </div>
  );
}

/* ── auth ────────────────────────────────────────────────────────────────── */
const K_SESSAO = 'bb_v2_sessao';
const lerSessao = () => { try { return JSON.parse(localStorage.getItem(K_SESSAO)); } catch { return null; } };
const guardarSessao = (s) => { try { if (s) localStorage.setItem(K_SESSAO, JSON.stringify(s)); else localStorage.removeItem(K_SESSAO); } catch { /* privado */ } };

export default function AppV2() {
  // abre já com a última sessão conhecida (2027-01-01): com sinal fraco ou o servidor a arrancar ficava só "…", sem limite de tempo,
  // com a lista guardada no telefone. O /api/me confirma em fundo e é ele que manda: 401 → login, 403 → sem acesso.
  const [sessao, setSessao] = useState(() => {
    const ultima = temSessao() ? lerSessao() : null;
    if (!ultima?.user) return undefined;
    setMoeda(ultima.user.moeda);
    return ultima;
  });
  const [confirmada, setConfirmada] = useState(false); // o servidor já respondeu (ou não há como perguntar)
  const entrar = (s) => { setMoeda(s?.user?.moeda); setConfirmada(true); setSessao(s); };
  useEffect(() => {
    verificarSessao().then(entrar).catch((e) => {
      const m = String(e?.message);
      if (m === '403') { guardarSessao(null); return setSessao({ semAcesso: true }); }
      if (m === '401') { guardarSessao(null); return setSessao(null); }
      // sem rede/servidor em baixo ≠ sem sessão: abre com a última sessão conhecida (a lista e as
      // fichas guardadas funcionam offline); quem decide o acesso continua a ser o servidor
      entrar(lerSessao());
    });
  }, []);
  useEffect(() => { if (sessao?.user) guardarSessao(sessao); }, [sessao]);
  // sair: limpa o token (e o test-auth) e volta ao login.
  const sair = () => { logoutLocal(); clearAuth(); guardarSessao(null); esquecerNotas(); esquecerMontar(); setSessao(null); window.location.replace('/'); };
  if (sessao === undefined) return <div className="v2"><div className="v2-load">…</div></div>;
  if (sessao?.semAcesso) return <SemAcesso onSair={sair} />;
  if (!sessao) return <LoginV2 onEntrar={entrar} />;
  // nome legível: o `nome` das claims OIDC (given_name do Google); senão o local-part do email
  // capitalizado (nunca o email inteiro com @domínio).
  const nome = sessao.user?.nome || (sessao.user?.id || '').split('@')[0].replace(/^./, (c) => c.toUpperCase());
  return <Shell nome={nome} onSair={sair} pais={sessao.user?.pais || 'PT'} confirmada={confirmada} />;
}

// Superfície PÚBLICA "BigBag Remédios" (rota /remedios) — utilidade pública, SEM
// login: qualquer pessoa consulta o preço de um remédio nas farmácias do Brasil.
// Reusa a tela Remedios (standalone); os endpoints /api/medicamento/* são públicos.
export function RemediosApp() {
  useEffect(() => { setMoeda('BRL'); }, []); // BR → preços em R$
  return <div className="v2 v2-rx"><Motif /><Remedios standalone /></div>;
}

// Autenticado no IdP mas o email não está na allowlist do BigBag (camada 2).
function SemAcesso({ onSair }) {
  return (
    <div className="v2"><Motif />
      <div className="v2-login">
        <Mk size={64} /><h1>BigBag</h1>
        <p style={{ color: 'var(--ink-2)', font: '500 14px/1.5 var(--font)', textAlign: 'center', margin: '4px 10px 14px' }}>
          A tua conta entrou, mas <b>ainda não tem acesso ao BigBag</b>. Fala com o administrador para te adicionarem.
        </p>
        <button className="cbtn cbtn-leaf" style={{ width: '100%' }} onClick={onSair}>Sair / trocar de conta</button>
      </div>
    </div>
  );
}

function LoginV2({ onEntrar }) {
  const [email, setEmail] = useState(''); const [pass, setPass] = useState('');
  const [erro, setErro] = useState(''); const [aEntrar, setAEntrar] = useState(false);
  async function submeter(e) {
    e.preventDefault(); setErro(''); setAEntrar(true);
    try { await loginLocal(email, pass); onEntrar(await verificarSessao()); }
    catch (err) { setErro(err?.message || 'Email ou senha inválidos.'); }
    finally { setAEntrar(false); }
  }
  return (
    <div className="v2"><Motif />
      <div className="v2-login">
        <Mk size={64} /><h1>BigBag</h1><div className="ver">v{APP_VERSION}</div>
        <form onSubmit={submeter} style={{ display: 'flex', flexDirection: 'column', gap: 8, width: '100%', marginTop: 8 }}>
          <input placeholder="Email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoCapitalize="none" autoComplete="username" />
          <input placeholder="Senha" type="password" value={pass} onChange={(e) => setPass(e.target.value)} autoComplete="current-password" />
          {erro && <div className="v2-err">{erro}</div>}
          <button className="cbtn cbtn-leaf" disabled={aEntrar || !email || !pass}>{aEntrar ? '…' : 'Entrar'}</button>
        </form>
      </div>
    </div>
  );
}

/* ── shell + router ──────────────────────────────────────────────────────── */
// Talão partilhado (Share Target/Android): o SW guardou o ficheiro nesta cache
// antes de reencaminhar para /?compartilhado=1. Lê-o uma vez e apaga-o. (Mesma
// mecânica da v1 — replicada aqui porque a v1 está congelada e a v2 é o default.)
async function lerTalaoPartilhado() {
  try {
    if (!('caches' in window)) return null;
    const cache = await caches.open('bigbag-partilha');
    const res = await cache.match('/__talao_partilhado');
    if (!res) return null;
    const blob = await res.blob();
    const nome = decodeURIComponent(res.headers.get('X-Nome') || 'talao');
    await cache.delete('/__talao_partilhado');
    return new File([blob], nome, { type: blob.type || 'image/jpeg' });
  } catch { return null; }
}
// Menu do avatar (topo do Início): seletor de país (PT/BR) + sair do app. Mudar o país
// persiste (/api/me/pais) e RECARREGA a app — re-busca tudo na nova moeda/locale.
const PAISES = [['PT', '🇵🇹', 'Portugal', '€'], ['BR', '🇧🇷', 'Brasil', 'R$']];
function MenuConta({ user, pais, onFechar, onSair }) {
  useVoltarFecha(onFechar);
  const [aMudar, setAMudar] = useState(null); const visao = useVisao();
  const mudar = async (p) => {
    if (p === pais || aMudar) return; setAMudar(p);
    try {
      const novo = await definirPais(p), s = lerSessao(); // o app reabre com a sessão guardada: já com a moeda nova
      if (s?.user) guardarSessao({ ...s, user: { ...s.user, ...novo } });
      window.location.reload();
    } catch { setAMudar(null); }
  };
  return (
    <div className="conta-bg" onClick={onFechar}>
      <div className="conta" onClick={(e) => e.stopPropagation()}>
        <div className="conta-h"><span className="conta-av">{inicial(user)}</span><b>{user}</b></div>
        <div className="conta-cap">{t('visao.titulo')}</div>
        <div className="conta-paises">
          {[['nomes', 'list'], ['figuras', 'cart']].map(([v, ic]) => (
            <button key={v} className={`conta-pais ${v === visao ? 'on' : ''}`} aria-pressed={v === visao} onClick={() => escolherVisao(v)}>
              <Ico name={ic} size={19} color="var(--leaf-d)" /><span className="conta-pn">{t(`visao.${v}`)}<span className="conta-mo"> · {t(`visao.${v}Sub`)}</span></span>
              {v === visao && <Ico name="check" size={17} color="var(--leaf-d)" />}
            </button>
          ))}
        </div>
        <div className="conta-cap">País</div>
        <div className="conta-paises">
          {PAISES.map(([p, fl, nm, mo]) => (
            <button key={p} className={`conta-pais ${p === pais ? 'on' : ''}`} disabled={!!aMudar} onClick={() => mudar(p)}>
              <span className="conta-fl">{fl}</span><span className="conta-pn">{nm}<span className="conta-mo"> · {mo}</span></span>
              {aMudar === p ? <span className="conta-sp">…</span> : p === pais ? <Ico name="check" size={17} color="var(--leaf-d)" /> : null}
            </button>
          ))}
        </div>
        <div style={{ textAlign: 'center', font: '600 12px var(--font)', color: 'var(--ink-3)', margin: '6px 0 10px' }}>BigBag · versão {APP_VERSION}</div>
        <button className="conta-sair" onClick={onSair}><Ico name="logout" size={17} /> Sair do app</button>
      </div>
    </div>
  );
}
const TABS = new Set(['lista', 'notas', 'mais']);
const MAX_CMP = 6; // produtos por comparação (Comparar e Histórico)
const COM_REGUA = new Set([...TABS, 'comparar', 'ficha', 'historico']); // + o scanner em modo consulta
function Shell({ nome, onSair, pais, confirmada }) {
  const [view, setView] = useState({ id: 'lista', p: {} });
  const [nav] = useState(() => { const n = criarNavegacao(window.history, { abas: TABS, mostrar: setView }); definirNavegacao(n); return n; });
  // CESTO DE COMPARAÇÃO (vive no Shell → persiste no vai-e-volta do scan). Limpa-se ao
  // entrar numa ABA principal → a tela Comparar "começa limpa" a cada entrada deliberada,
  // e enche-se com SCANS (≠ Histórico, que mostra o já-consultado).
  const [cmp, setCmp] = useState([]); // [{ ean, nome }]
  const [conta, setConta] = useState(false); // menu do avatar (país + sair)
  const addCmp = useCallback((it) => setCmp((c) => (it?.ean && !c.some((x) => String(x.ean) === String(it.ean)) && c.length < MAX_CMP) ? [...c, { ean: String(it.ean), nome: it.nome || null }] : c), []);
  const removeCmp = useCallback((ean) => setCmp((c) => c.filter((x) => String(x.ean) !== String(ean))), []);
  const clearCmp = useCallback(() => setCmp([]), []);
  // com as Compras já abertas, a régua entrega-lhes a foto do talão por aqui (senão abre-as com ela)
  const enviarNasCompras = useRef(null);
  // BASE LOCAL: pré-carrega as fichas (identificação+nutrição de ~63k EANs PT+Mercadona-ES)
  // para o scan responder instantâneo/offline. Fire-and-forget, auto-limitada a 1x/hora.
  useEffect(() => { sincronizarFichasBulk(); }, []);
  // BUSCA LOCAL: replica o histórico de itens comprados no telefone (pesquisa offline). F&F.
  useEffect(() => { sincronizarCompras(); }, []);
  // fotos de talão que não chegaram ao servidor: vão sozinhas quando a internet voltar, em qualquer tela
  useEffect(() => reenvioAutomatico('v2'), []);
  // cópia dos talões no telefone: é por ela que uma foto repetida se reconhece antes de enviar (o app abre na Lista, não nas Compras)
  useEffect(() => { atualizarNotas().catch(() => {}); }, []);
  const go = useCallback((id, p = {}, opts = {}) => {
    if (TABS.has(id)) setCmp([]); // aba principal → a comparação recomeça limpa
    nav.ir(id, p, opts); // replace: não empilha (substitui a tela atual)
  }, [nav]);
  const back = useCallback(() => nav.voltar(), [nav]);
  useEffect(() => {
    const f = (e) => nav.aoVoltar(e.state);
    window.addEventListener('popstate', f);
    return () => window.removeEventListener('popstate', f);
  }, [nav]);
  // Share Target: se viemos de /?compartilhado=1, lê o ficheiro guardado pelo SW
  // e abre as Compras a enviá-lo (a v1 fazia isto; sem isto a partilha some).
  useEffect(() => {
    const sp = new URLSearchParams(window.location.search);
    if (!sp.has('compartilhado')) return;
    const tipo = sp.get('compartilhado'); const link = sp.get('link');
    if (tipo === 'receita' && !confirmada) return; // importa-se uma vez só: com a sessão vencida o link perdia-se no login (o talão fica guardado)
    window.history.replaceState(null, '', '/');
    if (tipo === 'receita' && link) { _linkPartilhado = link; go('receitas'); return; } // link de receita partilhado
    (async () => { const file = await lerTalaoPartilhado(); if (file) go('notas', { partilhado: file }); })();
  }, [go, confirmada]);
  // a régua aparece nas abas, na comparar, no histórico, na ficha e na CONSULTA por scan (não nos fluxos de
  // tarefa do scanner: identificar linha/adicionar à lista/comparar, que voltam).
  const consultaScan = view.id === 'scanner' && !view.p?.itemId && !view.p?.paraLista && !view.p?.paraComparar && !view.p?.paraDespensa;
  const navCur = COM_REGUA.has(view.id) || consultaScan ? view.id : null;
  const onTalao = (f) => { if (enviarNasCompras.current) enviarNasCompras.current(f); else go('notas', { partilhado: f }); };
  const common = { go, back, user: nome, onSair, abrirConta: () => setConta(true), cmp, addCmp, removeCmp, clearCmp, enviarNasCompras, onTalao }; // `user` (não `nome`) p/ não colidir com o `nome` de produto nas params de tela
  const Screen = {
    lista: Lista, historico: Historico, mais: Mais,
    notas: Notas, gastos: Gastos, gastoscat: GastosCat, ficha: Ficha, comparar: Comparar,
    texto: Texto, despensa: Despensa, recibo: Recibo, receitas: Receitas, promocoes: Promocoes, perfilsaude: PerfilSaude,
    scanner: Scanner, voz: Voz, busca: Busca,
  }[view.id] || Lista;
  return (
    <div className="v2"><Motif />
      {/* a ficha é uma por produto: ao passar de um para outro nasce de novo, e o que ainda vinha do anterior perde-se com ele */}
      <Screen key={view.id === 'ficha' ? `ficha:${view.p?.ean || ''}:${view.p?.sku_id || ''}:${view.p?.item_id || ''}` : view.id} {...common} {...view.p} />
      {navCur && <Nav cur={navCur} go={go} onTalao={onTalao} />}
      {conta && <MenuConta user={nome} pais={pais} onFechar={() => setConta(false)} onSair={onSair} />}
    </div>
  );
}

// a tela ainda está aberta? (câmera, microfone e respostas que chegam depois de sair)
function useNaTela() {
  const r = useRef(true);
  useEffect(() => { r.current = true; return () => { r.current = false; }; }, []);
  return r;
}

// a estrela dourada dos mais comprados (dono, 2026-12-24)
const Estrela = () => <svg className="estrela" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.6l2.9 6 6.6.9-4.8 4.6 1.2 6.5L12 17.5l-5.9 3.1 1.2-6.5L2.5 9.5l6.6-.9z" /></svg>;
// Visão "figuras": quadros com desenho e nome curto (Lista, talão). O desenho escolhe-se pelo nome COMPLETO.
function Desenho({ nome, grupo }) {
  const [lado, corpo] = SVG[iconeDaLista(nome, grupo)];
  return <svg viewBox={`0 0 ${lado} ${lado}`} aria-hidden="true" dangerouslySetInnerHTML={{ __html: corpo }} />;
}
let _promos = []; let _paradas = []; // última resposta: não pisca ao voltar à Lista
// Uma compra como linha de talão (Compras): loja, dia, pontinhos, valor.
function LinhaCompra({ n, onClick }) {
  const loja = n.loja || n.mercado || 'Outro';
  return (
    <button className="lc" onClick={onClick} disabled={!onClick}>
      <LojaLogo nome={loja} size={38} />
      <span className="lc-t"><b>{loja}</b><span>{dataCurta(n.data)}{n.aLer ? ` · ${t('talao.lendoItens')}` : n.n_itens ? ` · ${n.n_itens} itens` : ''}{!!n.conferir && <em className="lc-conf">{t('talao.conferirCurto')}</em>}</span></span>
      <span className="lc-p" aria-hidden="true" />
      {n.aLer && <span className="jc-spin" />}
      <span className="lc-v">{eur(n.total)}</span>
    </button>
  );
}

/* ── MAIS — tudo o que se usa de vez em quando ───────────────────────────── */
function Mais({ go, user, abrirConta }) {
  const [perfis, setPerfis] = useState([]);
  useEffect(() => { listarPerfis().then((p) => setPerfis(p || [])).catch(() => {}); }, []);
  const ativo = perfis.find((p) => p.ativo) || perfis[0];
  const consultar = [['scan', 'mais.codigo', () => go('scanner', { k: Date.now() })], ['photoprod', 'mais.foto', () => go('scanner', { k: Date.now(), modoIni: 'foto' })],
    ['mic', 'mais.voz', () => go('voz')], ['search', 'mais.nome', () => go('texto')]];
  const blocos = [['recipe', 'receitas', () => { primeReceitas(); go('receitas'); }], ['talao', 'despensa', () => go('despensa')],
    ['compare', 'comparar', () => go('comparar')], ['history', 'historico', () => go('historico')]];
  const linhas = [['leaf', t('mais.saude'), ativo?.nome, () => go('perfilsaude')], ['user', t('mais.conta'), user, abrirConta]];
  return (
    <>
      <Ctop title={t('nav.mais')} />
      <div className="scrollarea">
        <div className="consulta">
          <span className="mkbig"><Mk size={96} /></span>
          <b>{t('mais.consultar')}</b><p>{t('mais.consultarSub')}</p>
          <div className="cs-m">{consultar.map(([ic, k, on]) => <button key={k} onClick={on}><span><Ico name={ic} size={25} stroke={2} /></span>{t(k)}</button>)}</div>
        </div>
        <div className="blocos">{blocos.map(([ic, k, on]) => (
          <button key={k} className={`blc ${k}`} onClick={on}><Ico name={ic} size={46} stroke={1.7} /><b>{t(`mais.${k}`)}</b><span>{t(`mais.${k}Sub`)}</span></button>))}</div>
        <div className="mlinhas">{linhas.map(([ic, tt, v, on]) => (
          <button key={tt} onClick={on}><Ico name={ic} size={21} stroke={2} color="var(--leaf-d)" /><b>{tt}</b><span>{v}</span><i><Ico name="chevron" size={16} stroke={2.4} /></i></button>))}</div>
        <div className="v2-ver">BigBag · versão {APP_VERSION}</div>
      </div>
    </>
  );
}

/* ── PROMOÇÕES do que a casa já comprou (qualquer marca) ─ */
// loja cuja leitura falha há dias: sem isto, as promoções dela somem e parece que não há nenhuma
function PromosParadas({ paradas }) {
  return paradas.map((p) => <p className="promo-parada" key={p.loja}>{t('promo.parada', { loja: p.loja, dia: p.desde.slice(5).split('-').reverse().join('/') })}</p>);
}

function Promocoes({ back, promos = [], paradas = [] }) {
  const [naLista, setNaLista] = useState(() => new Set());
  const [loja, setLoja] = useState(null);
  const chave = (s) => normCat(nomeItem(s)).trim();
  useEffect(() => { lerLista().then(({ itens }) => setNaLista((s) => new Set([...s, ...itens.map((i) => chave(i.nome))]))); }, []);
  const juntar = (nome) => { setNaLista((s) => new Set(s).add(chave(nome))); juntarFila([{ nome }]); };
  const Linha = (p) => {
    const x = promoPartes(p); const tem = naLista.has(chave(p.compramos));
    return (
      <div className="etq gr" key={`${p.loja}|${x.produto}|${p.de}`}>
        <span className="etq-l"><LojaLogo nome={p.loja} size={26} />{x.loja}</span>
        <span className="etq-n">{x.produto}</span>
        <span className="etq-p"><b>{x.preco}</b><s>{x.antes}</s></span>
        <span className="etq-s">{x.comparar && <>{x.comparar}<br /></>}{x.quando}{p.mais > 0 && <><br />{t(p.mais === 1 ? 'promo.mais1' : 'promo.mais', { n: p.mais, nome: p.compramos })}</>}</span>
        <button className={`promo-add ${tem ? 'on' : ''}`} disabled={tem} aria-label={t(tem ? 'promo.naLista' : 'promo.juntar', { nome: p.compramos })}
          onClick={() => juntar(p.compramos)}><Ico name={tem ? 'check' : 'plus'} size={18} stroke={2.6} /></button>
      </div>
    );
  };
  const lojas = [...new Set(promos.map((p) => p.loja))].sort();
  const doFiltro = promos.filter((p) => !loja || p.loja === loja);
  const agora = doFiltro.filter((p) => !p.comeca_depois), breve = doFiltro.filter((p) => p.comeca_depois);
  return (
    <>
      <Ctop title={t('promo.titulo')} sub={t('promo.sub')} back onBack={back} />
      <div className="scrollarea">
        <PromosParadas paradas={paradas} />
        {!promos.length && <p className="empty">{t('promo.vazio')}</p>}
        {lojas.length > 1 && <div className="promo-lojas">{[null, ...lojas].map((l) => (
          <button key={l || 'todas'} className={loja === l ? 'on' : ''} aria-pressed={loja === l} onClick={() => setLoja(l)}>{l || t('promo.todas')}</button>))}</div>}
        {agora.length > 0 && <><div className="sec">{t('promo.agora')}</div><div className="prateleira">{agora.map(Linha)}</div></>}
        {breve.length > 0 && <><div className="sec">{t('promo.breve')}</div><div className="prateleira">{breve.map(Linha)}</div></>}
      </div>
    </>
  );
}

/* ── BUSCA nas compras (LOCAL) ───────────────────────────────────────────── */
// Pesquisa o histórico de itens comprados (réplica offline no telefone, ver compras.js):
// "o que comprei, onde, quando e quanto paguei". Campo no topo + autocomplete + realce do
// termo no nome. Cada resultado = UMA compra (ocorrência) → toca p/ abrir o talão.
const ACENTOS_RE = { a: '[aáàâãä]', e: '[eéèêë]', i: '[iíìîï]', o: '[oóòôõö]', u: '[uúùûü]', c: '[cç]' };
// padrão que realça os termos no nome ORIGINAL (com acentos), embora o utilizador digite sem.
function padraoRealce(termos) {
  const partes = (termos || []).filter(Boolean).map((t) => t.split('').map((ch) => (
    ACENTOS_RE[ch] || ch.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  )).join(''));
  if (!partes.length) return null;
  try { return new RegExp(`(${partes.join('|')})`, 'gi'); } catch { return null; }
}
function Realce({ texto, re }) {
  const s = String(texto || '');
  if (!re) return s;
  const out = []; let last = 0; re.lastIndex = 0; let m;
  while ((m = re.exec(s))) {
    if (m.index > last) out.push(s.slice(last, m.index));
    out.push(<mark className="bhl" key={m.index}>{m[0]}</mark>);
    last = m.index + m[0].length;
    if (m.index === re.lastIndex) re.lastIndex += 1; // nunca ciclo infinito
  }
  if (last < s.length) out.push(s.slice(last));
  return out;
}
function Busca({ go, back }) {
  const [q, setQ] = useState('');
  const [res, setRes] = useState(null);   // ocorrências (compras) — null = ainda a computar
  const [sug, setSug] = useState([]);     // autocomplete: nomes distintos
  const [chips, setChips] = useState(['Leite', 'Café', 'Pão', 'Banana']); // exemplos (estado vazio)
  useEffect(() => {
    sincronizarCompras();
    sugestoesCompras('', 4).then((s) => { if (s && s.length) setChips(s); }).catch(() => {});
  }, []);
  useEffect(() => {
    const termo = q.trim();
    if (!termo) { setRes(null); setSug([]); return undefined; }
    let vivo = true;
    Promise.all([buscarCompras(termo), sugestoesCompras(termo, 5)]).then(([r, s]) => {
      if (!vivo) return;
      setRes(r);
      setSug((s || []).filter((x) => x.toLowerCase() !== termo.toLowerCase()).slice(0, 4));
    }).catch(() => { if (vivo) { setRes([]); setSug([]); } });
    return () => { vivo = false; };
  }, [q]);
  const termos = useMemo(() => normBusca(q).trim().split(/\s+/).filter(Boolean), [q]);
  const re = useMemo(() => padraoRealce(termos), [termos]);
  return (
    <>
      <div className="ctop busca-top">
        <button className="bk" onClick={back} aria-label="Voltar"><Ico name="back" size={24} stroke={2.2} /></button>
        <input className="busca-in" value={q} onChange={(e) => setQ(e.target.value)} autoFocus
          placeholder="busque produtos nas notas" inputMode="search" enterKeyHint="search"
          autoComplete="off" autoCorrect="off" spellCheck={false} aria-label="Buscar produto" />
        {q && <button className="busca-x" onClick={() => setQ('')} aria-label="Limpar"><Ico name="close" size={20} stroke={2.2} /></button>}
      </div>
      <div className="scrollarea">
        {!q.trim() ? (
          <div className="busca-empty">
            <span className="be-ic"><Ico name="search" size={54} stroke={1.6} color="#c2cdca" /></span>
            <div className="be-t">Busque um produto</div>
            <div className="be-s">Digite o nome de um item para encontrá-lo em todas as suas compras — ex.: arroz, café, remédio.</div>
            <div className="be-chips">{chips.map((c) => (
              <button key={c} className="be-chip" onClick={() => setQ(nomeTalao(c))}>{nomeTalao(c)}</button>
            ))}</div>
          </div>
        ) : (
          <>
            {sug.length > 0 && (
              <div className="busca-sug">
                {sug.map((s) => (
                  <button key={s} className="bsug" onClick={() => setQ(s)}>
                    <Ico name="search" size={13} stroke={2.2} color="var(--ink-2)" />
                    <span><Realce texto={nomeTalao(s)} re={re} /></span>
                  </button>
                ))}
              </div>
            )}
            {res == null ? <p className="empty">…</p>
              : res.length === 0 ? <p className="empty">Nada encontrado para “{q.trim()}”.</p>
                : (
                  <>
                    <div className="busca-count">{res.length} {res.length === 1 ? 'resultado' : 'resultados'}</div>
                    {res.map((it) => {
                      const marca = limparMarca(it.marca);
                      return (
                        <div className="frow" key={it.id} onClick={() => go('recibo', { id: it.fatura_id })}>
                          <LojaLogo nome={it.loja} />
                          <div className="fb">
                            <div className="fn"><Realce texto={nomeTalao(it.produto)} re={re} />{marca && <em className="ri-marca">{marca}</em>}</div>
                            <div className="fs">{it.loja || 'Compra'} · {dataCurta(it.data)}</div>
                          </div>
                          <span className="fp">{eur(it.preco)}</span>
                        </div>
                      );
                    })}
                  </>
                )}
          </>
        )}
      </div>
    </>
  );
}

/* ── PERFIL DE SAÚDE (editor de características) ──────────────────────────── */
// Os 6 grupos do editor ↔ campos do `resumo` (as ATIVAS são as que a avaliação lê).
// `nut` mapeia em `metas` (array novo), distinto do `nutrientes` (objeto) que o LLM extrai.
const GRUPOS_SAUDE = [
  { key: 'obj', campo: 'objetivos', t: 'Objetivos', gi: 'spark', c: 'var(--leaf)', s: 'var(--leaf-soft)', d: 'var(--leaf-d)' },
  { key: 'cond', campo: 'condicoes', t: 'Saúde', gi: 'heart', c: '#d98a3c', s: 'var(--amber-soft)', d: 'var(--amber-d)' },
  { key: 'diet', campo: 'restricoes', t: 'Dieta', gi: 'leaf', c: 'var(--leaf)', s: 'var(--leaf-soft)', d: 'var(--leaf-d)' },
  { key: 'pref', campo: 'preferir', t: 'Preferir', gi: 'check', c: '#5b8fb0', s: '#dcebf2', d: '#345f7d' },
  { key: 'evit', campo: 'evitar', t: 'Evitar', gi: 'close', c: 'var(--coral)', s: 'var(--coral-soft)', d: '#a8451f' },
  { key: 'nut', campo: 'metas', t: 'Nutrientes', gi: 'spark', c: '#8a8a3c', s: '#ecedcf', d: '#5f5f1c' },
  { key: 'sup', campo: 'suplementos', t: 'Suplementos', gi: 'plate', c: '#8a5fb0', s: '#ece3f5', d: '#6a449a' },
  { key: 'med', campo: 'medicacao', t: 'Medicação', gi: 'bell', c: '#3f9a8f', s: '#d9efe9', d: '#2f7268' },
  { key: 'ativ', campo: 'atividade_fisica', t: 'Atividade física', gi: 'spark', c: '#c2557a', s: '#f6e1ea', d: '#9c3f60' },
];
// Catálogo de sugestões por grupo (genérico, reutilizável) — alimenta a aba "Adicionar".
// Curado e neutro; o utilizador escolhe. Strings simples (= os arrays do resumo).
const CATALOGO_SAUDE = {
  obj: ['Perder gordura', 'Ganhar massa muscular', 'Reduzir colesterol (LDL)', 'Estabilizar a glicemia', 'Mais energia', 'Melhorar o sono', 'Reduzir inflamação', 'Mais saciedade', 'Saúde óssea', 'Saúde do coração'],
  cond: ['Hipertensão', 'Colesterol alto', 'Pré-diabetes', 'Diabetes', 'Resistência à insulina', 'Menopausa', 'Osteopenia', 'Refluxo', 'Saúde intestinal', 'Ácido úrico / gota'],
  diet: ['Mediterrânea', 'Baixo índice glicémico', 'Défice calórico', 'Low-carb', 'Sem glúten', 'Sem lactose', 'Vegetariana', 'Vegana', 'Jejum intermitente', 'Menos sal', 'Menos álcool'],
  pref: ['Peixe gordo', 'Proteína magra', 'Proteína vegetal', 'Legumes', 'Fruta de baixo IG', 'Leguminosas', 'Aveia / integrais', 'Azeite', 'Frutos secos', 'Iogurte sem açúcar'],
  evit: ['Açúcar adicionado', 'Ultraprocessados', 'Fritos', 'Enchidos', 'Refrigerantes', 'Pão branco / refinados', 'Gordura saturada em excesso', 'Carne vermelha em excesso', 'Adoçantes artificiais', 'Margarina'],
  nut: ['+ Proteína', '+ Fibra', '− Açúcares', '− Sódio', '− Gordura saturada', '+ Ómega-3', '+ Cálcio', '+ Vitamina D', '+ Magnésio', '+ Potássio', '+ Ferro'],
  sup: ['Ómega-3', 'Vitamina D', 'Vitamina B12', 'Magnésio', 'Cálcio', 'Ferro', 'Zinco', 'Multivitamínico', 'Probióticos', 'Psyllium / fibra', 'Whey / proteína', 'Creatina', 'Colagénio', 'Coenzima Q10'],
  med: ['Metformina', 'Ozempic / Mounjaro', 'Estatina', 'Anti-hipertensor', 'Levotiroxina', 'Insulina', 'Anticoagulante', 'Antidepressivo', 'Contracetivo', 'Anti-inflamatório'],
  ativ: ['Musculação', 'Corrida', 'Caminhada', 'Pilates', 'Yoga', 'Natação', 'Ciclismo', 'CrossFit', 'Treino 3-4x/semana', 'Sedentário'],
};

/* ── LISTA ───────────────────────────────────────────────────────────────── */
// Cor por MEMBRO (perfil): cada membro recebe uma cor estável da paleta (por ordem
// de id, suporta N membros). Sue→verde, Gustavo→azul nos 2 primeiros, como o spec.
const MEMBRO_CORES = ['#3f7a3f', '#5a6fb0', '#e0734f', '#c8851f', '#8a5fb0', '#3f9a8f'];



// Gesto SWIPE-PARA-APAGAR (arrasta p/ a direita > 90px → remove). PARTILHADO pela linha activa e pela
// do carrinho. Devolve dx (translação), g (ref do gesto, p/ o onClick saber se está a arrastar) e os
// handlers de toque para espalhar no card.
function useSwipeDelete(onRemover) {
  const [dx, setDx] = useState(0);
  const g = useRef({ x0: 0, y0: 0, horiz: false, mov: false, dx: 0 });
  const onTouchStart = (e) => { const t = e.touches[0]; g.current = { x0: t.clientX, y0: t.clientY, horiz: false, mov: true, dx: 0 }; };
  const onTouchMove = (e) => {
    const r = g.current; if (!r.mov) return;
    const t = e.touches[0]; const dX = t.clientX - r.x0; const dY = t.clientY - r.y0;
    if (!r.horiz && Math.abs(dX) > Math.abs(dY) + 6) r.horiz = true;
    if (r.horiz) { r.dx = Math.max(0, dX); setDx(r.dx); }
  };
  const onTouchEnd = () => { const r = g.current; r.mov = false; if (r.horiz && r.dx > 90) onRemover(); setDx(0); };
  return { dx, g, touch: { onTouchStart, onTouchMove, onTouchEnd } };
}

// TOQUE LONGO num item: abre os detalhes (dono, 2026-12-23). Mexer o dedo (rolar, arrastar) cancela; o clique de levantar o dedo não conta,
// nem no item (ficava marcado) nem no fundo da folha que entretanto abriu (fechava-a). `fn` null = sem detalhes.
const TOQUE_LONGO_MS = 500, TREME_PX = 10;
function engolirClique() {
  const nao = (e) => { e.preventDefault(); e.stopPropagation(); };
  const largou = () => setTimeout(() => window.removeEventListener('click', nao, true), 350); // o clique vem logo a seguir a levantar o dedo
  window.addEventListener('click', nao, true);
  for (const t of ['pointerup', 'pointercancel']) window.addEventListener(t, largou, { capture: true, once: true });
}
function useToqueLongo(fn) {
  const r = useRef({});
  const parar = () => clearTimeout(r.current.id);
  useEffect(() => parar, []);
  return {
    onPointerDown: (e) => {
      parar(); r.current = { x: e.clientX, y: e.clientY };
      if (fn && !e.button) r.current.id = setTimeout(() => { engolirClique(); navigator.vibrate?.(15); fn(); }, TOQUE_LONGO_MS);
    },
    onPointerMove: (e) => { if (Math.hypot(e.clientX - r.current.x, e.clientY - r.current.y) > TREME_PX) parar(); },
    onPointerUp: parar, onPointerCancel: parar, onPointerLeave: parar,
    onContextMenu: (e) => { if (fn) e.preventDefault(); },
  };
}

// O que a linha mostra (dono, 2026-12-20: "mais simples"): a quantidade só quando diz algo (mais de 1,
// ou um peso que alguém escolheu; o peso habitual calculado fica nos detalhes) e UM valor à direita, a
// promoção em vigor ou o preço. O resto (−/+, tipos, promoção completa, apagar) abre no "⋯".
const qtdLinha = (it) => (it.unidade ? (it.medida_derivada ? '' : qtdTxt(it)) : (it.quantidade || 1) > 1 ? qtdTxt(it).replace(/ un$/, '×') : '');
const precoOuNada = (it) => { const p = precoLista(it); return p === SEM_PRECO ? null : p; };
// produto a peso: a promoção mostra-se por kg ("Batata 1 kg … 2,69 €" era o preço do saco de 3 kg)
const precoPromo = (it, p) => (it.unidade && p.por_base && p.unidade_base === it.unidade ? `${eur(p.por_base)}/${it.unidade}` : promoPartes(p).preco);
// Lista para um mercado: o que a casa lá compra deste item ("Meio-gordo · Mimosa · 1 L"); o nome só quando
// acrescenta ao que está escrito na lista.
function produtoDeLa(it) {
  if (!it.la) return null;
  const n = nomeTalao(it.la.nome);
  return [n.toLowerCase() !== nomeTalao(it.nome).toLowerCase() && n, it.la.marca && limparMarca(it.la.marca), !it.unidade && fmtTamanho(it.la.tamanho), it.la.pago && t('lista.pagoLa', { v: eur(it.la.pago) })].filter(Boolean).join(' · ') || null;
}
function ItemLista({ it, nome, cor, onApanhar, onRemover, onAbrir, mais, riscaCor, destaque, innerRef }) {
  const longo = useToqueLongo(riscaCor ? null : () => onAbrir(it));
  const { dx, g, touch } = useSwipeDelete(() => onRemover(it));
  const q = qtdLinha(it), preco = precoOuNada(it);
  const promo = it.promo && !it.promo.comeca_depois ? it.promo : null;
  const cupom = it.cupons?.find((c) => !c.comeca_depois);
  const apanhar = () => { if (!g.current.horiz) onApanhar(it, !riscaCor); };
  return (
    <div className="swrow" ref={innerRef} data-id={it.id}>
      <div className="swrow-bg" style={{ visibility: dx ? 'visible' : 'hidden' }}><Ico name="close" size={18} /></div>
      <div className={`item lin ${riscaCor ? 'risca' : ''} ${destaque ? 'novo' : ''}`} style={{ transform: `translateX(${dx}px)`, transition: dx ? 'none' : 'transform .18s', '--risca-cor': riscaCor || 'transparent' }} {...touch}>
        <button className="lin-a" {...longo} onClick={apanhar}>
          <span className="lquad" style={{ borderColor: cor }} />
          <span className="lin-n"><span className="iname">{nome}</span>{q && <b>{q}</b>}
            {it.quais ? <span className="lin-la">{it.quais}</span> : it.la === null ? <span className="lin-la nunca">{t('lista.nuncaLa')}</span> : produtoDeLa(it) && <span className="lin-la">{produtoDeLa(it)}</span>}
            {!riscaCor && cupom && <span className="lin-la cupom">{cupomCurto(cupom)}</span>}</span>
        </button>
        {riscaCor
          ? <span className="risca-tick"><Ico name="check" size={17} stroke={3} color="#fff" /></span>
          : <button className="lin-d" disabled={!mais} aria-label={t('lista.detalhes', { nome })} onClick={() => { if (!g.current.horiz) onAbrir(it); }}>
            {promo ? <span className="lin-promo"><LojaLogo nome={promo.loja} size={20} />{precoPromo(it, promo)}</span> : preco && <span>{preco}</span>}
            {mais && <Ico name="more" size={19} stroke={2.4} color="#6b7a5c" />}
          </button>}
      </div>
    </div>
  );
}

// "Semidesnatado" não cabe num terço de telefone: letra menor, para não partir a palavra. O mesmo (e três linhas) para nomes compridos
const longa = (nome) => (nome.length > 24 || nome.split(/[ -]/).some((w) => w.length > 9) ? 'longa' : undefined);
// Nos quadros todos os nomes se escrevem do mesmo jeito: "Cenoura ralada" e "Couve flor" ao lado de "Farinha de Trigo" pareciam descuido
const rotulo = (nome) => String(nome || '').replace(/(^|\s)(?!(?:de|da|do|das|dos|em|com|sem|para|e|a|ao)\s)(\p{Ll})/gu, (_, a, b) => a + b.toUpperCase());
// O mesmo item na visão "figuras": tocar no quadro APANHA, "⋯" abre os detalhes (é lá que se apaga). Por baixo do nome,
// UMA informação: não há neste mercado > promoção em vigor > cupom > preço. Quem pediu lê-se nos detalhes.
function ItemFigura({ it, nome, onApanhar, onAbrir, mais, riscaCor, destaque, innerRef }) {
  const longo = useToqueLongo(riscaCor ? null : () => onAbrir(it));
  const q = qtdLinha(it), preco = precoOuNada(it);
  const promo = it.promo && !it.promo.comeca_depois ? it.promo : null;
  const cupom = it.cupons?.find((c) => !c.comeca_depois);
  return (
    <div className={`fq ${riscaCor ? 'risca' : ''} ${destaque ? 'novo' : ''}`} ref={innerRef} data-id={it.id} style={{ background: riscaCor || corDaSecao(it.grupo) }}>
      <button className="fq-a" {...longo} onClick={() => onApanhar(it, !riscaCor)}>
        {riscaCor ? <Ico name="check" size={42} stroke={3} color="#fff" /> : <Desenho nome={nomeTalao(it.nome)} grupo={it.grupo} />}
        <b className={longa(nome)}>{rotulo(nome)}</b>
        {it.quais ? <small className="quais">{it.quais}</small> : it.la === null ? <small>{t('lista.nuncaLa')}</small> : promo ? <small className="promo"><LojaLogo nome={promo.loja} size={16} />{precoPromo(it, promo)}</small>
          : cupom ? <small className="promo">{cupomCurto(cupom)}</small> : preco && <small>{preco}</small>}
      </button>
      {q && <span className="fq-q">{q}</span>}
      {mais && <button className="fq-d" disabled={!!riscaCor} aria-label={t('lista.detalhes', { nome })} onClick={() => onAbrir(it)}><Ico name="more" size={19} stroke={2.6} color="#fff" /></button>}
    </div>
  );
}

// DETALHES de um produto da lista: tudo o que antes ocupava a linha.
function ItemSheet({ it, mercado, onFechar, onDelta, onDeltaMedida, onLevar, onFormas, onRemover }) {
  useVoltarFecha(onFechar);
  const p = it.promo && promoPartes(it.promo);
  const levar = it.qtd_habitual > 1 && (it.quantidade || 1) !== it.qtd_habitual && !it.unidade;
  const passo = (d) => (it.unidade ? onDeltaMedida : onDelta)(it, d);
  const desc = [...(mercado ? [produtoDeLa(it)] : [it.marca && limparMarca(it.marca), fmtTamanho(it.tamanho)]), it.adicionado_por && t('lista.pedidoPor', { nome: it.adicionado_por })].filter(Boolean).join(' · ');
  return (
    <div className="sheet-bg" onClick={onFechar}>
      <div className="sheet itsheet" role="dialog" aria-label={nomeTalao(it.nome)} onClick={(e) => e.stopPropagation()}>
        <div className="sheet-h"><b>{nomeTalao(it.nome)}</b><button className="sheet-x" aria-label={t('lista.fechar')} onClick={onFechar}><Ico name="close" size={18} /></button></div>
        {desc && <div className="sheet-sub">{desc}</div>}
        <div className="sheet-body">
          <div className="it-qtd">
            <button aria-label={t('lista.menos')} onClick={() => passo(-1)}>−</button><b aria-live="polite">{qtdTxt(it)}</b><button aria-label={t('lista.mais')} onClick={() => passo(1)}>+</button>
          </div>
          {levar && <button className="it-l" onClick={() => onLevar(it)}><Ico name="usual" size={19} /><span>{t('lista.costumaLevar', { n: it.qtd_habitual })}</span><Ico name="plus" size={17} stroke={2.6} /></button>}
          {it.variantes_n > 1 && <button className="it-l" onClick={() => onFormas(it)}><Ico name="list" size={19} /><span>{t('lista.tipos', { n: it.variantes_n })}</span><i><Ico name="chevron" size={17} stroke={2.6} /></i></button>}
          {mercado && it.la !== undefined && <div className="it-l"><Ico name="store" size={19} /><span>{it.la ? t('lista.ultimaLa', { loja: mercado, dia: String(it.la.data).slice(5, 10).split('-').reverse().join('/') }) : t('lista.nuncaLaLongo', { loja: mercado })}</span></div>}
          {precoOuNada(it) && <div className="it-l"><Ico name="receipt" size={19} /><span>{!it.preco_outro ? t('lista.preco') : it.preco_outro === 'catalogo' ? t('lista.precoOutroSite') : t('lista.precoOutro', { loja: it.preco_outro })}</span><b>{precoLista(it)}</b></div>}
          {p && <div className="it-l promo"><LojaLogo nome={it.promo.loja} size={30} /><span>{p.produto}<small>{p.loja} · {p.quando}</small></span><b>{p.preco}</b></div>}
          {it.cupons?.map((c) => <div className="it-l promo" key={c.loja + c.cartao + c.texto}><LojaLogo nome={c.loja} size={30} /><span>{cupomCurto(c)}<small>{nomeTalao(c.texto)} · {cupomQuando(c)}</small></span><b>−{c.desconto}%</b></div>)}
          <button className="it-apagar" onClick={() => onRemover(it)}>{t('lista.apagar')}</button>
        </div>
      </div>
    </div>
  );
}

// Linha do CARRINHO (já apanhado): riscada, tocar des-marca (volta a ativo), ARRASTAR p/ a direita
// apaga (mesmo swipe da linha activa) — para tirar da lista algo que afinal não se vai levar.
// o mesmo na visão "figuras": quadro esmaecido
function FiguraCarrinho({ it, nome, riscoCor, onApanhar, onAbrir }) {
  const longo = useToqueLongo(() => onAbrir(it));
  return (
    <button className="fq fq-a esm" style={{ '--c': corDaSecao(it.grupo) }} aria-label={t('mercado.devolver', { nome })} {...longo} onClick={() => onApanhar(it, false)}>
      <Desenho nome={nomeTalao(it.nome)} grupo={it.grupo} /><b className={longa(nome)}>{rotulo(nome)}</b>
      <span className="fq-ok" style={{ background: riscoCor }}><Ico name="check" size={14} stroke={3.4} color="#fff" /></span>
    </button>
  );
}
function ItemCarrinho({ it, nome, cor, riscoCor, onApanhar, onRemover, onAbrir }) {
  const longo = useToqueLongo(() => onAbrir(it));
  const { dx, g, touch } = useSwipeDelete(() => onRemover(it));
  return (
    <div className="swrow">
      <div className="swrow-bg" style={{ visibility: dx ? 'visible' : 'hidden' }}><Ico name="close" size={18} /></div>
      <button className="item lin done" style={{ transform: `translateX(${dx}px)`, transition: dx ? 'none' : 'transform .18s' }}
        {...touch} {...longo} onClick={() => { if (g.current.horiz) return; onApanhar(it, false); }}>
        <span className="lquad ok" style={{ borderColor: cor, background: riscoCor }}><Ico name="check" size={14} stroke={3.4} color="#fff" /></span>
        <span className="lin-n"><span className="iname" style={{ textDecorationColor: riscoCor }}>{nome}</span>{qtdLinha(it) && <b>{qtdLinha(it)}</b>}</span>
        {it.marcado_por && <span className="lin-q">{it.marcado_por}</span>}
      </button>
    </div>
  );
}

// Marcado no mercado: o quadro fica com o visto e a lista só se arruma depois desta pausa sem toques; logo a seguir ignora toques um
// instante, para o dedo que já ia a caminho não marcar o produto que ocupou o lugar.
const PAUSA_ARRUMAR_MS = 800, DEPOIS_DE_ARRUMAR_MS = 300;
const LISTA_POLL_MS = 4000; // com a lista aberta: o que a outra pessoa risca ou junta aparece aqui
const FAIXA_ABAIXO_DE = 150; // px da lista ainda à vista
// o mais recente à frente na faixa: ids provisórios (por enviar) antes dos do servidor
const recencia = (it) => Math.max(...(it.itens || [it]).map((x) => (Number(x.id) > 0 ? Number(x.id) : 1e15 + (Number(String(x.id).slice(3, 16)) || 0))));
function Lista({ go, destaque, destaqueNome, onTalao }) {
  const naTela = useNaTela();
  const figuras = useVisao() === 'figuras';
  const [itens, setItens] = useState(() => listaGuardada(lerMercado())); // a última conhecida aparece já
  const [gravando, setGravando] = useState(false);
  const [proc, setProc] = useState(false);          // a processar a voz
  const [aviso, setAviso] = useState('');           // feedback "Adicionei: …"
  const [txt, setTxt] = useState('');
  const [sug, setSug] = useState([]);               // sugestões de autocomplete (genéricos primeiro)
  const sugTimer = useRef(null);
  const mrRef = useRef(null); const streamRef = useRef(null);
  // MONTAR ("O que falta?"): o que a casa compra com frequência, em quadros por seção; `sugCad` só diz a quantidade
  const [sugCad, setSugCad] = useState(() => lerMontar().sugestoes); // [{nome, quantidade, urgencia, ...}]
  const [habituais, setHabituais] = useState(() => lerMontar().habituais); // [{produto, vezes}] na forma geral, os mais comprados primeiro
  const [montando, setMontando] = useState(false);
  useVoltarFecha(() => setMontando(false), montando);
  // A LISTA CRESCE EM CIMA (dono, 2026-12-23): o quadro tocado voa para a lista; com a lista fora da vista, para a faixa fixa no topo.
  const [jaEstavam, setJaEstavam] = useState(() => new Set((itens || []).map((x) => x.id))); // na lista quando a tela abriu: não se repetem em baixo
  const [faixa, setFaixa] = useState(false);
  const rolo = useRef(null), produtosRef = useRef(null), topoProdutos = useRef(null), tocouEm = useRef(0), voos = useRef([]);
  // NO MERCADO: começa sozinho no primeiro produto marcado neste telefone; sai-se com a seta, "Terminei" ou o voltar do celular
  const [comprando, setComprando] = useState(false);
  const [painel, setPainel] = useState(null);       // 'fim'
  const [aberto, setAberto] = useState(null);       // id do produto com os detalhes abertos
  const [desfazer, setDesfazer] = useState(null);   // { txt, itens } — 6 s para voltar atrás; { fica, marcado } = até marcar o próximo
  useEffect(() => { if (!desfazer || desfazer.fica) return undefined; const id = setTimeout(() => setDesfazer(null), 6000); return () => clearTimeout(id); }, [desfazer]);
  const [picando, setPicando] = useState({}); // {id: nomeDeQuemApanha} — marcados que ainda não saíram do lugar
  const arrumar = useRef(null), surdoAte = useRef(0), noLugar = useRef(new Set());
  useEffect(() => () => clearTimeout(arrumar.current), []);
  const [qualGeral, setQualGeral] = useState(null); // 'carne' | 'fruta': a folha "Qual carne?" aberta
  const [pegando, setPegando] = useState(null);     // idem, a folha "O que você pegou?" (duas ou mais escolhidas)
  const [variantesItem, setVariantesItem] = useState(null); // item cujo seletor de variantes está aberto
  // DESTAQUE do item recém-incluído: o scan passa o EAN pela navegação (destaque prop); os adds na
  // tela marcam por nome. Ao carregar, achamos o item, fazemos scroll e damos um realce que esmaece.
  const [destaqueAlvo, setDestaqueAlvo] = useState(destaque || destaqueNome ? { ean: destaque ? String(destaque) : null, nome: destaqueNome ? nomeTalao(destaqueNome).toLowerCase() : null } : null);
  const [destaqueId, setDestaqueId] = useState(null);
  const destRef = useRef(null);
  // sem rede mostra a última lista conhecida + o que falta enviar (listaFila.js), nunca uma lista vazia
  const [semRede, setSemRede] = useState(false);
  const [mercado, setMercado] = useState(() => lerMercado()); // só hoje e só neste telefone (mercadoDoDia.js)
  const mercadoRef = useRef(mercado);
  const vendo = useRef(false);   // uma pergunta ao servidor de cada vez
  // trocou de mercado com uma resposta a caminho: a antiga não vale
  const carregar = useCallback(() => { const m = mercadoRef.current; return lerLista(m).then((d) => { if (m !== mercadoRef.current) return; setItens(d.itens); setSemRede(d.offline); return d; }); }, []);
  const escolherMercado = (loja) => { mercadoRef.current = loja; setMercado(loja); gravarMercado(loja); carregar(); };
  useEffect(() => {
    const antes = new Set((itens || []).map((x) => x.id)); // a guardada neste telefone
    carregar().then((d) => {
      // a lista mudou entretanto: há quadros a entrar e a sair, e o dedo que já ia a caminho não pode apanhar o vizinho
      if (d && (d.itens.length !== antes.size || d.itens.some((x) => !antes.has(x.id)))) surdoAte.current = Date.now() + DEPOIS_DE_ARRUMAR_MS;
      if (d && !tocouEm.current) setJaEstavam(new Set(d.itens.map((x) => x.id)));
    });
    const ver = async () => {
      if (document.visibilityState !== 'visible' || vendo.current) return;
      vendo.current = true;
      try {
        const m = mercadoRef.current; const d = await lerMudancas(m);
        if (m !== mercadoRef.current) return;
        setSemRede(!!d.offline);
        if (d.itens) setItens(d.itens);
      } finally { vendo.current = false; }
    };
    const h = setInterval(ver, LISTA_POLL_MS);
    window.addEventListener('online', carregar); document.addEventListener('visibilitychange', ver);
    return () => { clearInterval(h); window.removeEventListener('online', carregar); document.removeEventListener('visibilitychange', ver); };
  }, [carregar]);
  // descoberta carrega ao abrir a tela; não bloqueia a lista. Com quadros já à vista, a resposta só se guarda (montarGuardado.js)
  const haQuadros = useRef(habituais.length > 0);
  const carregarDescoberta = useCallback(() => {
    const mostrar = !haQuadros.current;
    sugestoesLista().then((s) => { gravarMontar({ sugestoes: s || [] }); setSugCad(s || []); }) // só dizem quantos se levam: não mexem nos lugares
     .catch(() => {});
    habituaisDaLista().then((h) => { gravarMontar({ habituais: h || [] }); if (mostrar) { setHabituais(h || []); haQuadros.current = !!h?.length; } }).catch(() => {});
  }, []);
  useEffect(() => { carregarDescoberta(); }, [carregarDescoberta]);
  useEffect(() => { // item recém-incluído chegou à lista → acha-o (por EAN ou nome), scroll + realce
    if (!destaqueAlvo || !itens?.length) return undefined;
    const alvo = itens.find((i) => (destaqueAlvo.ean && String(i.ean) === destaqueAlvo.ean)
      || (destaqueAlvo.nome && [nomeTalao(i.nome), nomeItem(i.nome)].some((n) => n.toLowerCase() === destaqueAlvo.nome)));
    if (!alvo) return undefined;
    setDestaqueAlvo(null); setDestaqueId(alvo.id);
    requestAnimationFrame(() => destRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' }));
    const t = setTimeout(() => setDestaqueId(null), 2600);
    return () => clearTimeout(t);
  }, [itens, destaqueAlvo]);
  useEffect(() => () => { // limpeza: pára gravação/microfone ao sair
    try { if (mrRef.current?.state === 'recording') mrRef.current.stop(); } catch { /* noop */ }
    streamRef.current?.getTracks().forEach((t) => t.stop());
  }, []);
  const ativos = (itens || []).filter((i) => i.estado !== 'carrinho');
  const total = ativos.reduce((a, b) => {
    if (b.unidade) { // item A PESO: €/base × peso (kg) — SÓ quando o preço é €/base (unidade_base presente)
      const base = Number(b.preco_mercado ?? b.melhor_preco);
      return Number.isFinite(base) && b.unidade_base ? a + base * (Number(b.qtd_medida) || 0) : a; // sem €/base → não inventa
    }
    // não-peso → PREÇO DO PACOTE pago (preco_pago) × quantidade; €/base só p/ peso (coerente c/ precoLista)
    return a + (Number(b.preco_pago ?? b.preco_mercado ?? b.melhor_preco ?? b.preco_ref) || 0) * (b.quantidade || 1);
  }, 0);
  const semPrecoLa = ativos.filter((i) => !i.pendente && !geralSemPreco(i.nome) && !precoOuNada(i)).length;
  // Adicionar (texto e voz), como nos quadros: aparece já e fica guardado neste telefone ANTES de ir ao servidor (2026-12-24;
  // com sinal fraco, o que se escrevia só existia no pedido em viagem). Os preços chegam com a leitura a seguir.
  async function juntarNaLista(lista) {
    const produtos = lista.filter((p) => p.nome.trim().length > 1).map((p) => ({ ...p, tmp: novoTmp() })); // uma letra o servidor recusa
    if (produtos.length < lista.length) setAviso(t('lista.falhaAdicionar'));
    if (!produtos.length) return;
    setItens((xs) => produtos.reduce((l, p) => aplicar(l, { op: 'add', ...p }, ativoNome), xs || []));
    if (await juntarFila(produtos)) await carregar(); else setSemRede(true);
  }
  async function delta(it, d) {
    setItens((xs) => xs.map((x) => (x.id === it.id ? { ...x, quantidade: Math.max(1, (x.quantidade || 1) + d) } : x)));
    mudar({ op: 'inc', id: it.id, inc: d });
  }
  async function deltaMedida(it, dir) { // stepper de PESO: passo de 500 g, alinhado à grelha de meio-quilo (mín. 500 g)
    const STEP = 0.5;
    const atual = Number(it.qtd_medida) || STEP;
    // sobe/desce para o próximo múltiplo de 500 g (limpa habituais "tortos": 1,377 → 1,5 ou 1,0)
    const nv = dir > 0
      ? (Math.floor(atual / STEP + 1e-9) + 1) * STEP
      : Math.max(STEP, (Math.ceil(atual / STEP - 1e-9) - 1) * STEP);
    const v = Math.round(nv * 1000) / 1000;
    setItens((xs) => xs.map((x) => (x.id === it.id ? { ...x, qtd_medida: v, medida_derivada: false } : x)));
    mudar({ op: 'medida', id: it.id, qtd_medida: v, unidade: it.unidade || 'kg' });
  }
  async function levar(it) { // chip "levar N": põe a quantidade habitual da casa num toque
    const q = Math.max(1, Number(it.qtd_habitual) || 1);
    setItens((xs) => xs.map((x) => (x.id === it.id ? { ...x, quantidade: q } : x)));
    mudar({ op: 'qtd', id: it.id, quantidade: q });
  }
  async function escolherVariante(it, v) { // seletor "N formas": concretiza o item na variante escolhida
    setVariantesItem(null);
    const op = { op: 'nome', id: it.id, nome: v.nome_lista || v.nome };
    setItens((xs) => aplicar(xs, op));
    await mudar(op); carregar();
  }
  function remover(it) { // deslizar ou "Apagar da lista" — sempre com Desfazer. O quadro "Fruta" leva todas as que tem
    const fora = it.itens || [it], ids = new Set(fora.map((x) => x.id));
    setAberto(null); setQualGeral(null);
    setItens((xs) => xs.filter((x) => !ids.has(x.id)));
    fora.forEach((x) => mudar({ op: 'remover', id: x.id }));
    setDesfazer({ txt: t('lista.removido', { nome: nomeItem(it.nome) }), itens: fora });
  }
  const porNoEcra = (nome, quantidade = 1) => {
    const tmp = novoTmp(), g = grupoGeral(nome);
    setItens((xs) => [...(xs || []), { id: tmp, nome, quantidade, estado: 'ativo', adicionado_por: ativoNome, grupo: secaoDoQuadro(nome) }]);
    juntarFila([{ nome, quantidade, tmp }]);
    return g ? `g:${g}` : tmp;
  };
  // "QUAL CARNE?": tocar escolhe, tocar outra vez tira. A 1.ª escolha toma o lugar do "Carne"; tirada a última, volta a ser só "Carne".
  function escolherGeral(g, nome, seus) {
    setDesfazer(null);
    if (seus.length) {
      const ids = new Set(seus.map((x) => x.id));
      setItens((xs) => xs.filter((x) => !ids.has(x.id)));
      seus.forEach((x) => mudar({ op: 'remover', id: x.id }));
      if (!ativos.some((x) => !ids.has(x.id) && grupoGeral(x.nome) === g)) porNoEcra(NOME_GERAL[g]);
      return;
    }
    const solto = ativos.find((x) => pedidoGeral(x.nome) === g);
    if (!solto) { porNoEcra(nome); return; }
    const op = { op: 'nome', id: solto.id, nome };
    setItens((xs) => aplicar(xs, op)); mudar(op);
  }
  function terminar() { // acabou a compra: o que está no carrinho sai da lista como COMPRADO; o que faltou fica
    const fora = (itens || []).filter((x) => x.estado === 'carrinho');
    clearTimeout(arrumar.current); noLugar.current.clear(); setPicando({}); setPainel(null); setComprando(false);
    setItens((xs) => xs.filter((x) => x.estado !== 'carrinho'));
    mudar({ op: 'concluir' });
    setDesfazer({ txt: t('lista.riscadosFora', { n: fora.length }), itens: fora });
  }
  async function voltarAtras() {
    const { itens: fora, marcado } = desfazer; setDesfazer(null);
    if (marcado) { apanhar(marcado, false); return; }
    setItens((xs) => aplicar(xs, { op: 'restaurar', itens: fora }));
    await repor(fora); carregar();
  }
  // VOZ → LISTA: grava, transcreve para itens (vozParaLista) e adiciona — SEM "Adicionei…" e
  // SEM espera: assim que a transcrição volta, os itens aparecem JÁ (juntarNaLista).
  async function alternarVoz() {
    if (gravando) { mrRef.current?.stop(); return; }
    setAviso('');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!naTela.current) { stream.getTracks().forEach((t) => t.stop()); return; } // saiu enquanto o microfone abria
      streamRef.current = stream;
      const mr = new MediaRecorder(stream); const pedacos = [];
      mr.ondataavailable = (e) => { if (e.data.size) pedacos.push(e.data); };
      mr.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop()); setGravando(false); setProc(true);
        try {
          const { produtos } = await vozParaLista(new Blob(pedacos, { type: mr.mimeType || 'audio/webm' }));
          setProc(false);
          if (!produtos?.length) { setAviso(t('lista.vozNada')); return; }
          await juntarNaLista(produtos);
        } catch { setProc(false); setAviso(t('lista.vozFalhou')); }
      };
      mrRef.current = mr; mr.start(); setGravando(true);
    } catch { setAviso(t('lista.vozErro')); }
  }
  // TEXTO → LISTA: um campo, um ou vários produtos ("leite, pão, 6 iogurtes"; listaTexto.js). As
  // sugestões são para o que se está escrevendo agora (a última parte).
  const emEscrita = lerProduto(partes(txt).at(-1));
  function onTxt(v) { // digitar → autocomplete (debounce 150ms)
    setTxt(v); setAviso('');
    clearTimeout(sugTimer.current);
    const q = lerProduto(partes(v).at(-1)).nome;
    if (q.length < 2) { setSug([]); return; }
    sugTimer.current = setTimeout(() => {
      autocompleteProduto(q, 'lista').then((d) => setSug((d.sugestoes || []).slice(0, 5))).catch(() => setSug([]));
    }, 150);
  }
  async function juntarTexto(produtos) {
    if (!produtos.length) return;
    clearTimeout(sugTimer.current); setTxt(''); setSug([]); setAviso('');
    const p = produtos.at(-1);
    setDestaqueAlvo(p.ean ? { ean: String(p.ean) } : { nome: nomeTalao(p.nome).toLowerCase() });
    await juntarNaLista(produtos);
  }
  const escolherSug = (s) => juntarTexto([...lerTexto(partes(txt).slice(0, -1).join(',')), { nome: s.nome, ean: s.ean, quantidade: emEscrita.quantidade }]);
  const enviarTexto = (e) => { e?.preventDefault(); juntarTexto(lerTexto(txt)); };
  // MONTAR: um toque põe, outro tira. Vai pela fila (guardada no telefone), por isso aguenta toques seguidos e falta de rede.
  function tocarQuadro(q, quadro) {
    if (q.noCarrinho || Date.now() < surdoAte.current) return;
    tocouEm.current = Date.now(); topoProdutos.current = produtosRef.current?.offsetTop ?? null; // as letras podem ter chegado depois da última medida
    if (q.ativos.length) {
      const ids = new Set(q.ativos.map((x) => x.id));
      setItens((xs) => xs.filter((x) => !ids.has(x.id)));
      q.ativos.forEach((x) => mudar({ op: 'remover', id: x.id }));
      setDesfazer({ txt: t('lista.removido', { nome: nomeItem(q.nome) }), itens: q.ativos });
      return;
    }
    setDesfazer(null);
    voos.current.push({ id: porNoEcra(q.nome, q.quantidade), de: quadro.getBoundingClientRect(), copia: quadro.cloneNode(true) });
  }
  // MEMBROS (perfis) → cor estável por membro; o ativo é "quem apanha".
  const [perfis, setPerfis] = useState([]);
  useEffect(() => { listarPerfis().then((ps) => setPerfis(ps || [])).catch(() => setPerfis([])); }, []);
  const corMembro = useMemo(() => {
    const m = new Map();
    [...perfis].sort((a, b) => a.id - b.id).forEach((pf, i) => m.set(String(pf.nome).toLowerCase(), MEMBRO_CORES[i % MEMBRO_CORES.length]));
    return m;
  }, [perfis]);
  const corDe = (nome) => corMembro.get(String(nome || '').toLowerCase()) || '#c8d3bd'; // neutro p/ desconhecido
  const ativoNome = (perfis.find((pf) => pf.ativo) || perfis[0])?.nome || null;
  // MARCAR no mercado: tocou, sai da lista (dono, 2026-12-23: "para tirá-los da lista e simplificar a visão do que falta"). O servidor
  // sabe logo; no ecrã o quadro fica com o visto até a pausa sem toques, e só então a lista se arruma, uma vez para todos.
  function apanhar(it, marcado) {
    if (marcado && Date.now() < surdoAte.current) return;
    const seus = it.itens || [it], ids = new Set(seus.map((x) => x.id));
    // duas ou mais frutas escolhidas: nem sempre se apanham todas ao mesmo tempo → pergunta quais, em vez de as tirar todas da lista
    if (marcado && it.geral && !it.tudo && seus.length > 1) { setPegando(it.geral); return; }
    clearTimeout(arrumar.current); ids.forEach((id) => noLugar.current[marcado ? 'add' : 'delete'](id));
    setItens((xs) => xs.map((x) => (ids.has(x.id) ? { ...x, estado: marcado ? 'carrinho' : 'ativo', marcado_por: marcado ? ativoNome : null } : x)));
    setPicando((p) => { const n = { ...p }; for (const id of ids) { if (marcado) n[id] = ativoNome || ' '; else delete n[id]; } return n; });
    setDesfazer(marcado ? { txt: t('lista.foiCarrinho', { nome: nomeItem(it.nome) }), marcado: it, fica: true } : null);
    ids.forEach((id) => mudar({ op: 'marcar', id, marcado }));
    arrumar.current = setTimeout(() => {
      if (noLugar.current.size) { surdoAte.current = Date.now() + DEPOIS_DE_ARRUMAR_MS; setComprando(true); setMontando(false); }
      noLugar.current.clear();
      setPicando({});
    }, PAUSA_ARRUMAR_MS);
  }
  const carrinho = (itens || []).filter((i) => i.estado === 'carrinho');
  const noMercado = comprando && !montando && (carrinho.length > 0 || Object.keys(picando).length > 0);
  const sairDoMercado = () => { setComprando(false); setDesfazer(null); };
  useVoltarFecha(sairDoMercado, noMercado);
  useTelaAcesa(comprando && carrinho.length > 0);
  useEffect(() => { if (comprando && !carrinho.length && !Object.keys(picando).length) setComprando(false); }, [comprando, carrinho.length, picando]); // carrinho vazio de novo
  const apanhados = carrinho.filter((i) => !picando[i.id]); // já arrumados no fim da lista
  const aVista = (itens || []).filter((i) => i.estado !== 'carrinho' || picando[i.id]);
  const nomes = nomesDaLista(itens);
  // CARNE e FRUTA num quadro só (gruposLista.js); o que já se escolheu lê-se por baixo. O que se conta é o que se vê.
  const quais = (xs) => xs.map((x) => String(nomes.get(x.id) || '').toLowerCase()).join(', ');
  const vistos = juntarGerais(aVista).map((x) => (x.geral ? { ...x, quais: quais(x.escolhidos) } : x));
  const nFalta = juntarGerais(ativos).length;
  const itemAberto = aberto != null && itens?.find((x) => x.id === aberto);
  // nas figuras não há títulos (um produto por corredor dava uma fila quase vazia), mas fica a ordem dos corredores
  const porSec = agruparSec(vistos), grupos = figuras && aVista.length ? [{ s: '', itens: porSec.flatMap((g) => g.itens) }] : porSec;
  const quadros = useMemo(() => (noMercado || itens == null ? { secoes: [], produtos: [] } : gruposParaMontar({ sugestoes: sugCad, habituais, itens, jaEstavam: new Set([...jaEstavam].flatMap((id) => [id, idAtual(id)])), chave: (n) => chaveItemLista(nomeItem(String(n || ''))) })), [noMercado, sugCad, habituais, itens, jaEstavam]);
  const nomesQ = useMemo(() => nomesDaLista(quadros.produtos.map((q) => ({ id: q.chave, nome: q.nome }))), [quadros]);
  const fechar = noMercado || montando;
  const irAosProdutos = () => { if (produtosRef.current) rolo.current.scrollTo({ top: produtosRef.current.offsetTop - 74, behavior: 'smooth' }); }; // 74: por baixo da faixa
  useEffect(() => { // os produtos voltam a aparecer (fim da compra, "Juntar"): os que já estão na lista ficam de fora
    if (noMercado) return;
    setJaEstavam(new Set((itens || []).map((x) => x.id)));
    if (montando) requestAnimationFrame(irAosProdutos);
  }, [noMercado, montando]); // eslint-disable-line react-hooks/exhaustive-deps
  const verFaixa = () => { // a lista já só se vê de raspão? então a faixa mostra-a
    const r = rolo.current, p = produtosRef.current;
    return !!(r && p && ativos.length) && p.getBoundingClientRect().top - r.getBoundingClientRect().top < FAIXA_ABAIXO_DE;
  };
  useLayoutEffect(() => {
    // a lista cresceu uma linha: rola-se o mesmo tanto, e os produtos em baixo não saem do lugar
    const y = produtosRef.current?.offsetTop ?? null, d = y != null && topoProdutos.current != null ? y - topoProdutos.current : 0;
    if (d && (faixa || Date.now() - tocouEm.current < 1500)) rolo.current.scrollTop += d;
    topoProdutos.current = y;
    const f = verFaixa(); if (f !== faixa) { setFaixa(f); return; } // desenha a faixa primeiro, para o voo ter destino
    for (const v of voos.current.splice(0)) voar(v, rolo.current);
  });
  return (
    <>
      {montando ? <div className="ctop"><button className="bk" aria-label={t('montar.voltar')} onClick={() => setMontando(false)}><Ico name="back" size={24} stroke={2.2} /></button><div className="hi"><b>{t('montar.titulo')}</b></div></div>
        : noMercado ? (<>
          <div className="ctop mtop"><button className="bk" aria-label={t('mercado.sair')} onClick={sairDoMercado}><Ico name="back" size={24} stroke={2.2} /></button>
            <div className="hi"><b aria-live="polite">{ativos.length ? t(nFalta === 1 ? 'mercado.falta1' : 'mercado.faltam', { n: nFalta }) : t('mercado.tudo')}</b></div>
            {mercado && <LojaLogo nome={mercado} size={42} />}</div>
          <div className="mprog" aria-hidden="true"><i style={{ width: `${(carrinho.length / (carrinho.length + ativos.length)) * 100}%` }} /></div></>)
          : <Ctop title={t('nav.lista')} action={itens && <OndeIr itens={ativos} mercado={mercado} onMercado={escolherMercado} go={go} />} />}
      {faixa && !noMercado && <div className="faixa-w"><button className="faixa" onClick={() => rolo.current.scrollTo({ top: 0, behavior: 'smooth' })} aria-label={t('montar.verLista', { n: nFalta })}>
        <b>{nFalta}</b><span>{[...vistos].sort((a, b) => recencia(b) - recencia(a)).map((it) => <i key={it.id} data-mini={it.id} style={{ '--c': corDaSecao(it.grupo) }}><Desenho nome={nomeTalao(it.nome)} grupo={it.grupo} /></i>)}</span></button></div>}
      <div className="scrollarea crescente" ref={rolo} onScroll={() => { if (!noMercado) setFaixa(verFaixa()); }}>
        {itens == null ? <p className="empty">…</p> : (<>
          {!noMercado && nFalta > 6 && <button className="montar-b" onClick={irAosProdutos}><Ico name="plus" size={22} stroke={2.8} /><span><b>{t('montar.abrir')}</b><small>{t('montar.abrirSub')}</small></span></button>}
          {!aVista.length && (noMercado || apanhados.length > 0 ? <p className="empty">{t(noMercado ? 'mercado.tudoSub' : 'mercado.tudo')}</p> : <p className="aqui"><Ico name="list" size={26} stroke={2} />{t(quadros.produtos.length ? 'montar.aqui' : 'montar.vazio')}</p>)}
          {aVista.length > 0 && (<div className={`folha ${figuras ? 'figs' : ''}`}>
            {grupos.map((g) => (
              <React.Fragment key={g.s}>
                {g.s && <div className="sec">{g.s}</div>}
                {/* quadradinho = cor de QUEM ADICIONOU. Tocar no nome MARCA; "⋯" ou o TOQUE LONGO abrem os detalhes (no mercado só o toque longo);
                    ARRASTAR para a direita apaga (também há "Apagar da lista" nos detalhes). */}
                <div className={figuras ? 'fqs' : undefined}>{g.itens.map((it) => {
                  const Item = figuras ? ItemFigura : ItemLista, seus = it.itens || [it];
                  const novo = seus.some((x) => x.id === destaqueId), todos = seus.every((x) => picando[x.id]);
                  return (<Item key={it.id} it={it} nome={it.geral ? t(`geral.${it.geral}`) : nomes.get(it.id)} cor={corDe(it.adicionado_por)}
                    riscaCor={todos ? corDe(picando[seus[0].id]) : null}
                    destaque={novo} innerRef={novo ? destRef : null}
                    onApanhar={apanhar} onRemover={remover} mais={!noMercado} onAbrir={(x) => (x.geral ? setQualGeral(x.geral) : setAberto(x.id))} />);
                })}</div>
              </React.Fragment>
            ))}
            {ativos.length > 0 && <div className="folha-tot"><span>{t('lista.nProdutos', { n: nFalta })}{total > 0 && ` · ${t('lista.total')}`}</span>{total > 0 && <b>{eur(total)}</b>}</div>}
            {mercado && semPrecoLa > 0 && <div className="folha-nota">{t('lista.semPrecoLa', { n: semPrecoLa })}</div>}
          </div>)}
          {/* MARCADOS: vão para o fim, esmaecidos (dono, 2026-12-23); tocar devolve-os à lista */}
          {apanhados.length > 0 && (<div className="apanhados">
            <h3>{t('lista.noCarrinho', { n: apanhados.length })}</h3>
            {figuras ? <div className="fqs">{apanhados.map((it) => (
              <FiguraCarrinho key={it.id} it={it} nome={nomes.get(it.id)} riscoCor={corDe(it.marcado_por)} onApanhar={apanhar} onAbrir={(x) => setAberto(x.id)} />))}</div> : apanhados.map((it) => (
              <ItemCarrinho key={it.id} it={it} nome={nomes.get(it.id)} cor={corDe(it.adicionado_por)} riscoCor={corDe(it.marcado_por)} onApanhar={apanhar} onRemover={remover} onAbrir={(x) => setAberto(x.id)} />))}
            {!noMercado && <button className="cbtn cbtn-leaf fbt" onClick={() => setPainel('fim')}>{t('mercado.terminar')}</button>}
          </div>)}
        {!noMercado && (<div className="montar" ref={produtosRef}>
          {quadros.secoes.map((sec) => (<React.Fragment key={sec.s}><h4 style={{ color: corDaSecao(sec.itens[0].grupo) }}>{sec.s}</h4>
              <div className="fqs">{sec.itens.map((q) => { const grupo = q.grupo, tem = q.ativos.length > 0 || q.noCarrinho, nome = nomesQ.get(q.chave); const b = (
                <button key={q.chave} className={`fq fq-a ${tem ? 'vago' : 'nao'}`} style={{ '--c': corDaSecao(grupo) }} aria-pressed={tem} disabled={q.noCarrinho} onClick={(e) => tocarQuadro(q, e.currentTarget)}>
                  <Desenho nome={nomeTalao(q.nome)} grupo={grupo} /><b className={longa(nome)}>{rotulo(nome)}</b>
                  {q.estrela && !tem && <span className="fq-es" role="img" aria-label={t('montar.estrela')}><Estrela /></span>}
                  {tem && <span className="fq-mk"><Ico name="check" size={16} stroke={2.9} /></span>}
                </button>); return q.geral && q.ativos.length > 0 ? <div className="fqg" key={q.chave} style={{ '--c': corDaSecao(grupo) }}>{b}<button className="fqg-q" onClick={() => setQualGeral(q.geral)}>{t(`geral.qual.${q.geral}`)}</button></div> : b; })}</div></React.Fragment>))}
        </div>)}
        </>)}
      </div>
      {/* ADICIONAR: campo com o código de barras dentro; o microfone vira "adicionar" quando há texto. `mouseDown` evita que tocar
          numa sugestão feche o teclado. No mercado o campo e a régua dão lugar a dois botões ("Juntar" abre "O que falta?"). */}
      <div className={`actfoot listape ${fechar ? 'semregua' : ''}`}>
        {(aviso || semRede) && <div className="lp-aviso" role="status">{aviso || t('lista.semRede')}</div>}
        {!noMercado && emEscrita.nome.length >= 2 ? sug.length > 0 && (
          <div className="acdrop" onMouseDown={(e) => e.preventDefault()}>
            {sug.map((s, i) => (
              <button type="button" className={`acitem ${s.generico ? 'gen' : ''}`} key={`${s.nome}-${s.ean || i}`} onClick={() => escolherSug(s)}>
                <span className="acnome">{s.mostrar || nomeTalao(s.nome)}</span>
                {(s.marca || s.tamanho) && <span className="acsub">{[s.marca && limparMarca(s.marca), fmtTamanho(s.tamanho)].filter(Boolean).join(' · ')}</span>}
              </button>
            ))}
          </div>)
          : desfazer && <div className="lp-desfaz" role="status"><span>{desfazer.txt}</span><button onClick={voltarAtras}>{t('lista.desfazer')}</button></div>}
        {noMercado ? (
          <div className="mpe"><button className="cbtn mj" onClick={() => { const g = lerMontar().habituais; if (g.length) setHabituais(g); setDesfazer(null); setMontando(true); carregarDescoberta(); }}><Ico name="plus" size={21} stroke={2.8} /> {t('mercado.juntar')}</button>
            <button className="cbtn cbtn-leaf" onClick={() => setPainel('fim')}>{t('mercado.terminei')}</button></div>
        ) : (
          <form className="lp-barra" onSubmit={enviarTexto}>
            {gravando || proc
              ? <button type="button" className="lp-campo lp-ouve" disabled={proc} onClick={alternarVoz}>{t(proc ? 'lista.vozAPensar' : 'lista.vozAOuvir')}</button>
              : <div className="lp-campo">
                <input placeholder={t('lista.campo')} aria-label={t('lista.adicionar')} value={txt} onChange={(e) => onTxt(e.target.value)} enterKeyHint="done" autoComplete="off" />
                {!txt && <button type="button" aria-label={t('lista.lerCodigo')} onClick={() => go('scanner', { paraLista: true })}><Ico name="scan" size={24} stroke={2} /></button>}
              </div>}
            {txt.trim() ? <button className="lp-mic" aria-label={t('lista.adicionar')} onMouseDown={(e) => e.preventDefault()}><Ico name="plus" size={27} stroke={2.8} color="#f4fff0" /></button>
              : <button type="button" className={`lp-mic ${gravando ? 'rec' : ''}`} aria-label={t('lista.ditar')} disabled={proc} onClick={alternarVoz}>{proc ? <span className="jc-spin" /> : <Ico name={gravando ? 'check' : 'mic'} size={27} stroke={2.2} color="#f4fff0" />}</button>}
          </form>)}
      </div>
      {itemAberto && <ItemSheet it={itemAberto} mercado={mercado} onFechar={() => setAberto(null)} onDelta={delta} onDeltaMedida={deltaMedida} onLevar={levar}
        onFormas={(x) => { setAberto(null); setVariantesItem(x); }} onRemover={remover} />}
      {qualGeral && !itemAberto && <GeralSheet g={qualGeral} itens={ativos.filter((x) => grupoGeral(x.nome) === qualGeral)} nomes={nomes} onFechar={() => setQualGeral(null)}
        onEscolher={(nome, seus) => escolherGeral(qualGeral, nome, seus)} onAbrir={(x) => setAberto(x.id)} onApagar={(its) => remover({ nome: NOME_GERAL[qualGeral], itens: its })} />}
      {pegando && <PegarSheet g={pegando} itens={ativos.filter((x) => grupoGeral(x.nome) === pegando)} nomes={nomes} onFechar={() => setPegando(null)}
        onPegar={(its) => apanhar(its.length === 1 ? its[0] : { nome: NOME_GERAL[pegando], itens: its, geral: pegando, tudo: true }, true)} />}
      {variantesItem && <VariantesSheet it={variantesItem} onFechar={() => setVariantesItem(null)} onEscolher={(v) => escolherVariante(variantesItem, v)} />}
      {painel === 'fim' && <FimDaCompra faltam={ativos} nomes={nomes} onFechar={() => setPainel(null)} onSem={terminar} onLer={(f) => { terminar(); onTalao(f); }} />}
    </>
  );
}

// "Terminei": o que faltou (fica para a próxima) e o talão, que é o que guarda os preços.
const MAX_FALTAM = 6;
function FimDaCompra({ faltam, nomes, onFechar, onSem, onLer }) {
  const foto = useRef(null);
  const ver = faltam.length > MAX_FALTAM ? faltam.slice(0, MAX_FALTAM - 1) : faltam;
  return (
    <Folha titulo={faltam.length ? t(faltam.length === 1 ? 'mercado.faltou1' : 'mercado.faltaram', { n: faltam.length }) : t('mercado.completa')} onFechar={onFechar}>
      {faltam.length > 0 && <><p className="fsub">{t(faltam.length === 1 ? 'mercado.faltou1Sub' : 'mercado.faltaramSub')}</p>
        <div className="fqs">{ver.map((it) => <div className="fq fq-a" key={it.id} style={{ background: corDaSecao(it.grupo) }}><Desenho nome={nomeTalao(it.nome)} grupo={it.grupo} /><b className={longa(nomes.get(it.id))}>{nomes.get(it.id)}</b></div>)}
          {faltam.length > ver.length && <div className="fq fq-a feito resto"><b>{t('inicio.listaMais', { n: faltam.length - ver.length })}</b></div>}</div></>}
      <button className="cbtn cbtn-amber fbt" onClick={() => foto.current?.click()}><Ico name="camera" size={22} stroke={2.2} /> {t('mercado.lerTalao')}</button>
      <button className="fsem" onClick={onSem}>{t('mercado.semTalao')}</button>
      <input ref={foto} type="file" accept="image/*" capture="environment" style={{ display: 'none' }} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) onLer(f); }} />
    </Folha>
  );
}

// ONDE IR HOJE? — com esta lista, que mercado compensa (backend normaliza/ondeIr.js: talões da casa +
// promoções em vigor, nunca o preço de catálogo). Faixa na lista → folha com a comparação.
function OndeIr({ itens, mercado, onMercado, go }) {
  const [promos, setPromos] = useState(_promos), [paradas, setParadas] = useState(_paradas);
  useEffect(() => { promocoesCasa().then((d) => { _promos = d.promocoes; _paradas = d.paradas; setPromos(_promos); setParadas(_paradas); }).catch(() => {}); }, []);
  const [r, setR] = useState(null); const [aberto, setAberto] = useState(false);
  // só volta a perguntar quando muda o que se compra, e depois de a lista sossegar
  const chave = itens.filter((i) => !i.pendente).map((i) => `${i.id}:${i.nome}:${i.quantidade}:${i.qtd_medida || ''}`).sort().join('|');
  useEffect(() => {
    let vivo = true;
    const tm = setTimeout(() => ondeIrLista().then((d) => vivo && setR(d)).catch(() => vivo && setR((x) => x || { mercados: [] })), 900);
    return () => { vivo = false; clearTimeout(tm); };
  }, [chave]);
  const ativas = r?.ativas || [];
  // sem rede ou poucos produtos conhecidos não aconselha, mas dá para escolher (ou largar) o mercado
  if (!mercado && r && !ativas.length && !promos.length) return null;
  const m = r?.mercados[0], escolher = (loja) => { setAberto(false); onMercado(loja); };
  const folha = aberto && createPortal(<OndeIrSheet promos={promos} paradas={paradas} verPromos={() => go('promocoes', { promos, paradas })} r={r || { mercados: [], sem_dados: [] }} ativas={ativas} mercado={mercado} onEscolher={escolher} onFechar={() => setAberto(false)} />, document.querySelector('.v2'));
  // vive na barra do título, ao lado de "Minha lista": uma linha própria custava um produto à vista
  const logos = mercado ? [mercado] : m ? [m.loja, r.empate].filter(Boolean) : ativas.slice(0, 3);
  return (
    <>
      <button className={`irbtn ${mercado ? 'on' : ''}`} disabled={!mercado && !r} onClick={() => setAberto(true)}>
        {logos.length ? <span className="ir-logos">{logos.map((l) => <LojaLogo key={l} nome={l} size={26} />)}</span> : <span className="jc-spin" />}
        <span className="ir-t"><small>{t(mercado ? 'ir.para' : 'ir.titulo')}</small>
          <b>{mercado || (m ? (r.empate ? t('ir.empate', { loja: m.loja, outra: r.empate }) : m.loja) : t(r ? 'ir.semConselho' : 'ir.calculando'))}</b></span>
        <i><Ico name="chevron" size={15} stroke={2.8} /></i>
      </button>
      {folha}
    </>
  );
}
function OndeIrSheet({ promos, paradas, verPromos, r, ativas, mercado, onEscolher, onFechar }) {
  useVoltarFecha(onFechar);
  const outras = [...new Set([...ativas, ...(mercado ? [mercado] : [])])].filter((l) => !r.mercados.some((x) => x.loja === l));
  const [sel, setSel] = useState(mercado || r.mercados[0]?.loja || outras[0]);
  const m = r.mercados.find((x) => x.loja === sel); // undefined: mercado da casa sem nada desta lista
  const n = r.com_dados, d = r.dupla;
  // promoções de tipos que a casa compra: uma etiqueta por tipo, só o que já vale hoje
  const etiquetas = promos.filter((p, i) => !p.comeca_depois && promos.findIndex((x) => !x.comeca_depois && x.compramos === p.compramos) === i).slice(0, 8);
  const la = m ? m.itens.filter((x) => !x.falta) : [], fora = m ? m.itens.filter((x) => x.falta) : [];
  const nota = (x) => (x.promo ? t('ir.promo', { ate: String(x.promo.ate).slice(5, 10).split('-').reverse().join('/') })
    : !x.compara ? t('ir.naoCompara') : Math.abs(x.custo - x.habitual) >= 0.05 ? t('ir.costuma', { v: eur(x.habitual) }) : null);
  return (
    <div className="sheet-bg" onClick={onFechar}>
      <div className="sheet irsheet" onClick={(e) => e.stopPropagation()}>
        <div className="sheet-h"><b>{t('ir.titulo')}</b><button className="sheet-x" aria-label={t('lista.fechar')} onClick={onFechar}><Ico name="close" size={18} /></button></div>
        <div className="sheet-body">
          {sel && <div className="ir-loja">
            <div className="ir-toldo" />
            <div className="ir-cab"><LojaLogo nome={sel} size={58} /><div><b>{sel}</b>{m && <span><strong>{eur(m.total)}</strong> {t('ir.estimado')}</span>}</div></div>
            {m && <div className="ir-nums"><span><b>{m.tem}</b>/{n} {t('ir.tem')}</span><span><b>{m.mais_barato}</b> {t('ir.barato')}</span></div>}
            {sel === mercado ? <button className="ir-vai volta" onClick={() => onEscolher(null)}>{t('ir.voltar')}</button>
              : <><button className="ir-vai" onClick={() => onEscolher(sel)}>{t('ir.escolher', { loja: sel })}</button><p>{t('ir.escolherNota')}</p></>}
            {r.empate && m === r.mercados[0] && <p>{t('ir.empateNota')}</p>}
          </div>}
          {etiquetas.length > 0 && (<>
            <div className="clabel-row"><span className="clabel">{t('promo.icone')}</span><button className="ini-ver" onClick={verPromos}>{t('inicio.verTodas', { n: promos.length })}</button></div>
            <div className="etiquetas">{etiquetas.map((p) => { const x = promoPartes(p); return (
              <button className="etq" key={`${p.loja}|${p.nome}|${p.de}`} onClick={verPromos}>
                <span role="img" aria-label={p.loja}><LojaLogo nome={p.loja} size={30} /></span>
                <span className="etq-t"><span className="etq-n">{nomeTalao(p.nome)}</span><span className="etq-p"><b>{x.preco}</b><s>{x.antes.replace('/kg', '')}</s></span></span>
              </button>); })}</div></>)}
          <PromosParadas paradas={paradas} />
          <div className="sec">{t('ir.outros')}</div>
          <div className="ir-lista">{r.mercados.map((x) => (
            <button key={x.loja} className={x.loja === sel ? 'on' : ''} aria-pressed={x.loja === sel} onClick={() => setSel(x.loja)}>
              <LojaLogo nome={x.loja} size={32} />
              <span className="ir-b"><b>{x.loja}</b><span className="ir-barra"><em style={{ width: `${(x.tem / n) * 100}%` }} /></span><small>{t('ir.linha', { tem: x.tem, n })}</small></span>
              <strong>{eur(x.total)}</strong>
            </button>))}
            {outras.map((l) => <button key={l} className={l === sel ? 'on' : ''} aria-pressed={l === sel} onClick={() => setSel(l)}><LojaLogo nome={l} size={32} /><span className="ir-b"><b>{l}</b></span></button>)}</div>
          {!r.mercados.length && <p className="ir-nota">{t('ir.pouco')}</p>}
          {d && <div className="ir-dupla"><span className="ir-logos">{d.lojas.map((l) => <LojaLogo key={l} nome={l} size={34} />)}</span>
            <div><b>{t('ir.dupla', { a: d.lojas[0], b: d.lojas[1] })}</b><span>{[d.poupa > 0.05 && t('ir.duplaPoupa', { v: eur(d.poupa) }), d.a_mais > 0 && t('ir.duplaMais', { n: d.a_mais })].filter(Boolean).join(' · ')}</span></div></div>}
          {m && <><div className="sec">{t('ir.noMercado', { loja: m.loja })}</div>
          <div className="papel"><div className="papel-in">
            {la.map((x) => <div className="lc" key={x.id}><span className="lc-t"><b>{nomeTalao(x.nome)}</b>{nota(x) && <span className={x.promo ? 'pr' : ''}>{nota(x)}</span>}</span><i className="lc-p" /><span className="lc-v">{eur(x.custo)}</span></div>)}
            {fora.length > 0 && <div className="ir-fora">{t('ir.faltam')}</div>}
            {fora.map((x) => <div className="lc fora" key={x.id}><span className="lc-t"><b>{nomeTalao(x.nome)}</b></span><i className="lc-p" /><span className="lc-v">{eur(x.habitual)}</span></div>)}
            <div className="papel-tot"><span>{t('ir.estimado')}</span><b>{eur(m.total)}</b></div>
          </div></div>
          {r.sem_dados.length > 0 && <p className="ir-nota">{t('ir.semDados', { nomes: r.sem_dados.map(nomeTalao).join(', ') })}</p>}
          <p className="ir-nota">{t('ir.nota')}</p></>}
        </div>
      </div>
    </div>
  );
}

// SHEET de VARIANTES ("N formas"): as variedades que a casa COMPROU deste produto (ex.: "Iogurte"
// → os iogurtes que costumam levar), com foto/idas/preço. Tocar concretiza o item na variante. A
// variante habitual é uma SUGESTÃO falível → vive aqui (escolha humana), nunca como facto na linha.
function VariantesSheet({ it, onFechar, onEscolher }) {
  useVoltarFecha(onFechar);
  const [vars, setVars] = useState(null);
  useEffect(() => { variantesLista(it.nome).then((v) => setVars(v || [])).catch(() => setVars([])); }, [it.nome]);
  return (
    <div className="sheet-bg" onClick={onFechar}>
      <div className="sheet" onClick={(e) => e.stopPropagation()}>
        <div className="sheet-h"><b>Qual {nomeTalao(it.nome)}?</b><button className="sheet-x" onClick={onFechar}><Ico name="close" size={18} /></button></div>
        <div className="sheet-sub">As que a casa costuma comprar. Toque para escolher esta da lista.</div>
        <div className="sheet-body">
          {vars == null ? <p className="empty">…</p> : vars.length === 0 ? <p className="empty">Sem variantes no histórico.</p>
            : vars.map((v) => (
              <button className="var-row" key={v.id || v.sku_id} onClick={() => onEscolher(v)}>
                {v.imagem ? <img className="var-img" src={v.imagem} alt="" loading="lazy" /> : <span className="var-img ph"><Ico name="usual" size={18} color="var(--ink-3)" /></span>}
                <div className="hr-b">
                  <div className="hr-n">{nomeTalao(v.nome)}</div>
                  {(v.marca || v.tamanho) && <div className="hr-m">{[v.marca && limparMarca(v.marca), fmtTamanho(v.tamanho)].filter(Boolean).join(' · ')}</div>}
                  <div className="hr-s">{v.idas}× comprado{v.loja ? ` · ${v.loja}` : ''}{v.preco != null ? ` · ${eur(v.preco)}${v.unidade ? `/${v.unidade}` : ''}` : ''}</div>
                </div>
                <Ico name="chevron" size={16} stroke={2.4} color="var(--ink-3)" />
              </button>
            ))}
        </div>
      </div>
    </div>
  );
}

// "QUAL CARNE?" / "QUAIS FRUTAS?": o que a casa já comprou, para marcar quantas quiser. Nada disto é obrigatório.
function GeralSheet({ g, itens, nomes, onFechar, onEscolher, onAbrir, onApagar }) {
  const [vars, setVars] = useState(null), [falhou, setFalhou] = useState(false);
  useEffect(() => { variantesLista(NOME_GERAL[g]).then(setVars).catch(() => { setFalhou(true); setVars([]); }); }, [g]);
  const chave = (n) => nomeItem(n).toLowerCase();
  // a ordem não muda ao tocar: primeiro o que a casa compra, depois o que está na lista e nunca foi comprado
  const ops = new Map();
  for (const v of vars || []) { const n = v.nome_lista || v.nome, k = chave(n); if (!pedidoGeral(n) && !ops.has(k)) ops.set(k, { k, nome: nomeItem(v.nome), guardar: n, preco: v.preco, unidade: v.unidade, loja: v.loja }); }
  if (vars) for (const it of itens) { const k = chave(it.nome); if (!pedidoGeral(it.nome) && !ops.has(k)) ops.set(k, { k, nome: nomes.get(it.id), guardar: it.nome }); }
  return (
    <Folha titulo={t(`geral.qual.${g}`)} onFechar={onFechar}>
      <p className="fsub">{t(`geral.sub.${g}`)}</p>
      {vars == null ? <p className="empty">…</p> : !ops.size && <p className="empty">{t(falhou ? 'geral.semRede' : 'geral.vazio')}</p>}
      {[...ops.values()].map((o) => { const seus = itens.filter((x) => chave(x.nome) === o.k), sim = seus.length > 0; return (
        <div className="gop" key={o.k}>
          <button className="gop-a" aria-pressed={sim} onClick={() => onEscolher(o.guardar, seus)}>
            <span className={`gop-m ${sim ? 'ok' : ''}`}>{sim && <Ico name="check" size={16} stroke={3.4} color="#fff" />}</span>
            <span><b>{o.nome}</b>{o.preco > 0 && <small>{eur(o.preco)}{o.unidade ? `/${o.unidade}` : ''}{o.loja ? ` · ${o.loja}` : ''}</small>}</span>
          </button>
          {sim && !String(seus[0].id).startsWith('tmp') && <button className="gop-d" aria-label={t('geral.quantidade', { nome: o.nome })} onClick={() => onAbrir(seus[0])}>{qtdLinha(seus[0])}<Ico name="more" size={19} stroke={2.4} /></button>}
        </div>); })}
      {itens.length > 0 && <button className="it-apagar" onClick={() => onApagar(itens)}>{t('lista.apagar')}</button>}
    </Folha>
  );
}
// No mercado, com duas ou mais frutas escolhidas: marca-se uma a uma, ou todas.
function PegarSheet({ g, itens, nomes, onFechar, onPegar }) {
  useEffect(() => { if (!itens.length) onFechar(); }, [itens.length, onFechar]);
  return (
    <Folha titulo={t('geral.pegou')} onFechar={onFechar}>
      <div className="fqs">{itens.map((it) => { const nome = pedidoGeral(it.nome) ? t(`geral.${g}`) : nomes.get(it.id); return (
        <button className="fq fq-a" key={it.id} style={{ background: corDaSecao(secaoGeral(g)) }} onClick={() => onPegar([it])}><Desenho nome={nomeTalao(it.nome)} grupo={it.grupo} /><b className={longa(nome)}>{rotulo(nome)}</b></button>); })}</div>
      <button className="cbtn cbtn-leaf fbt" onClick={() => onPegar(itens)}>{t('geral.tudo')}</button>
    </Folha>
  );
}

/* ── HISTÓRICO (+ comparar) ──────────────────────────────────────────────── */
function Historico({ go, back, addCmp, clearCmp }) {
  const [dados, setDados] = useState(null);
  const [cmp, setCmp] = useState(false);
  const [sel, setSel] = useState(() => new Set());
  useEffect(() => { listarHistoricoProduto(10).then(setDados).catch(() => setDados({ erro: true })); }, []);
  const produtos = dados && !dados.erro ? dados.produtos : [];
  const toggle = (ean) => setSel((s) => { const n = new Set(s); n.has(ean) ? n.delete(ean) : (n.size < MAX_CMP && n.add(ean)); return n; });
  const escolhidos = produtos.filter((p) => p.ean && sel.has(p.ean));
  const temEan = produtos.some((p) => p.ean);
  const action = temEan && (
    <button className={`hist-cmp ${cmp ? 'on' : ''}`} title="Comparar" onClick={() => { setCmp((v) => !v); setSel(new Set()); }}>
      <Ico name="compare" size={20} stroke={2} />
    </button>
  );
  return (
    <>
      <Ctop title="Histórico" sub={cmp ? `${sel.size} selecionado(s)` : 'produtos consultados'} back onBack={back} action={action} />
      <div className="scrollarea">
        {dados == null ? <p className="empty">…</p> : dados.erro ? <p className="empty">Não foi possível carregar.</p>
          : produtos.length === 0 ? <p className="empty">Você ainda não consultou nenhum produto.</p>
          : produtos.map((p, i) => {
            const marcado = p.ean && sel.has(p.ean);
            const onTap = cmp ? (p.ean ? () => toggle(p.ean) : undefined) : () => go('ficha', { ean: p.ean, sku_id: p.sku_id, nome: p.nome });
            return (
              <div className={`item hist ${marcado ? 'sel' : ''}`} key={`${p.ean || p.nome}-${i}`} onClick={onTap} style={cmp && !p.ean ? { opacity: .45 } : undefined}>
                {cmp && p.ean && <span className={`histcheck ${marcado ? 'on' : ''}`}>{marcado && <Ico name="check" size={14} stroke={3} color="#fff" />}</span>}
                <div className="ib">
                  <div className="iname">{nomeTalao(p.nome)}{p.marca && <em className="ri-marca">{limparMarca(p.marca)}</em>}</div>
                  <div className="isub">{cmp && !p.ean ? 'sem código de barras' : (p.n_consultas > 1 ? `consultado ${p.n_consultas}×` : 'consultado')}</div>
                </div>
              </div>
            );
          })}
      </div>
      {cmp && sel.size >= 2 && (
        <div className="actfoot cmp-foot">
          <button className="cbtn cbtn-leaf" style={{ width: '100%' }} onClick={() => { clearCmp(); escolhidos.forEach((p) => addCmp({ ean: p.ean, nome: p.nome })); go('comparar'); }}>
            Comparar {sel.size} produtos
          </button>
        </div>
      )}
    </>
  );
}

/* ── COMPARAR ────────────────────────────────────────────────────────────── */
// Escolhe-se entre o que a casa já comprou, por tipo (dono, 2026-12-23), ou lê-se o código. O cesto vive no Shell: o que se lê
// junta-se ao que se marcou. Com 2 ou mais, "Comparar".
let _tipos = null; // última resposta: a tela abre já com ela
function Comparar({ go, back, cmp = [], addCmp, removeCmp }) {
  const [res, setRes] = useState(null);
  const [carregando, setCarregando] = useState(false);
  const [tipos, setTipos] = useState(_tipos);
  const [tipo, setTipo] = useState(null);
  useEffect(() => { comparaveisDaCasa().then((d) => { _tipos = d; setTipos(d); }).catch(() => setTipos((x) => x || [])); }, []);
  useVoltarFecha(() => setRes(null), !!res);
  const podeComparar = cmp.length >= 2, cheio = cmp.length >= MAX_CMP;
  const comparar = async () => {
    if (!podeComparar || carregando) return;
    setCarregando(true);
    try { setRes(await compararProdutos(cmp.map((x) => x.ean))); } catch { setRes({ erro: true }); }
    setCarregando(false);
  };
  const atual = (tipos || []).find((g) => g.id === tipo) || tipos?.[0];
  const daqui = atual?.produtos || [];
  const deFora = cmp.filter((x) => !daqui.some((p) => p.ean === String(x.ean))); // lidos pelo código, ou de outro tipo
  const linha = (p, marcado) => (
    <button className={`cmpl ${marcado ? 'on' : ''}`} key={p.ean} aria-pressed={marcado} disabled={!marcado && cheio} onClick={() => (marcado ? removeCmp(p.ean) : addCmp(p))}>
      <span className="ck">{marcado && <Ico name="check" size={16} stroke={3} color="#fff" />}</span>
      <span className="ib"><b>{p.nome ? nomeTalao(p.nome) : p.ean}</b><small>{[p.marca ? limparMarca(p.marca) : p.loja, p.preco_base && `${eur(p.preco_base)}/${p.unidade || 'un'}`].filter(Boolean).join(' · ')}</small></span>
    </button>
  );
  const nomeDe = (ean) => res?.produtos?.find((p) => String(p.ean) === String(ean))?.nome || cmp.find((x) => String(x.ean) === String(ean))?.nome || ean;
  const medal = (p) => (p === 1 ? '🥇' : p === 2 ? '🥈' : p === 3 ? '🥉' : `${p}º`);
  return (
    <>
      <Ctop title={t('mais.comparar')} back onBack={back} />
      <div className="scrollarea">
        {res ? (
          res.erro ? <p className="empty">Falha ao comparar.</p> : (
            <>
              <div style={{ font: '800 18px var(--disp)', color: 'var(--ink)', margin: '2px 0 12px' }}>{res.perfil ? `Melhor para ${res.perfil}` : 'Resultado'}</div>
              {(res.ranking || []).map((r) => (
                <div className="item" key={r.ean}>
                  <div className="ib"><div className="iname"><span style={{ fontSize: '1.5em', verticalAlign: 'middle' }}>{medal(r.posicao)}</span> {nomeDe(String(r.ean))}</div><div className="isub">{r.motivo || r.veredicto}</div></div>
                  <span className={`hpill ${r.veredicto === 'evitar' || r.veredicto === 'atencao' ? 'swap' : 'good'}`}>{r.veredicto === 'atencao' ? 'atenção' : r.veredicto}</span>
                </div>
              ))}
              {res.resumo && <div className="parecer"><p style={{ margin: 0 }}>{res.resumo}</p></div>}
            </>
          )
        ) : tipos == null && !cmp.length ? <div className="desp-sk">{[0, 1, 2, 3, 4].map((i) => <div key={i} className="sk-row" />)}</div>
          : !tipos?.length && !cmp.length ? <div className="cmp-empty"><div className="cmp-bubble">{t('cmp.vazio')}</div></div>
          : (
            <>
              <p className="dica">{t('cmp.qual')}<small>{cheio ? t('cmp.limite', { n: MAX_CMP }) : t('cmp.escolha')}</small></p>
              {deFora.map((p) => linha(p, true))}
              {tipos?.length > 0 && <div className="promo-lojas">{tipos.map((g) => <button key={g.id} className={g.id === atual.id ? 'on' : ''} aria-pressed={g.id === atual.id} onClick={() => setTipo(g.id)}>{g.nome}</button>)}</div>}
              {daqui.map((p) => linha(p, cmp.some((x) => String(x.ean) === p.ean)))}
            </>
          )}
      </div>
      {!res && (
        <div className="actfoot cmp-foot">
          {podeComparar && <button className="cbtn cbtn-leaf" style={{ width: '100%' }} disabled={carregando} onClick={comparar}>{carregando ? t('cmp.comparando') : t('cmp.comparar', { n: cmp.length })}</button>}
          {podeComparar ? !cheio && <button className="cmp-ou" onClick={() => go('scanner', { paraComparar: true })}>{t('cmp.lerOutro')}</button>
            : <button className="cbtn cbtn-amber" style={{ width: '100%' }} onClick={() => go('scanner', { paraComparar: true })}><Ico name="scan" size={18} color="#3a2606" /> {t('cmp.lerCodigo')}</button>}
        </div>
      )}
    </>
  );
}

/* ── FICHA (consulta de produto) ─────────────────────────────────────────── */
const NS_COR = { A: '#54b35a', B: '#86c43b', C: '#edc63f', D: '#ef9f43', E: '#e0734f' };
// classifica nível 0..3 por limiares FSA (por 100g) → [lvl, palavra]
function nivel(tipo, v) {
  if (v == null) return null;
  const T = {
    acucares: [[0.5, 'sem', 0], [5, 'baixo', 1], [22.5, 'moderado', 2], [Infinity, 'alto', 3]],
    gordura: [[0.5, 'sem', 0], [3, 'baixo', 1], [17.5, 'moderado', 2], [Infinity, 'alto', 3]],
    saturados: [[0.1, 'sem', 0], [1.5, 'baixo', 1], [5, 'moderado', 2], [Infinity, 'alto', 3]],
    sal: [[0.1, 'muito baixo', 0], [0.3, 'baixo', 1], [1.5, 'moderado', 2], [Infinity, 'alto', 3]],
    fibra: [[3, 'baixo', 1], [6, 'fonte', 2], [Infinity, 'alto', 3]],
    proteina: [[12, 'baixo', 1], [20, 'fonte', 2], [Infinity, 'alto', 3]],
  }[tipo];
  for (const [lim, w, lvl] of T) if (v <= lim) return [lvl, w];
  return [3, 'alto'];
}
// nutrição: SÓ inteiros (dono 2026-06-25) — mata artefatos de vírgula flutuante (6,69999980926514 → 7).
const fmtNut = (v) => {
  if (v == null || Number.isNaN(Number(v))) return null;
  return String(Math.round(Number(v)));
};
function Regua({ label, val, tipo }) {
  // a cor diz se é BOM (verde), assim-assim (âmbar) ou a evitar (vermelho): pouco açúcar é bom; pouca fibra é só pouco (cinza)
  const cor = ['fibra', 'proteina'].includes(tipo) ? ['neutro', 'neutro', 'bom', 'bom'] : ['bom', 'bom', 'medio', 'mau'];
  const n = nivel(tipo, val);
  const lvl = n ? n[0] : -1;
  // SAL: a sub-grama importa (banda muda em 0,3/1,5) → 1 casa decimal, senão "0,35 g" virava "0 g"
  // e parecia incoerente com a banda (ex.: ovo sal=0,35 → "0 g moderado"). Restantes macros: inteiro.
  const txt = (tipo === 'sal' && val != null && !Number.isNaN(Number(val)))
    ? Number(val).toFixed(1).replace('.', ',') : fmtNut(val);
  return (
    <div className="rgrow">
      <span className="rg-l">{label}</span>
      <span className="rg-v">{txt == null ? '—' : `${txt} g`}</span>
      <span className="rg-bar">{[0, 1, 2, 3].map((i) => <span key={i} className={`rg-seg ${i === lvl ? cor[lvl] : ''}`} />)}</span>
      <span className={`rg-w ${n ? cor[lvl] : ''}`}>{n ? n[1] : ''}</span>
    </div>
  );
}
// pílulas de nutrição das alternativas: prot (↑ melhor), gord. sat e açúc (↓ melhor).
// Cor pelos MESMOS limiares FSA do nivel() — comparar saúde de relance, sem inventar.
function Pills({ prot, sat, acu }) {
  const fmt = (x) => fmtNut(x);
  const baixoMelhor = (tipo, v) => { const n = nivel(tipo, v); return n ? (n[0] <= 1 ? 'good' : n[0] === 2 ? 'warn' : 'bad') : 'mid'; };
  const protCls = (v) => { const n = nivel('proteina', v); return n && n[0] >= 2 ? 'good' : 'mid'; };
  const pills = [];
  if (prot != null) pills.push([`prot ${fmt(prot)}`, protCls(prot)]);
  if (sat != null) pills.push([`gord. sat ${fmt(sat)}`, baixoMelhor('saturados', sat)]);
  if (acu != null) pills.push([`açúc ${fmt(acu)}`, baixoMelhor('acucares', acu)]);
  if (!pills.length) return null;
  return <div className="alt-pills">{pills.map(([t, c], i) => <span key={i} className={`ap ${c}`}>{t}</span>)}</div>;
}
// Molda uma ficha da BASE LOCAL (registo plano em IndexedDB) na forma do /info, para a Ficha
// renderizar instantâneo/offline: nome/marca + nutrição (base), sem imagem/sugestão (vêm do servidor).
function infoDaBaseLocal(fl) {
  return {
    _local: true, existe: true, nome: fl.nome || null, marca: fl.marca || null,
    base: { nutricao_100g: fl.nutricao_100g || null, quantidade: fl.quantidade || null, marca: fl.marca || null, nome: fl.nome || null },
  };
}
// item_id: a compra identificada por foto sem código de barras (a ficha está presa a ela)
function Ficha({ go, back, ean, sku_id, item_id, nome }) {
  const [info, setInfo] = useState(null);
  const [analise, setAnalise] = useState(null);
  const [aval, setAval] = useState(null);
  const [alt, setAlt] = useState(null);
  const [open, setOpen] = useState({});
  const [adotando, setAdotando] = useState(false);
  const [avalLoading, setAvalLoading] = useState(true); // parecer personalizado a carregar
  const registado = useRef(false);
  const avalSeq = useRef(0); // guarda de corrida: descarta respostas de parecer fora de ordem
  const servidorOk = useRef(false); // o /info teve SUCESSO? (um ERRO não conta: offline, a base local deve aparecer)
  useEffect(() => {
    registado.current = false; // novo produto → permite registar 1×
    servidorOk.current = false;
    setAdotando(false);
    // limpa o estado do produto ANTERIOR (senão o parecer/análise antigos persistiam ao navegar
    // entre EANs) e invalida quaisquer pedidos de parecer ainda em voo (guarda de corrida).
    setInfo(null); setAval(null); setAnalise(null); setAlt(null); setAvalLoading(true); avalSeq.current += 1;
    const q = { itemId: item_id, ean, skuId: sku_id };
    // LOCAL-FIRST: mostra a ficha da BASE LOCAL (instantâneo/offline). Aplica-se enquanto o /info
    // não teve SUCESSO e o ecrã está vazio OU em erro — assim, OFFLINE (o /info falha), a base
    // local aparece à mesma e não fica tapada pelo {erro}. Não sobrepõe uma resposta boa do servidor.
    if (ean) fichaLocal(ean).then((fl) => { if (fl && !servidorOk.current) setInfo((prev) => (!prev || prev.erro) ? infoDaBaseLocal(fl) : prev); }).catch(() => {});
    // Ao chegar o servidor, PRESERVA o NOME/MARCA já mostrados da base local — é o MESMO produto;
    // o servidor enriquece nutrição/imagem/parecer, não troca a identidade. Sem isto o nome
    // "piscava" (base local → servidor) e parecia que tinha aberto outro produto.
    infoProduto(q).then((r) => { servidorOk.current = true; setInfo((prev) => (prev?._local && r && !r.erro) ? { ...r, nome: prev.nome || r.nome, marca: prev.marca || r.marca } : r); })
      .catch(() => { setInfo((prev) => (prev && prev._local) ? prev : { erro: true }); }); // erro NÃO marca servidorOk nem tapa a base local
    analiseProduto(q).then((r) => setAnalise(r.analise || null)).catch(() => setAnalise(null));
    alternativasProduto(q).then((r) => setAlt(r?.alternativas?.length ? r : null)).catch(() => setAlt(null));
    // o parecer personalizado corre num efeito SEPARADO ligado à nutrição (ver abaixo): a
    // nutrição pode chegar DEPOIS (VLM/adoção) e o parecer tem de re-correr, senão dizia
    // "sem ficha nutricional" para sempre.
  }, [ean, sku_id, item_id]);
  // histórico: regista com o NOME REAL do produto (depois de resolver), nunca o
  // do prop (que pode ser o do utilizador herdado, ou vazio no scan só-EAN).
  useEffect(() => {
    if (registado.current || !info || info.erro) return;
    const nm = info.nome || info.vlm?.nome || info.off?.nome || info.base?.nome || nome;
    if (!nm) return;
    registado.current = true;
    registarHistoricoProduto({ ean: ean || (item_id && info.ean) || undefined, skuId: sku_id || (item_id && info.skuId) || undefined, nome: nm, marca: info.vlm?.marca || info.off?.marca || info.base?.marca });
  }, [info, ean, sku_id, item_id, nome]);
  // 1.ª fonte com ao menos UM valor real (o vlm às vezes vem com todos os campos
  // null — objeto truthy mas vazio — e não pode ganhar do off/catálogo que têm dados)
  const nut = (() => {
    const s = info && !info.erro ? info : {};
    const temValor = (o) => o && Object.values(o).some((v) => v != null && v !== '');
    return [s.nutricao_100g, s.base?.nutricao_100g, s.off?.nutricao_100g, s.generico?.nutricao_100g, s.vlm?.nutricao_100g].find(temValor) || {};
  })();
  const num = (...ks) => { for (const k of ks) { const v = nut[k]; if (v != null && !Number.isNaN(Number(v))) return Number(v); } return null; };
  const nomeProd = nomeTalao(info?.nome || info?.vlm?.nome || info?.off?.nome || info?.base?.nome || nome || 'Produto');
  const nsCalc = info?.nutriscore_calc || null; // Nutri-Score que CALCULAMOS (mostramos os PONTOS, não a letra)
  // o parecer personalizado (avaliarParaPerfil) devolve { veredicto, resumo, a_favor, contra } —
  // o TEXTO está em `resumo` (não `texto`/`parecer`, que não existem); o selo deriva do veredicto.
  const verd = aval?.avaliacao?.veredicto || '';
  const attn = /aten[çc]|evitar/i.test(verd);
  const verdSelo = { evitar: 'Evitar', atencao: 'Atenção', adequado: 'Adequado' }[verd] || null;
  const parecerTxt = aval?.avaliacao?.resumo || analise?.parecer || '';
  // ALIMENTO vs NÃO-ALIMENTO: tem nutrição/Nutri-Score → ficha de alimento (Para Sue,
  // réguas, alternativas). Senão (filtros de café, detergente… ou alimento sem ficha
  // relevante: água/vinho/especiarias) → ficha simples (marca/categoria/tamanho).
  const temNut = Object.values(nut).some((v) => v != null && v !== '');
  // PARECER personalizado (chamada LLM ~2s, cacheada por perfil+produto). Dispara JÁ no mount, em
  // PARALELO com o /info (a avaliação lê a nutrição no SERVIDOR, não depende do `info` do frontend)
  // → o parecer carrega ao mesmo tempo que a ficha, não ~2s depois. Guarda de sequência (só a
  // resposta mais recente conta) mata a corrida ao navegar entre EANs. Re-disparado à mão na adoção.
  const dispararParecer = useCallback(() => {
    const meu = (avalSeq.current += 1);
    setAvalLoading(true);
    avaliacaoPersonalizada({ itemId: item_id, ean, skuId: sku_id })
      .then((r) => { if (meu === avalSeq.current) { setAval(r?.perfil ? r : null); setAvalLoading(false); } })
      .catch(() => { if (meu === avalSeq.current) { setAval(null); setAvalLoading(false); } });
  }, [ean, sku_id, item_id]);
  useEffect(() => { dispararParecer(); }, [dispararParecer]); // dispara no mount, em PARALELO com o /info
  const ehAlimento = temNut || !!nsCalc;
  const marcaViaEan = info?.marca_via === 'ean_empresa'; // marca veio do prefixo do EAN (voto), não de uma fonte
  const marcaP = info?.marca || info?.off?.marca || info?.vlm?.marca || info?.base?.marca || null;
  const tamanhoP = fmtTamanho(info?.tamanho || info?.off?.quantidade || info?.vlm?.quantidade || info?.base?.quantidade || null);
  // NOTA: não mostramos "categoria" no layout não-alimento — o classificador (grupoDeNome)
  // é orientado a alimentos e erra em não-alimentos ("Leite de Proteção Solar"→Laticínios).
  // Uma categoria fiável p/ não-alimentos precisa do campo product_type (ver backlog).
  // Sugestão por-nome: o mesmo produto foi achado sob outro EAN no OFF. Confirmar adota.
  const sug = info?.sugestao_nome || null;
  const eanAdotar = info?.ean || ean;
  const adotar = async () => {
    if (!sug || !eanAdotar || adotando) return;
    setAdotando(true);
    try {
      await adotarPorNome({ ean: eanAdotar, ean_ref: sug.ean_ref });
      const q = { itemId: item_id, ean, skuId: sku_id };
      const fresh = await infoProduto(q); setInfo(fresh);
      analiseProduto(q).then((r) => setAnalise(r.analise || null)).catch(() => {});
      dispararParecer(); // a nutrição ADOTADA mudou → re-avalia (guarda de sequência mantém a ordem)
      alternativasProduto(q).then((r) => setAlt(r?.alternativas?.length ? r : null)).catch(() => {});
    } catch { setAdotando(false); } // falhou → mantém a sugestão p/ tentar outra vez
  };
  // o nome que vai para a lista é o da ficha (já traduzido), com o código: preço e marca saem do produto exato
  const nomeLista = info?.nome || info?.base?.nome || nome || null;
  const porNaLista = () => {
    const cod = info?.ean || ean || null;
    juntarFila([{ nome: nomeLista, ean: cod }]); // sem esperar: sem rede fica na fila
    go('lista', { destaque: cod, destaqueNome: nomeLista });
  };
  const action = nomeLista && <button className="hist-cmp" title={t('ficha.porNaLista')} aria-label={t('ficha.porNaLista')} onClick={porNaLista}><span style={{ color: 'var(--leaf-d)' }}><Ico name="plus" size={20} stroke={2.4} /></span></button>;
  return (
    <>
      <Ctop title="Informação do produto" back onBack={back} action={action} />
      <div className="scrollarea">
        <div className="f-hero">
          <div className="f-thumb">{info?.imagem_catalogo ? <img src={info.imagem_catalogo} alt="" /> : <span style={{ display: 'grid', placeItems: 'center', height: '100%' }}><Ico name="photoprod" size={28} color="#7a93b0" /></span>}</div>
          <div className="f-name">{nomeProd}{info?.familia_label && <span className="f-fam">{info.familia_label}</span>}
            {info?.preco_catalogo && (
              <span className="f-preco">
                <b>{fmtPreco(info.preco_catalogo.preco, info.preco_catalogo.moeda)}</b>
                {info.preco_catalogo.preco_por_base != null && <span className="f-ppb"> · {fmtPreco(info.preco_catalogo.preco_por_base, info.preco_catalogo.moeda)}/{info.preco_catalogo.unidade_base || 'un'}</span>}
                <span className="f-pref"> · referência</span>
              </span>
            )}
          </div>
          {nsCalc && <span className="ns-calc" title={`Nutri-Score (algoritmo 2023) — nota de 0 a 100, maior é mais saudável (letra ${nsCalc.grau})`} style={{ background: NS_COR[nsCalc.grau] || '#9ec93f' }}>{nsCalc.nota100 ?? (nsCalc.pontos > 0 ? '+' : '') + nsCalc.pontos}</span>}
          {nsCalc && info?.nutriscore_confianca && info.nutriscore_confianca.nivel !== 'alto' && info.nutriscore_confianca.nivel !== 'nenhum' && (
            <span className="ns-conf" title={`Dados a confirmar: ${(info.nutriscore_confianca.motivos || []).join('; ') || 'fonte por corroborar'}`}>dados a confirmar</span>
          )}
        </div>

        {sug && !temNut && (
          <div className="sug-nome">
            <div className="sug-h"><Ico name="search" size={15} color="#b06a00" /> Este código não tem ficha — achámos o mesmo produto</div>
            <div className="sug-b">
              {/* a foto do candidato SÓ se mostra quando a imagem foi confirmada (CLIP) — senão
                  era um palpite que podia nem ser parecido (Páprica ⇏ Milho). */}
              {sug.confirmada_imagem && sug.imagem_url && <img src={sug.imagem_url} alt="" />}
              <div className="sug-t">
                <div className="sug-n">{nomeTalao(sug.nome)}{sug.marca ? ` · ${limparMarca(sug.marca)}` : ''}</div>
                <div className="sug-d">{[fmtTamanho(sug.tamanho), sug.nutricao_100g ? 'com tabela nutricional' : null, (sug.confirmada_imagem && sug.imagem_url) ? 'foto confirmada' : null].filter(Boolean).join(' · ')}</div>
              </div>
            </div>
            <button className="sug-btn" disabled={adotando} onClick={adotar}>{adotando ? 'Aplicando…' : (sug.confirmada_imagem ? 'Usar a nutrição e a foto deste' : 'Usar a nutrição deste')}</button>
            <div className="sug-x">É o mesmo produto (talvez em outro tamanho). A nutrição é por 100 g — não muda com a embalagem.</div>
          </div>
        )}

        {ehAlimento ? (<>
          {avalLoading ? (
            <div className="parecer"><div className="ph">Avaliando<i className="an-dots" /></div></div>
          ) : parecerTxt ? (
            <div className={`parecer ${attn ? 'attn' : ''}`}>
              <div className="ph">{aval?.perfil ? `Para ${aval.perfil}` : 'Parecer'}{verdSelo && <span className={`selo ${attn ? 'attn' : ''}`}>{verdSelo}</span>}</div>
              <p>{parecerTxt}</p>
            </div>
          ) : null}
          <div className="reguas">
            <Regua label="Açúcares" tipo="acucares" val={num('acucares', 'acucar')} />
            <Regua label="Gordura" tipo="gordura" val={num('gordura', 'lipidos')} />
            <Regua label="Saturados" tipo="saturados" val={num('gordura_saturada', 'saturados')} />
            <Regua label="Sal" tipo="sal" val={num('sal')} />
            <Regua label="Fibra" tipo="fibra" val={num('fibra')} />
            <Regua label="Proteína" tipo="proteina" val={num('proteina')} />
          </div>
          {alt?.alternativas?.length > 0 && (
            <div className="alt-sec">
              <div className="alt-h">Alternativas similares</div>
              <div className="alt-sub">Produtos parecidos · nutrição por 100 g</div>
              {alt.alternativas.slice(0, 6).map((a, i) => {
                const an = a.nutricao || {};
                const v = (...ks) => { for (const k of ks) { const x = an[k]; if (x != null && !Number.isNaN(Number(x))) return Number(x); } return null; };
                const preco = a.eur_base ?? a.preco_por_base;
                return (
                  <div className="altx" key={a.sku_id ?? a.ean ?? i} onClick={() => go('ficha', { ean: a.ean, sku_id: a.sku_id, nome: a.nome })}>
                    <div className="alt-top"><span className="alt-n">{nomeTalao(a.nome)}{a.nutriscore && <span className="ns-calc sm" title={`Nutri-Score 0–100 (maior = mais saudável) · letra ${a.nutriscore.grau}`} style={{ background: NS_COR[a.nutriscore.grau] || '#9ec93f' }}>{a.nutriscore.nota100 ?? (a.nutriscore.pontos > 0 ? '+' : '') + a.nutriscore.pontos}</span>}</span>{preco != null && <span className="alt-p">{eur(preco)}/{a.unidade_base || 'kg'}</span>}</div>
                    <Pills prot={v('proteina')} sat={v('gordura_saturada', 'saturados')} acu={v('acucares', 'acucar')} />
                  </div>
                );
              })}
            </div>
          )}
        </>) : (
          // NÃO-ALIMENTO (ou alimento sem ficha nutricional): só os factos que temos.
          <div className="reguas">
            {[['Marca', marcaViaEan ? <>{marcaP} <span className="f-hint">· pelo código</span></> : marcaP], ['Categoria', info?.catalogo_categoria], ['Tamanho', tamanhoP]].filter(([, v]) => v).map(([k, v]) => (
              <div key={k} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 12, padding: '6px 0' }}>
                <span className="rg-l">{k}</span><span style={{ font: '700 13.5px var(--font)', color: 'var(--ink)', textAlign: 'right' }}>{v}</span>
              </div>
            ))}
            <div style={{ font: '500 11.5px/1.4 var(--font)', color: 'var(--ink-3)', borderTop: '1px solid var(--line)', paddingTop: 9, marginTop: 5 }}>{
              info?.tipo === 'food' ? 'Alimento sem ficha nutricional detalhada.'
                : info?.tipo === 'non_food' ? 'Produto não alimentício — sem ficha nutricional.'
                : 'Sem ficha nutricional.'
            }</div>
          </div>
        )}

        <div className="accbox">
          {(() => { const ing = info?.ingredientes || info?.vlm?.ingredientes || info?.off?.ingredientes; return ing ? (
            <>
              <button className={`acc ${open.ing ? 'open' : ''}`} onClick={() => setOpen((o) => ({ ...o, ing: !o.ing }))}><span>Ingredientes</span><Ico name="chevron" size={16} stroke={2.6} /></button>
              {open.ing && <div className="acc-body"><p>{ing}</p>{(info?.alergenios || info?.vlm?.alergenios || info?.off?.alergenios) && <div className="alerg">⚠ Alergênicos: <b>{info?.alergenios || info?.vlm?.alergenios || info?.off?.alergenios}</b></div>}</div>}
            </>
          ) : null; })()}
          {ehAlimento && <>
            <button className={`acc ${open.aval ? 'open' : ''}`} onClick={() => setOpen((o) => ({ ...o, aval: !o.aval }))}><span>Como avaliamos</span><Ico name="chevron" size={16} stroke={2.6} /></button>
            {open.aval && <div className="acc-body"><div className="fontes">Dados nutricionais e Nutri-Score do <b>Open Food Facts</b>; ingredientes lidos do rótulo por IA; limiares do semáforo segundo a FSA (Reino Unido), por 100 g.<br /><i>Informação factual. Não é aconselhamento de saúde.</i></div></div>}
          </>}
        </div>
        {info?.erro && <p className="empty">Não foi possível carregar a ficha.</p>}
      </div>
    </>
  );
}

/* ── CONSULTAR POR NOME — busca AO VIVO no catálogo (produtos completos) ───── */
function Texto({ go, back }) {
  const [q, setQ] = useState('');
  const [res, setRes] = useState(null); // null | {produtos} | {erro}
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const t = q.trim();
    if (t.length < 2) { setRes(null); setBusy(false); return undefined; }
    setBusy(true);
    const id = setTimeout(() => {
      buscarProduto(t).then(setRes).catch(() => setRes({ erro: true })).finally(() => setBusy(false));
    }, 300); // debounce — busca enquanto escreve
    return () => clearTimeout(id);
  }, [q]);
  const produtos = res?.produtos || [];
  return (
    <>
      <Ctop title="Consultar por nome" sub="escreva o produto" back onBack={back} />
      <div className="scrollarea">
        <div className="txtsearch">
          <span className="ts-ic"><Ico name="search" size={20} stroke={2} /></span>
          <input className="ts-field" placeholder="Ex.: milho, iogurte grego…" value={q} onChange={(e) => setQ(e.target.value)} autoFocus />
        </div>
        {q.trim().length < 2 ? <p className="empty">Escreva ao menos 2 letras.</p>
          : busy && !produtos.length ? <p className="empty">Procurando…</p>
          : res?.erro ? <p className="empty">Falha na busca.</p>
          : produtos.length === 0 ? <p className="empty">Nada encontrado para “{q}”.</p>
          : (
            <>
              <div className="sec">{produtos.length}{produtos.length >= 40 ? '+' : ''} resultado{produtos.length === 1 ? '' : 's'}</div>
              {produtos.map((p, i) => (
                <div className="frow" key={`${p.ean}-${i}`} onClick={() => go('ficha', { ean: p.ean, nome: p.nome })}>
                  <span className="fdot" style={{ background: '#e8eef3', overflow: 'hidden', padding: 0 }}>
                    {p.imagem ? <img src={p.imagem} alt="" loading="lazy" style={{ width: '100%', height: '100%', objectFit: 'cover' }} onError={(e) => { e.currentTarget.style.display = 'none'; }} /> : inicial(p.nome)}
                  </span>
                  <div className="fb"><div className="fn">{nomeTalao(p.nome)}</div><div className="fs">{[p.marca && limparMarca(p.marca), fmtTamanho(p.tamanho)].filter(Boolean).join(' · ')}</div></div>
                  <span style={{ color: 'var(--ink-3)' }}>›</span>
                </div>
              ))}
            </>
          )}
      </div>
    </>
  );
}

/* ── DESPENSA ────────────────────────────────────────────────────────────── */
// cache local da despensa → render INSTANTÂNEO no regresso (o GET é lento ~2,5s); revalida em fundo.
const DESPENSA_CACHE = 'despensa_cache_v1';
const despCacheGet = () => { try { const s = localStorage.getItem(DESPENSA_CACHE); return s ? JSON.parse(s) : null; } catch { return null; } };
const despCacheSet = (d) => { try { localStorage.setItem(DESPENSA_CACHE, JSON.stringify(d || [])); } catch { /* noop */ } };

const idDesp = (x) => (x.ean ? String(x.ean) : `s${x.sku_id}`);
// Guardar aparece já na tela e segue para o servidor; `_guardando` = o que ainda vai a caminho (a tela espera por ele antes de reler).
let _guardando = Promise.resolve(), _naoGuardou = null;
function guardarNaDespensa(p) {
  const id = idDesp(p); const antes = despCacheGet() || [];
  if (!antes.some((x) => x.id === id)) despCacheSet([{ ...p, id }, ...antes]);
  _guardando = _guardando.then(() => adicionarDespensa(p.ean || undefined, p.nome, p.sku_id)).catch(() => {
    _naoGuardou = p.nome; despCacheSet((despCacheGet() || []).filter((x) => x.id !== id));
  });
  return _guardando;
}

// Visão "nomes": ARRASTAR para a direita remove (mesmo swipe da lista).
function ItemDespensa({ it, nome, onAbrir, onRemover }) {
  const { dx, g, touch } = useSwipeDelete(() => onRemover(it));
  return (
    <div className="swrow">
      <div className="swrow-bg"><Ico name="close" size={18} /></div>
      <div className="item" style={{ transform: `translateX(${dx}px)`, transition: dx ? 'none' : 'transform .18s' }} {...touch}
        onClick={() => { if (g.current.horiz) return; onAbrir(it); }}>
        <div className="ib"><div className="iname">{nome}</div><div className="isub">{fmtTamanho(it.tamanho) || (it.marca && limparMarca(it.marca)) || ''}</div></div>
      </div>
    </div>
  );
}
function QuadroDespensa({ it, nome, sinal, onTocar }) {
  return (
    <div className="fq" style={{ background: corDaSecao(it.grupo || grupoDeNome(it.nome)) }}>
      <button className="fq-a" aria-pressed={sinal ? sinal === 'check' : undefined} onClick={() => onTocar(it)}>
        <Desenho nome={nomeTalao(it.nome)} grupo={it.grupo} /><b className={longa(nome)}>{rotulo(nome)}</b>{it.tamanho && <small>{fmtTamanho(it.tamanho)}</small>}
      </button>
      {sinal && <span className={`fq-mk ${sinal}`}><Ico name={sinal} size={16} stroke={3} /></span>}
    </div>
  );
}

const SUG_CURTA = 6; // quadros da última compra à vista; o resto abre com um toque
function Despensa({ go, back }) {
  const [itens, setItens] = useState(despCacheGet); // instantâneo do cache (null só na 1.ª vez)
  const [sug, setSug] = useState(null);             // { loja, data, itens }
  const [vazia, setVazia] = useState(false);        // abriu vazia: fica na escolha até "Pronto"
  const [todas, setTodas] = useState(false);
  const [aberto, setAberto] = useState(null);
  const [aviso, setAviso] = useState('');
  const figuras = useVisao() === 'figuras';
  const reler = useCallback(() => _guardando.then(() => listarDespensa({ todos: true })).then((d) => { setItens(d); despCacheSet(d); return d; }).catch(() => { setItens((c) => c || []); return null; })
    .finally(() => { if (_naoGuardou) { setAviso(t('desp.naoGuardou', { nome: nomeTalao(_naoGuardou) })); _naoGuardou = null; } }), []);
  useEffect(() => { reler().then((d) => { if (d) setVazia(!d.length); return sugestoesDespensa(); }).then(setSug).catch(() => {}); }, [reler]);
  const remover = useCallback((it) => { // aparece já; se falhar, volta a ler
    setAberto(null);
    setItens((cur) => { const n = (cur || []).filter((x) => idDesp(x) !== idDesp(it)); despCacheSet(n); return n; });
    _guardando = _guardando.then(() => removerDespensa(idDesp(it))).catch(() => { setAviso(t('desp.naoTirou')); reler(); });
  }, [reler]);
  const la = new Set((itens || []).map(idDesp));
  const tocarSug = (x) => {
    if (la.has(idDesp(x))) { remover(x); return; }
    setAviso(''); setItens((cur) => [{ ...x, id: idDesp(x) }, ...(cur || [])]);
    guardarNaDespensa(x).then(() => { if (_naoGuardou) reler(); });
  };
  const nomes = nomesDaLista(itens);
  const grupos = agruparDespensa(itens || []); // despensa = classificação MAIS FINA que a lista
  const aVista = sug ? (vazia || todas ? sug.itens : sug.itens.slice(0, SUG_CURTA)) : [];
  const quadrosSug = aVista.length > 0 && <div className="fqs">{aVista.map((x) => <QuadroDespensa key={idDesp(x)} it={x} nome={nomeCurto(x.nome)} sinal={la.has(idDesp(x)) ? 'check' : 'plus'} onTocar={tocarSug} />)}</div>;
  const dia = parseDia(sug?.data);
  const ultima = quadrosSug && (
    <div className="desp-sug">
      <p className="dica">{t('desp.ultima')}<small>{[sug.loja, dia && `${dia.getDate()} ${MESF[dia.getMonth()].slice(0, 3).toLowerCase()}`].filter(Boolean).join(', ')} · {t('desp.ultimaSub')}</small></p>
      {quadrosSug}
      {sug.itens.length > aVista.length && <button className="cmp-ou" onClick={() => setTodas(true)}>{t('desp.verMais', { n: sug.itens.length - aVista.length })}</button>}
    </div>
  );
  const meus = figuras ? <div className="fqs">{grupos.flatMap((g) => g.itens).map((it) => <QuadroDespensa key={idDesp(it)} it={it} nome={nomes.get(it.id) || nomeCurto(it.nome)} onTocar={setAberto} />)}</div>
    : grupos.map((g) => (
      <React.Fragment key={g.s}>
        <div className="sec amber">{g.s}</div>
        {g.itens.map((it) => <ItemDespensa key={idDesp(it)} it={it} nome={nomeTalao(it.nome)} onAbrir={setAberto} onRemover={remover} />)}
      </React.Fragment>
    ));
  const muitos = itens?.length > 9; // com a despensa cheia, a última compra vem primeiro: em baixo ninguém a via
  return (
    <>
      <Ctop title={t('mais.despensa')} sub={itens?.length ? t('cmp.nItens', { n: itens.length }) : ''} back onBack={back} />
      <div className="scrollarea">
        {aviso && <p className="ps-estado mau" role="status">{aviso}</p>}
        {itens == null ? <div className="desp-sk">{[0, 1, 2, 3, 4, 5].map((i) => <div key={i} className="sk-row" />)}</div>
          : vazia || !itens.length ? <><p className="dica">{t('desp.oque')}<small>{t(quadrosSug ? 'desp.oqueSub' : 'desp.oqueLer')}</small></p>{quadrosSug}</>
          : <>{muitos && ultima}{muitos && ultima && <p className="dica">{t('desp.emCasa')}</p>}{meus}{!muitos && ultima}</>}
      </div>
      <div className="actfoot">
        {vazia && itens?.length > 0 ? <button className="cbtn cbtn-leaf ps-mais" onClick={() => { setVazia(false); setSug(null); }}>{t('desp.pronto')}</button>
          : <button className="cbtn cbtn-leaf ps-mais" onClick={() => go('scanner', { paraDespensa: true })}><Ico name="scan" size={20} color="#fff" /> {t('cmp.lerCodigo')}</button>}
      </div>
      {aberto && (
        <Folha titulo={nomeTalao(aberto.nome)} onFechar={() => setAberto(null)}>
          <p className="ps-dica">{[aberto.marca && limparMarca(aberto.marca), fmtTamanho(aberto.tamanho)].filter(Boolean).join(' · ')}</p>
          <button className="cbtn cbtn-leaf ps-mais" onClick={() => remover(aberto)}>{t('desp.acabou')}</button>
          <button className="cmp-ou" onClick={() => go('ficha', { ean: aberto.ean, sku_id: aberto.sku_id, nome: aberto.nome })}>{t('desp.verProduto')}</button>
        </Folha>
      )}
    </>
  );
}

/* ── MINHAS COMPRAS (notas) — hero do mês + filtro de loja + meses + FAB ──── */
const MESF = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
const jaEnviados = new WeakSet(); // fotos já enviadas: voltar de um talão às Compras não as envia outra vez
function Notas({ go, back, partilhado, enviarNasCompras }) {
  const [notas, setNotas] = useState(notasGuardadas);
  // PRESERVAR a última escolha do filtro de mercado entre aberturas (localStorage).
  const [filtro, setFiltroRaw] = useState(() => { try { return localStorage.getItem('compras_filtro') || 'todas'; } catch { return 'todas'; } });
  const setFiltro = useCallback((v) => { setFiltroRaw(v); try { localStorage.setItem('compras_filtro', v); } catch { /* noop */ } }, []);
  const [jobs, setJobs] = useState([]);             // leituras em curso/falhadas (cartões)
  // avisos de talão repetido já vistos (o servidor ainda os devolve uns minutos)
  const [vistos, setVistos] = useState(() => { try { return JSON.parse(localStorage.getItem('taloes_repetidos_vistos')) || []; } catch { return []; } });
  const dispensar = (id) => {
    const v = [...vistos, id].slice(-20);
    setVistos(v);
    try { localStorage.setItem('taloes_repetidos_vistos', JSON.stringify(v)); } catch { /* noop */ }
  };
  const [aPreparar, setAPreparar] = useState(0);    // fotos a recortar/ler o QR no telefone
  const [repetidos, setRepetidos] = useState([]);   // reconhecidos no telefone, sem enviar a foto
  const [cortada, setCortada] = useState(null);     // { p, url }: foto cortada à espera da decisão
  const outraRef = useRef(null);
  const aqui = useRef(true), porDecidir = useRef(null); // esta tela está aberta? · a foto cortada à espera
  useEffect(() => { aqui.current = true; return () => { aqui.current = false; if (porDecidir.current) enviarTalao(porDecidir.current.file, 'v2', porDecidir.current.qr, porDecidir.current.id); porDecidir.current = null; }; }, []);
  const terminadosVistos = useRef(new Set());
  const carregar = useCallback(() => { atualizarNotas().then(setNotas).catch(() => setNotas((ns) => ns || [])); }, []);
  // os que ainda estão no telefone (por enviar) + os do servidor
  const carregarJobs = useCallback(async () => {
    const doServidor = await listarJobsNota().catch(() => null);
    const locais = await taloesPorEnviar();
    setJobs((js) => [...locais, ...(doServidor || js.filter((j) => !j.local))]);
  }, []);
  useEffect(() => { carregar(); carregarJobs(); return aoMudarEnvio(() => { carregarJobs(); carregar(); }); }, [carregar, carregarJobs]);
  // Enquanto houver leitura 'em_analise', faz polling dos jobs (o resultado vem ter com o utilizador).
  useEffect(() => {
    if (!jobs.some((j) => j.estado === 'em_analise' || j.a_concluir)) return undefined;
    // a loja e a data chegam em ~2 s: até lá pergunta mais vezes
    const timer = setInterval(carregarJobs, jobs.some((j) => !j.local && !j.erro && semCabecalho(j)) ? 800 : jobs.some((j) => j.a_concluir || (j.estado === 'em_analise' && !j.erro)) ? 2000 : 15000);
    return () => clearInterval(timer);
  }, [jobs, carregarJobs]);
  // Quando uma leitura TERMINA (pronto/precisa_revisao), recarrega as notas → o talão lido aparece sozinho.
  useEffect(() => {
    // por ID, não por contagem: os terminados saem da resposta ao fim de 3 min e a conta enganava-se
    // duas vezes por talão: quando aparece (a_concluir) e quando os acabamentos terminam
    const chave = (j) => `${j.id}:${j.a_concluir ? 1 : 0}`;
    const novos = jobs.filter((j) => (j.estado === 'pronto' || j.estado === 'precisa_revisao') && !terminadosVistos.current.has(chave(j)));
    if (novos.length) { novos.forEach((j) => terminadosVistos.current.add(chave(j))); carregar(); }
  }, [jobs, carregar]);
  const enviarPronta = useCallback(async (p) => {
    // RESPOSTA IMEDIATA: cartão otimista "Em análise" na hora; o VLM corre em fundo no servidor.
    // A foto fica guardada no telefone até o servidor a confirmar (talaoEnvio.js).
    const envio = enviarTalao(p.file, 'v2', p.qr, p.id);
    // o cartão local não espera pelo servidor: com o QR já traz loja, dia e total
    taloesPorEnviar().then((l) => setJobs((js) => [...l, ...js.filter((j) => !j.local)]));
    await envio;
    carregarJobs(); // troca o cartão local pelo job real do servidor (ou mostra "não enviado")
  }, [carregarJobs]);
  // O telefone recorta o talão, lê o QR e vê se ficou cortado ANTES de enviar (talaoFoto.js).
  const enviar = useCallback(async (f) => {
    if (!f) return;
    // guarda-se a foto ANTES de a preparar: sair desta tela ou fechar o app a meio não a perde (vai sozinha depois)
    setAPreparar((n) => n + 1);
    const id = await guardarTalao(f);
    const p = { ...await prepararFoto(f), id };
    setAPreparar((n) => n - 1);
    if (p.cortada) {
      if (!aqui.current) { enviarPronta(p); return; } // já não está aqui ninguém para decidir: antes cortada do que perdida
      if (porDecidir.current) enviarPronta(porDecidir.current);
      porDecidir.current = p; setCortada({ p, url: URL.createObjectURL(p.file) }); return;
    }
    const ja = talaoGuardado(p.qr);
    if (ja) {
      // repetido: avisa já e não envia a foto. A cópia pode estar velha (talão apagado entretanto):
      // confere com a lista atual e, se já não lá está, envia como novo.
      const rep = `rep-${Date.now()}`;
      setRepetidos((r) => [{ id: rep, estado: 'pronto', duplicada: 1, fatura_id: ja.id, loja_nome: ja.loja, data_compra: ja.data }, ...r]);
      const atuais = await atualizarNotas().catch(() => null);
      if (atuais) setNotas(atuais);
      if (!atuais || talaoGuardado(p.qr)) { descartarTalao(id); return; }
      setRepetidos((r) => r.filter((x) => x.id !== rep));
    }
    enviarPronta(p);
  }, [enviarPronta]);
  const decidirCortada = (acao) => {
    const { p, url } = cortada;
    URL.revokeObjectURL(url); setCortada(null); porDecidir.current = null;
    if (acao === 'enviar') { enviarPronta(p); return; }
    descartarTalao(p.id);
    if (acao === 'outra') outraRef.current?.click();
  };
  useVoltarFecha(() => decidirCortada(null), !!cortada);
  const repetir = useCallback(async (id, local) => {
    setJobs((js) => js.map((j) => (j.id === id ? { ...j, estado: 'em_analise' } : j)));
    try { await (local ? repetirTalao(id, 'v2') : repetirLeitura(id)); } catch { /* noop */ }
    carregarJobs();
  }, [carregarJobs]);
  // com esta tela aberta, o "Ler talão" da régua entrega a foto aqui
  useEffect(() => {
    enviarNasCompras.current = enviar;
    return () => { enviarNasCompras.current = null; };
  }, [enviarNasCompras, enviar]);
  // talão chegado por partilha (Share Target): envia 1× ao montar
  useEffect(() => { if (partilhado && !jaEnviados.has(partilhado)) { jaEnviados.add(partilhado); enviar(partilhado); } }, [partilhado, enviar]);
  const lista = notas || [];
  const nomeLoja = (n) => n.loja || n.mercado || 'Outro';
  // se a loja guardada já não tem compras, volta a "todas" (evita lista vazia)
  useEffect(() => { if (filtro !== 'todas' && notas && !notas.some((n) => nomeLoja(n) === filtro)) setFiltro('todas'); }, [notas]); // eslint-disable-line react-hooks/exhaustive-deps
  const mesDe = (n) => { const d = parseDia(n.data); return !d ? { k: -1, l: '—' } : { k: d.getFullYear() * 12 + d.getMonth(), l: MESF[d.getMonth()] }; };
  // chips por loja, ordenados por nº de compras
  const cont = {}; lista.forEach((n) => { const k = nomeLoja(n); cont[k] = (cont[k] || 0) + 1; });
  const chips = [['todas', 'Todas', null, lista.length], ...Object.entries(cont).sort((a, b) => b[1] - a[1]).map(([nm, c]) => [nm, nm, nm, c])];
  // quem está a ser lido já ocupa o seu lugar na data; no topo só o que ainda não tem lugar
  const { linhas: filt, topo } = posicionarTaloes(notas, jobs, filtro);
  // agrupa por mês (desc), com total por mês
  const grupos = [];
  [...filt].sort((a, b) => mesDe(b).k - mesDe(a).k).forEach((n) => {
    const m = mesDe(n); let g = grupos.find((x) => x.k === m.k);
    if (!g) { g = { k: m.k, l: m.l, total: 0, itens: [] }; grupos.push(g); }
    g.total += Number(n.total) || 0; g.itens.push(n);
  });
  const heroTot = grupos[0]?.total || 0, prevTot = grupos[1]?.total || 0;
  const pct = prevTot ? Math.round((1 - heroTot / prevTot) * 100) : 0;
  const heroLine = grupos.length > 1 ? (pct >= 0 ? `${pct}% menos que em ${grupos[1].l}` : `${-pct}% mais que em ${grupos[1].l}`) : '';
  return (
    <>
      <Ctop title={t('compras.titulo')} sub={filtro === 'todas' ? '' : filtro}
        action={<button className="hist-cmp" title={t('compras.buscar')} aria-label={t('compras.buscar')} onClick={() => go('busca')}><Ico name="search" size={20} stroke={2.2} /></button>} />
      <div className="scrollarea">
        <div className="herolist" onClick={() => go('gastos')}>
          <div className="k">Gasto em {grupos[0]?.l || 'este mês'}</div>
          <div className="v">{eur(heroTot)}</div>
          {heroLine && <div className="s">{heroLine}</div>}
          <span className="hero-link">ver análise <Ico name="chart" size={13} color="#f4fff0" /> →</span>
        </div>
        {chips.length > 1 && (
          <div className="storefilter">
            {chips.map(([id, nm, loja, ct]) => (
              <span key={id} className={`sf ${filtro === id ? 'on' : ''}`} onClick={() => setFiltro(id)}>
                {loja && <LojaLogo nome={loja} size={20} />}{nm}{ct != null && <span className="ct"> {ct}</span>}
              </span>
            ))}
          </div>
        )}
        {aPreparar > 0 && (
          <div className="jobcard em_analise">
            <span className="jc-spin" />
            <div className="jc-b"><div className="jc-t">{t('talao.recebido')}</div><div className="jc-s">{t('talao.preparando')}</div></div>
          </div>
        )}
        {/* primeiros segundos, falhas e talões repetidos; o resto já está na lista, na sua data */}
        {[...repetidos, ...topo].filter((j) => !(j.duplicada && vistos.includes(j.id))).map((j) => (
          <div className={`jobcard ${j.duplicada ? 'repetido' : j.local && j.estado === 'falhou' && !j.recusado ? 'conferir' : j.estado} ${j.local && j.estado === 'falhou' ? 'local' : ''}`} key={j.id}>
            {j.duplicada ? (
              <>
                <span className="jc-dup"><Ico name="check" size={17} stroke={2.6} /></span>
                <div className="jc-b"><div className="jc-t">{t('talao.repetido')}</div><div className="jc-s">{t('talao.repetidoSub', { loja: j.loja_nome || '', data: dataCurta(j.data_compra) })}</div></div>
                <button className="jc-retry jc-ver" onClick={() => { dispensar(j.id); go('recibo', { id: j.fatura_id }); }}>{t('talao.ver')}</button>
                <button className="jc-x" aria-label={t('talao.dispensar')} onClick={() => dispensar(j.id)}><Ico name="close" size={16} stroke={2.6} /></button>
              </>
            ) : j.estado === 'em_analise' ? (
              <>
                <span className="jc-spin" />
                <div className="jc-b"><div className="jc-t">{j.loja_nome || t('talao.recebido')}</div><div className="jc-s">{j.local ? t('talao.enviando') : j.erro ? t('talao.tentaDepois') : j.loja_nome ? t('talao.lendoItens') : t('talao.lendoCabecalho')}</div></div>
              </>
            ) : (
              <>
                {j.local && !j.recusado ? <span className="jc-dup"><Ico name="camera" size={17} stroke={2.4} /></span> : <span className="jc-fail"><Ico name="close" size={17} stroke={2.6} /></span>}
                <div className="jc-b"><div className="jc-t">{j.local ? t(j.recusado ? 'talao.recusado' : 'talao.porEnviar') : 'Não consegui ler'}</div><div className="jc-s">{j.local ? t(j.recusado ? 'talao.recusadoSub' : 'talao.porEnviarSub') : (j.erro || 'tente outra foto ou repita')}</div></div>
                {j.local && <button className="jc-retry jc-sec" onClick={() => descartarTalao(j.id).then(carregarJobs)}>{t('talao.descartarCurto')}</button>}
                {!j.recusado && <button className={`jc-retry ${j.local ? 'jc-ver' : ''}`} onClick={() => repetir(j.id, j.local)}>{t(j.local ? 'talao.enviarAgora' : 'talao.repetir')}</button>}
              </>
            )}
          </div>
        ))}
        {/* leitura duvidosa: em cartão só as do último mês; as antigas ficam marcadas na sua linha */}
        {filt.filter((n) => n.conferir && n.recente).map((n) => (
          <div className="jobcard conferir" key={`c${n.id}`}>
            <span className="jc-dup"><Ico name="talao" size={17} stroke={2.4} /></span>
            <div className="jc-b"><div className="jc-t">{t('talao.conferir')}</div><div className="jc-s">{t('talao.conferirSub', { loja: nomeLoja(n), data: dataCurta(n.data) })}</div></div>
            <button className="jc-retry jc-ver" onClick={() => go('recibo', { id: n.id })}>{t('talao.ver')}</button>
          </div>
        ))}
        {notas == null ? <p className="empty">…</p> : filt.length === 0 && !jobs.length ? <p className="empty">Sem talões ainda.</p>
          : grupos.map((g) => (
            <React.Fragment key={g.k}>
              <div className="monthsep-retro"><span className="ms-month">{g.l}</span><span className="ms-rule" />{g !== grupos[0] && <span className="ms-badge"><b>{eur(g.total)}</b></span>}</div>
              <div className="papel"><div className="papel-in">{g.itens.map((n) => <LinhaCompra key={n.id} n={n} onClick={n.aLer ? undefined : () => go('recibo', { id: n.id })} />)}</div></div>
            </React.Fragment>
          ))}
      </div>
      <input ref={outraRef} type="file" accept="image/*" capture="environment" hidden
        onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; enviar(f); }} />
      {cortada && (
        // sem fechar ao tocar fora: a foto perdia-se sem a pessoa decidir
        <div className="sheet-bg">
          <div className="sheet">
            <div className="sheet-h"><b>{t('talao.cortadoTitulo')}</b><button className="sheet-x" aria-label={t('talao.descartar')} onClick={() => decidirCortada(null)}><Ico name="close" size={18} /></button></div>
            <div className="sheet-sub">{t('talao.cortadoSub')}</div>
            <img className="corte-img" src={cortada.url} alt="" />
            <button className="corte-b" onClick={() => decidirCortada('outra')}><Ico name="camera" size={20} stroke={2.2} />{t('talao.outraFoto')}</button>
            <button className="corte-b sec" onClick={() => decidirCortada('enviar')}>{t('talao.enviarAssim')}</button>
          </div>
        </div>
      )}
    </>
  );
}

/* ── ANÁLISE DE GASTOS (+ "Em que gastou" por tipo de item) ──────────────── */
const mesCurto = (m) => { const s = MES[(Number(m) || 1) - 1] || ''; return s.charAt(0).toUpperCase() + s.slice(1); };
// grupo (lente de loja) → categoria de exibição + cor (carne+peixe fundem em "Açougue e peixe")
const CAT_INFO = {
  frutas: ['Frutas e vegetais', '#5a9f57'], lacticinios: ['Laticínios e ovos', '#67b2c9'], mercearia: ['Mercearia', '#e6a23c'],
  carne: ['Açougue e peixe', '#e0734f'], peixe: ['Açougue e peixe', '#e0734f'], padaria: ['Padaria', '#d8a657'],
  congelados: ['Congelados', '#7fb0c9'], bebidas: ['Bebidas', '#8ab0e0'], doces: ['Doces e snacks', '#cf8db0'],
  higiene: ['Higiene e limpeza', '#9b8cc4'], outros: ['Outros', '#9b8cc4'],
};
function Gastos({ go, back }) {
  const [g, setG] = useState(null);
  useEffect(() => { resumoGastos().then(setG).catch(() => setG({ erro: true })); }, []);
  const serie = g?.serie || [];
  const max = Math.max(1, ...serie.map((s) => s.total || 0));
  const lojas = g?.por_loja || [];
  const lmax = Math.max(1, ...lojas.map((s) => s.total || 0));
  // "Em que gastou": remapeia grupos → categorias de exibição (funde, soma, ordena);
  // guarda os grupos-fonte de cada categoria para o drill-down dos produtos.
  const cats = (() => {
    const m = {};
    (g?.por_categoria || []).forEach((c) => { const [lbl, cor] = CAT_INFO[c.grupo] || ['Outros', '#9b8cc4'];
      if (!m[lbl]) m[lbl] = { label: lbl, cor, total: 0, grupos: [] }; m[lbl].total += Number(c.total) || 0; m[lbl].grupos.push(c.grupo); });
    return Object.values(m).filter((c) => c.total > 0).sort((a, b) => b.total - a.total);
  })();
  const cmax = Math.max(1, ...cats.map((c) => c.total));
  return (
    <>
      <Ctop title="Análise de gastos" sub={g?.atual?.mes ? mesCurto(g.atual.mes) : ''} back onBack={back} />
      <div className="scrollarea">
        {g == null ? <p className="empty">…</p> : g.erro ? <p className="empty">Não foi possível carregar.</p> : (
          <>
            <div className="ghero"><div className="gh-l"><div className="k">Gasto em {g.atual?.mes ? mesCurto(g.atual.mes) : 'este mês'}</div><div className="v">{eur(g.atual?.total)}</div></div>
              <div className="gh-r">{g.variacao != null && <span className="gchip">{g.variacao <= 0 ? '▼' : '▲'} {Math.abs(Math.round(g.variacao))}% vs anterior</span>}<span className="gmed">média<br /><b>{eur(g.media)}</b>/mês</span></div></div>
            {serie.length > 0 && <>
              <div className="sec">Últimos meses</div>
              <div className="gbars">{serie.slice(-4).map((s, i, a) => (
                <div className="gcol" key={i}><span className="gv">{Math.round(s.total || 0)}</span>
                  <div className={`gbar ${i === a.length - 1 ? 'on' : ''}`} style={{ '--h': (s.total || 0) / max }} /><b>{mesCurto(s.mes)}</b></div>
              ))}</div>
            </>}
            {cats.length > 0 && <>
              <div className="sec">Em que gastou</div>
              {cats.map((c) => (
                <div className="gstore gcat" key={c.label} onClick={() => go('gastoscat', { label: c.label, grupos: c.grupos, total: c.total, cor: c.cor })}>
                  <span className="gname">{c.label} <span style={{ color: 'var(--ink-3)' }}>›</span></span><span className="gamt">{eur(c.total)}</span>
                  <div className="gtrack"><div className="gfill" style={{ width: `${Math.round(c.total / cmax * 100)}%`, background: c.cor }} /></div></div>
              ))}
            </>}
            {lojas.length > 0 && <>
              <div className="sec">Onde gastou</div>
              {lojas.map((s, i) => (
                <div className="gstore" key={i}><span className="gname">{s.loja || s.mercado}</span><span className="gamt">{eur(s.total)}</span>
                  <div className="gtrack"><div className="gfill" style={{ width: `${Math.round((s.total || 0) / lmax * 100)}%`, background: lojaCor(s.loja || s.mercado)[0] }} /></div></div>
              ))}
            </>}
          </>
        )}
      </div>
    </>
  );
}

/* ── GASTOS · CATEGORIA → TIPOS → PRODUTOS (2 níveis, iguais agregados) ───── */
// tipo = palavra-cabeça do nome, singularizada ("Queijo Minas"→queijo, "Ovos"→ovo)
function tipoDe(nome) {
  const w = normCat(nome).replace(/[^a-z0-9 ]/g, ' ').trim().split(/\s+/)[0] || '';
  return singularizar(w) || w || 'outros';
}
function agruparTipo(prods) {
  const m = {};
  prods.forEach((p) => { const k = tipoDe(p.nome);
    if (!m[k]) m[k] = { tipo: k, total: 0, prods: [], orig: String(p.nome || k).trim().split(/\s+/)[0] || k };
    m[k].total += Number(p.total) || 0; m[k].prods.push(p); });
  return Object.values(m).map((t) => { // rótulo = PALAVRA ORIGINAL (mantém acentos)
    // NÃO gerar plural algoritmicamente (regra do dono 2026-06-15): "Arroz"→"Arrozs",
    // "Pão"→"Pãos" são terríveis. Mostra a palavra como está; a contagem dá o número.
    // (Plurais corretos, se quisermos, via dicionário LLM cacheado — não por regra.)
    return { ...t, label: t.orig.charAt(0).toUpperCase() + t.orig.slice(1) };
  }).sort((a, b) => b.total - a.total);
}
function GastosCat({ go, back, label, grupos, total, cor }) {
  const [prods, setProds] = useState(null);
  const [tipo, setTipo] = useState(null); // null = ver TIPOS · string = ver produtos do tipo
  useVoltarFecha(() => setTipo(null), !!tipo);
  useEffect(() => { gastosCategoria(grupos || []).then((d) => setProds(d.produtos || [])).catch(() => setProds([])); }, [grupos]);
  const tipos = useMemo(() => agruparTipo(prods || []), [prods]);
  const atual = tipos.find((t) => t.tipo === tipo);
  const lista = atual ? atual.prods : null;
  const Linha = (p, i) => (
    <div className="frow" key={p.sku_id || p.nome || i} onClick={() => go('ficha', { ean: p.ean, sku_id: p.sku_id, nome: p.nome })}>
      <span className="fdot" style={{ background: cor || '#9b8cc4' }}>{inicial(p.nome)}</span>
      <div className="fb"><div className="fn">{nomeTalao(p.nome)}</div><div className="fs">{p.n > 1 ? `${p.n}× compras` : '1 compra'}{p.marca ? ` · ${limparMarca(p.marca)}` : ''}</div></div>
      <span className="fp">{eur(p.total)}</span>
    </div>
  );
  return (
    <>
      <Ctop title={atual ? atual.label : (label || 'Categoria')} sub={`${eur(atual ? atual.total : total)} no mês`} back onBack={() => (tipo ? setTipo(null) : back())} />
      <div className="scrollarea">
        {prods == null ? <p className="empty">…</p>
          : lista ? lista.map(Linha)
          : tipos.length === 0 ? <p className="empty">Sem produtos neste mês.</p>
          : tipos.map((t) => (
            t.prods.length === 1 ? Linha(t.prods[0], t.tipo)
              : <div className="frow" key={t.tipo} onClick={() => setTipo(t.tipo)}>
                  <span className="fdot" style={{ background: cor || '#9b8cc4' }}>{inicial(t.label)}</span>
                  <div className="fb"><div className="fn">{t.label}</div><div className="fs">{t.prods.length} produtos</div></div>
                  <span className="fp">{eur(t.total)} ›</span>
                </div>
          ))}
      </div>
    </>
  );
}

/* ── TALÃO com leitura duvidosa: porquê, a foto para comparar e a confirmação ── */
function ConferirTalao({ nota, onFeito }) {
  const d = nota.duvida;
  const [data, setData] = useState(nota.data);
  const [foto, setFoto] = useState(null);
  const [aberta, setAberta] = useState(false);
  const [estado, setEstado] = useState(''); // '' | 'gravar' | 'erro'
  // já descarregada quando se toca: o PDF abre por link, que o iPhone não deixa abrir depois de uma espera
  useEffect(() => {
    if (!d.foto) return undefined;
    let url = null, saiu = false;
    fotoNota(nota.id).then((u) => { if (saiu) URL.revokeObjectURL(u); else { url = u; setFoto(u); } }).catch(() => {});
    return () => { saiu = true; if (url) URL.revokeObjectURL(url); };
  }, [nota.id, d.foto]);
  const motivos = [
    d.soma && t(d.soma.falta > 0 ? 'talao.duvidaFalta' : 'talao.duvidaSobra', { itens: eur(d.soma.itens), total: eur(d.soma.total), dif: eur(Math.abs(d.soma.falta)) }),
    d.total && t('talao.duvidaTotal'), d.linhas.length > 0 && t('talao.duvidaLinhas'), d.data && t('talao.duvidaData'),
  ].filter(Boolean);
  const confirmar = async () => {
    setEstado('gravar');
    const mudou = d.data && data && data !== nota.data;
    try { await confirmarNota(nota.id, mudou ? data : null); if (mudou) refazerCompras(); onFeito(); } catch { setEstado('erro'); }
  };
  return (
    <div className="conf">
      <b>{t('talao.conferir')}</b>
      {(motivos.length ? motivos : [t('talao.duvidaOutra')]).map((m) => <p key={m}>{m}</p>)}
      {d.data && <label className="conf-dia">{t('talao.dia')}<input type="date" value={data || ''} max={new Date().toLocaleDateString('sv-SE')} onChange={(e) => setData(e.target.value)} /></label>}
      <p className="conf-aj">{t('talao.duvidaAjuda')}</p>
      {estado === 'erro' && <p className="conf-erro" role="alert">{t('talao.confirmarFalhou')}</p>}
      <div className="conf-bs">
        <button className="corte-b" disabled={estado === 'gravar' || (d.data && !data)} onClick={confirmar}>{t('talao.estaCerto')}</button>
        {foto && (d.foto === 'pdf' ? <a className="conf-foto" href={foto} target="_blank" rel="noreferrer">{t('talao.abrirPdf')}</a>
          : <button className="conf-foto" aria-expanded={aberta} onClick={() => setAberta((x) => !x)}>{t(aberta ? 'talao.esconderFoto' : 'talao.verFoto')}</button>)}
      </div>
      {aberta && foto && <img src={foto} alt="" />}
    </div>
  );
}

/* ── TALÃO (detalhe) ─────────────────────────────────────────────────────── */
function Recibo({ go, back, id }) {
  const figuras = useVisao() === 'figuras';
  const [d, setD] = useState(null);
  useEffect(() => { detalhesNota(id).then(setD).catch(() => setD({ erro: true })); }, [id]);
  const [feito, setFeito] = useState(false);
  const nota = d?.nota; const duvidosas = nota?.duvida?.linhas || [];
  const itens = agregarItensTalao((d?.itens || []).map((x) => (duvidosas.includes(x.id) ? { ...x, duvidoso: true } : x)), { separar: !!nota?.duvida });
  // figuras: seções (cores) juntas, como na Lista; leitura duvidosa fica na ordem do papel, para comparar
  const comSecao = figuras ? itens.map((p) => ({ ...p, grupo: grupoNaLista(p.produto, p.grupo && p.grupo !== 'outros' ? p.grupo : undefined) })) : itens;
  const mostrados = figuras && !nota?.duvida ? agruparSec(comSecao).flatMap((g) => g.itens) : comSecao;
  // aberto ainda em acabamento: os nomes dos produtos vão chegando → atualiza até terminar
  const aConcluir = !!nota?.a_concluir;
  useEffect(() => {
    if (!aConcluir) return undefined;
    const t = setInterval(() => { detalhesNota(id).then(setD).catch(() => {}); }, 2000);
    return () => clearInterval(t);
  }, [aConcluir, id]);
  return (
    <>
      <Ctop title="Talão" back onBack={back} />
      <div className="scrollarea">
        {d == null ? <p className="empty">…</p> : d.erro ? <p className="empty">Não foi possível carregar.</p> : (
          <>
            <div className="rec-band"><LojaLogo nome={nota?.loja || nota?.mercado} size={46} />
              <div><div style={{ font: '800 16px var(--disp)', color: 'var(--ink)' }}>{nota?.loja || nota?.mercado || 'Compra'}</div><div style={{ font: '600 12.5px var(--font)', color: 'var(--ink-2)' }}>{dataCurta(nota?.data)} · {d.itens.length} {d.itens.length === 1 ? 'item' : 'itens'}</div></div>
              <span className="rec-tot">{eur(nota?.total)}</span></div>
            {aConcluir && <p className="empty" style={{ padding: '10px 0' }}>{t('talao.aConcluir')}</p>}
            {nota?.duvida && <ConferirTalao nota={nota} onFeito={() => { setFeito(true); detalhesNota(id).then(setD).catch(() => {}); }} />}
            {feito && !nota?.duvida && <p className="conf-ok" role="status">{t('talao.confirmado')}</p>}
            <div className={figuras ? 'fqs rec' : undefined}>{mostrados.map((p, i) => {
              const qtd = Number(p.quantidade) || 1; const linha = Number(p.preco) || 0; const unit = qtd ? linha / qtd : linha;
              const marca = limparMarca(p.marca); const peso = p.peso_kg ? fmtMedida(p.peso_kg, 'kg') : null, fmt = peso || formatoProduto(p);
              const sub = [fmt, p.unit == null ? p.valores.map(eur).join(' + ') : qtd !== 1 ? `${qtd} × ${eur(unit)}` : null].filter(Boolean).join(' · ');
              // identificado = tem EAN (mesmo sem nutrição) OU é fresco OU já tem ficha;
              // só pede câmara quem NÃO tem EAN e não é fresco (ex.: "PEITO FAMILIAR").
              const temFicha = !!p.ean || !!p.tem_dados || !!p.ficha_da_compra || p.tipo_alimento === 'fresco';
              const abrir = () => go('ficha', { ean: p.ean, sku_id: p.sku_id, item_id: !p.ean && p.ficha_da_compra ? p.id : undefined, nome: p.produto });
              const identificar = () => go('scanner', { somente: ['codigo', 'produto'], itemId: p.id, nomeItem: p.produto }); // identifica a linha do talão (liga o EAN)
              if (figuras) {
                const inteiro = p.nome_casa || p.produto, nome = nomeCurto(inteiro), desc = Number(p.desconto_direto) || 0;
                return (
                  <div className={`fq ${p.duvidoso ? 'duv' : ''}`} key={i} style={{ background: corDaSecao(p.grupo) }}>
                    <button className="fq-a" onClick={() => (temFicha ? abrir() : identificar())}>
                      <Desenho nome={nomeTalao(inteiro)} grupo={p.grupo} /><b className={longa(nome)}>{rotulo(nome)}</b>
                      {peso && <small>{peso}</small>}
                      <small className={linha === 0 || desc > 0 || p.is_clearance ? 'promo so' : ''}>{linha === 0 ? t('talao.gratis') : eur(linha)}{linha > 0 && desc > 0 && <s>{eur(linha + desc)}</s>}</small>
                    </button>
                    {qtd !== 1 && <span className="fq-q">{String(Math.round(qtd * 1000) / 1000).replace('.', ',')}×</span>}
                    {!temFicha && <button className="fq-d" aria-label={t('talao.identificar', { nome })} onClick={identificar}><Ico name="camera" size={18} stroke={2.2} color="#fff" /></button>}
                  </div>
                );
              }
              return (
                <div className={`rec-item ${p.duvidoso ? 'duv' : ''}`} key={i} onClick={() => (temFicha ? abrir() : identificar())}>
                  <span className="ri-nm">
                    {nomeTalao(p.produto)}{marca && <em className="ri-marca">{marca}</em>}
                    {sub && <small className="ri-sub">{sub}</small>}
                    {(linha === 0 || p.desconto_direto > 0 || p.is_clearance) && (
                      <span className="ri-pills">
                        {linha === 0 ? <span className="pill free">grátis</span>
                          : p.desconto_direto > 0 ? <span className="pill desc">−{eur(p.desconto_direto)}</span>
                            : <span className="pill desc">promoção</span>}
                      </span>
                    )}
                  </span>
                  {!temFicha && <button className="ri-cam" title="Identificar produto" onClick={(e) => { e.stopPropagation(); identificar(); }}><Ico name="camera" size={17} stroke={2} color="#3f7a3f" /></button>}
                  <span className="ri-p">{eur(linha)}</span>
                </div>
              );
            })}</div>
            {Number(nota?.desconto_global) > 0 && (
              <div className="rec-item" style={{ cursor: 'default', marginTop: figuras ? 9 : 0 }}>
                <span className="ri-nm">{t('talao.descontoCompra')}<small className="ri-sub">{t('talao.descontoCompraSub')}</small></span>
                <span className="ri-p">−{eur(Number(nota.desconto_global))}</span>
              </div>
            )}
          </>
        )}
      </div>
    </>
  );
}

/* ── EDITOR DE PERFIL DE SAÚDE ───────────────────────────────────────────── */
// Características em pílulas por grupo, 3 abas (Ativas/Desativadas/Adicionar), vários membros.
// As ATIVAS vão para o resumo (o que a avaliação lê); as inativas ficam guardadas. Catálogo
// genérico alimenta "Adicionar". Toggle/add são estado local; só "Guardar" persiste.
function PerfilSaude({ back }) {
  const [perfis, setPerfis] = useState(null);
  const [curId, setCurId] = useState(null);
  const gravarRef = useRef(null);
  const [folha, setFolha] = useState(null);      // null | add | notas | corpo | importar
  const [corpo, setCorpo] = useState({});        // demografia: idade, sexo, peso, altura
  const [screen, setScreen] = useState('edit');  // edit | novo
  const [estado, setEstado] = useState({});      // { key: { ativas:[], inativas:[] } }
  const [notas, setNotas] = useState('');        // texto livre (o que não cabe em pílula)
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState('');
  const [nv, setNv] = useState({ nome: '', email: '', idade: '', sexo: '', peso: '', altura: '' });
  const [imp, setImp] = useState(''); const [impBusy, setImpBusy] = useState(false);

  const carregar = useCallback(() => listarPerfis().then((ps) => { setPerfis(ps || []); return ps || []; }).catch(() => { setPerfis([]); return []; }), []);
  const corId = useMemo(() => { const m = new Map(); [...(perfis || [])].sort((a, b) => a.id - b.id).forEach((p, i) => m.set(p.id, MEMBRO_CORES[i % MEMBRO_CORES.length])); return m; }, [perfis]);

  function estadoDe(p) {
    const ina = p?.saude_estado?.inativas || {};
    const e = {};
    for (const g of GRUPOS_SAUDE) {
      const at = Array.isArray(p?.resumo?.[g.campo]) ? p.resumo[g.campo].filter((s) => typeof s === 'string' && s.trim()) : [];
      e[g.key] = { ativas: [...new Set(at)], inativas: [...new Set((ina[g.key] || []).filter((s) => typeof s === 'string' && s.trim()))] };
    }
    return e;
  }
  const selecionar = useCallback((p) => {
    gravarRef.current?.();
    setCurId(p.id); setEstado(estadoDe(p)); setNotas(typeof p.resumo?.notas === 'string' ? p.resumo.notas : ''); setCorpo(p.saude_estado?.demografia || {}); setScreen('edit'); setMsg('');
    if (!p.ativo) { setPerfis((ps) => (ps || []).map((x) => ({ ...x, ativo: x.id === p.id }))); ativarPerfil(p.id).catch(() => {}); }
  }, []);
  useEffect(() => { carregar().then((ps) => { const a = ps.find((p) => p.ativo) || ps[0]; if (a) selecionar(a); else setScreen('novo'); }); }, [carregar, selecionar]);

  const catalogoDe = (key) => {
    const e = estado[key] || { ativas: [], inativas: [] };
    const usados = new Set([...e.ativas, ...e.inativas].map((s) => s.toLowerCase()));
    return (CATALOGO_SAUDE[key] || []).filter((s) => !usados.has(s.toLowerCase()));
  };
  // GRAVA SOZINHO (2026-12-23; antes, sair sem tocar em "Guardar perfil" perdia tudo): pouco depois da última mudança, e já ao trocar
  // de pessoa, sair da tela ou do app. Um pedido de cada vez, para o último valer.
  const porGravar = useRef(null), relogio = useRef(null), emFila = useRef(Promise.resolve());
  const gravarJa = useCallback(() => {
    clearTimeout(relogio.current);
    const g = porGravar.current; if (!g) return emFila.current;
    porGravar.current = null; setMsg('gravando');
    emFila.current = emFila.current.then(() => salvarSaude(g.id, g.dados)).then(() => { if (!porGravar.current) setMsg('gravado'); })
      .catch(() => { if (!porGravar.current) porGravar.current = g; setMsg('falhou'); });
    return emFila.current;
  }, []);
  useEffect(() => {
    const aoEsconder = () => { if (document.visibilityState === 'hidden') gravarJa(); };
    document.addEventListener('visibilitychange', aoEsconder);
    return () => { document.removeEventListener('visibilitychange', aoEsconder); gravarJa(); };
  }, [gravarJa]);
  const mudou = (e, txt, demografia = corpo) => {
    const lado = (l) => Object.fromEntries(GRUPOS_SAUDE.map((g) => [g.key, e[g.key]?.[l] || []]));
    const dados = { ativas: lado('ativas'), inativas: lado('inativas'), notas: txt, demografia };
    // a cópia local acompanha: trocar de pessoa e voltar mostra o que acabou de mudar
    setPerfis((ps) => (ps || []).map((p) => (p.id !== curId ? p : { ...p, saude_estado: { ...p.saude_estado, inativas: dados.inativas, demografia },
      resumo: { ...p.resumo, notas: txt, ...Object.fromEntries(GRUPOS_SAUDE.map((g) => [g.campo, dados.ativas[g.key]])) } })));
    porGravar.current = { id: curId, dados };
    clearTimeout(relogio.current); relogio.current = setTimeout(gravarJa, 900);
  };
  const mut = (fn) => {
    const n = {}; for (const k of Object.keys(estado)) n[k] = { ativas: [...estado[k].ativas], inativas: [...estado[k].inativas] };
    fn(n); setEstado(n); mudou(n, notas);
  };
  gravarRef.current = gravarJa;
  const escreverNotas = (txt) => { setNotas(txt); mudou(estado, txt); };
  const escreverCorpo = (campo, v) => { const d = { ...corpo, [campo]: v }; setCorpo(d); mudou(estado, notas, d); };
  useVoltarFecha(() => setScreen('edit'), screen === 'novo' && !!perfis?.length);
  const desativar = (key, s) => mut((n) => { n[key].ativas = n[key].ativas.filter((x) => x !== s); if (!n[key].inativas.includes(s)) n[key].inativas.push(s); });
  const reativar = (key, s) => mut((n) => { n[key].inativas = n[key].inativas.filter((x) => x !== s); if (!n[key].ativas.includes(s)) n[key].ativas.push(s); });
  const adicionar = (key, s) => mut((n) => { if (!n[key].ativas.includes(s)) n[key].ativas.push(s); });

  // IMPORTAR DE TEXTO: cola o perfil gerado pelo assistente → o LLM extrai as características em
  // pílulas + demografia + notas, SOBRESCREVENDO o que cá está (ação explícita). Re-popula o editor.
  async function importar() {
    if (!membro || impBusy || !imp.trim()) return; setImpBusy(true);
    await gravarJa(); setMsg('');
    try {
      await carregarPerfil({ nome: membro.nome, texto: imp.trim() });
      const ps = await carregar();
      const m = ps.find((p) => p.id === curId) || ps.find((p) => p.nome === membro.nome);
      if (m) selecionar(m);
      setImp(''); setFolha(null); setMsg('Perfil importado do texto.');
    } catch { setMsg('Falha ao importar.'); } finally { setImpBusy(false); }
  }
  async function criar() {
    const nome = nv.nome.trim(); if (!nome || saving) return; setSaving(true); setMsg('');
    const demografia = { email: nv.email, idade: nv.idade, sexo: nv.sexo, peso: nv.peso, altura: nv.altura };
    try {
      const r = await carregarPerfil({ nome, demografia });
      const ps = await carregar();
      const novo = ps.find((p) => p.id === r.id) || ps.find((p) => p.nome.toLowerCase() === nome.toLowerCase());
      setNv({ nome: '', email: '', idade: '', sexo: '', peso: '', altura: '' });
      if (novo) selecionar(novo);
    } catch { setMsg('Falha ao criar o membro.'); } finally { setSaving(false); }
  }

  const membro = (perfis || []).find((p) => p.id === curId) || null;

  if (screen === 'novo') {
    const ini = (nv.nome.trim()[0] || '?').toUpperCase();
    return (
      <>
        <Ctop title={t('saude.novaPessoa')} back onBack={() => (perfis?.length ? setScreen('edit') : back())} />
        <div className="psw">
          <div className="form">
            <div className="av-pick"><div className="av-big">{ini}</div><div className="av-hint">A inicial vem do nome</div></div>
            <div className="fld"><label>Nome</label><input placeholder="Ex.: Maria Sousa" value={nv.nome} onChange={(e) => setNv({ ...nv, nome: e.target.value })} maxLength={80} /></div>
            <div className="fld"><label>Email</label><input type="email" placeholder="nome@email.com" value={nv.email} onChange={(e) => setNv({ ...nv, email: e.target.value })} /></div>
            <CamposCorpo v={nv} set={(k, x) => setNv({ ...nv, [k]: x })} />
            <p style={{ font: '600 12px/1.5 var(--font)', color: 'var(--ink-2)', margin: '4px 4px 0' }}>A seguir você escolhe o que importa para a saúde desta pessoa.</p>
            {msg && <div style={{ font: '600 12.5px var(--font)', color: 'var(--coral)', margin: '8px 4px 0' }}>{msg}</div>}
          </div>
          <div className="pssave"><button className="cbtn cbtn-leaf" disabled={saving || !nv.nome.trim()} onClick={criar}>{saving ? '…' : 'Criar perfil'}</button></div>
        </div>
      </>
    );
  }

  if (!membro) return <><Ctop title={t('mais.saude')} back onBack={back} /><p className="empty">…</p></>;
  const abrir = (qual) => () => setFolha(qual);
  const fechar = () => setFolha(null);
  const comAtivas = GRUPOS_SAUDE.filter((g) => estado[g.key]?.ativas.length);
  const LINHAS = [['notas', 'list', t('saude.notas'), notas.trim() || t('saude.nenhuma')],
    ['corpo', 'user', t('saude.corpo'), [corpo.idade && `${corpo.idade} anos`, corpo.peso && `${corpo.peso} kg`].filter(Boolean).join(' · ')],
    ['importar', 'upload', t('saude.importar'), '']];
  return (
    <>
      <Ctop title={t('mais.saude')} back onBack={back} />
      <div className="scrollarea ps">
        <div className="ps-quem">
          {(perfis || []).map((p) => (
            <button className={p.id === curId ? 'on' : ''} key={p.id} aria-pressed={p.id === curId} onClick={() => selecionar(p)}>
              <span style={{ background: corId.get(p.id) }}>{inicial(p.nome)}</span>{p.nome}
            </button>
          ))}
          <button className="ad" aria-label={t('saude.novaPessoa')} onClick={() => { setNv({ nome: '', email: '', idade: '', sexo: '', peso: '', altura: '' }); setScreen('novo'); }}><Ico name="plus" size={20} stroke={2.4} /></button>
        </div>
        {!comAtivas.length && <p className="dica">{t('saude.vazio')}<small>{t('saude.vazioSub')}</small></p>}
        {comAtivas.map((g) => <GrupoSaude key={g.key} g={g} lista={estado[g.key].ativas} onTocar={desativar} />)}
        <button className="cbtn cbtn-leaf ps-mais" onClick={abrir('add')}><Ico name="plus" size={19} stroke={2.6} color="#fff" /> {t('saude.adicionar')}</button>
        <div className="mlinhas ps-linhas">
          {LINHAS.map(([k, ic, nome, valor]) => (
            <button key={k} onClick={abrir(k)}><Ico name={ic} size={21} stroke={2} color="var(--leaf-d)" /><b>{nome}</b><span>{valor}</span><i><Ico name="chevron" size={16} stroke={2.4} /></i></button>
          ))}
        </div>
      </div>
      {msg && <div className={`ps-estado ${msg === 'falhou' ? 'mau' : ''}`} role="status">
        {msg === 'falhou' ? <button onClick={gravarJa}>{t('saude.falhou')}</button> : ['gravando', 'gravado'].includes(msg) ? t(`saude.${msg}`) : msg}
      </div>}
      {folha === 'add' && <AdicionarSaude estado={estado} catalogoDe={catalogoDe} onFechar={fechar}
        onTocar={(key, s) => (estado[key]?.inativas.includes(s) ? reativar : adicionar)(key, s)} />}
      {folha === 'notas' && <Folha titulo={t('saude.notas')} onFechar={fechar}>
        <textarea className="ps-txt" value={notas} onChange={(e) => escreverNotas(e.target.value)} maxLength={4000} placeholder={t('saude.notasEx')} />
        <p className="ps-dica">{t('saude.notasSub')}</p>
      </Folha>}
      {folha === 'corpo' && <Folha titulo={t('saude.corpo')} onFechar={fechar}><div className="psw"><CamposCorpo v={corpo} set={escreverCorpo} /></div></Folha>}
      {folha === 'importar' && <Folha titulo={t('saude.importar')} onFechar={fechar}>
        <textarea className="ps-txt" value={imp} onChange={(e) => setImp(e.target.value)} placeholder={t('saude.importarEx')} />
        <p className="ps-dica">{t('saude.importarSub')}</p>
        <button className="cbtn cbtn-leaf ps-mais" disabled={impBusy || !imp.trim()} onClick={importar}>{impBusy ? t('saude.importando') : t('saude.importarBt')}</button>
      </Folha>}
    </>
  );
}

// Painel que sobe de baixo, com título e fechar (o voltar do celular também o fecha).
function Folha({ titulo, onFechar, alta, children }) {
  useVoltarFecha(onFechar);
  return (
    <div className="sheet-bg" onClick={onFechar}>
      <div className={`sheet folha ${alta ? 'alta' : ''}`} role="dialog" aria-label={titulo} onClick={(e) => e.stopPropagation()}>
        <div className="sheet-h"><b>{titulo}</b><button className="sheet-x" aria-label={t('comum.fechar')} onClick={onFechar}><Ico name="close" size={18} /></button></div>
        <div className="folha-c">{children}</div>
      </div>
    </div>
  );
}
// Um grupo de características: na tela, tocar tira (×); em "Adicionar", tocar põe (+).
function GrupoSaude({ g, lista, mais, onTocar }) {
  return (
    <div className="ng" style={{ '--gc': g.c, '--gs': g.s, '--gd': g.d }}>
      <h4>{g.t}</h4>
      <div className="nps">{lista.map((s) => (
        <button className={`np ${mais ? 'mais' : ''}`} key={s} aria-label={t(mais ? 'saude.por' : 'saude.tirar', { nome: s })} onClick={() => onTocar(g.key, s)}>
          {s}<Ico name={mais ? 'plus' : 'close'} size={14} stroke={2.7} />
        </button>
      ))}</div>
    </div>
  );
}
// As que a pessoa já usou (desativadas) aparecem primeiro em cada grupo.
function AdicionarSaude({ estado, catalogoDe, onTocar, onFechar }) {
  const [q, setQ] = useState('');
  const chave = (s) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  const grupos = GRUPOS_SAUDE.map((g) => [g, [...(estado[g.key]?.inativas || []), ...catalogoDe(g.key)].filter((s) => chave(`${g.t} ${s}`).includes(chave(q.trim())))]).filter(([, l]) => l.length);
  return (
    <Folha titulo={t('saude.adicionar')} onFechar={onFechar} alta>
      <label className="ps-busca"><Ico name="search" size={19} stroke={2.2} color="var(--leaf-d)" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('saude.buscar')} aria-label={t('saude.buscar')} /></label>
      {grupos.map(([g, l]) => <GrupoSaude key={g.key} g={g} lista={l} mais onTocar={onTocar} />)}
      {!grupos.length && <p className="dica">{t('saude.semResultado')}<small>{t('saude.semResultadoSub')}</small></p>}
    </Folha>
  );
}
function CamposCorpo({ v, set }) {
  const campo = (k, nome, un, modo = 'numeric') => <div className="fld"><label htmlFor={`ps-${k}`}>{nome}</label><div className="suffix"><input id={`ps-${k}`} inputMode={modo} placeholder="0" value={v[k] || ''} onChange={(e) => set(k, e.target.value)} /><span className="u">{un}</span></div></div>;
  return (
    <>
      <div className="frow2">
        {campo('idade', 'Idade', 'anos')}
        <div className="fld"><label>Sexo</label><div className="segsex">{['Feminino', 'Masculino', 'Outro'].map((s) => <button key={s} className={v.sexo === s ? 'on' : ''} onClick={() => set('sexo', s)}>{s === 'Feminino' ? 'F' : s === 'Masculino' ? 'M' : 'Outro'}</button>)}</div></div>
      </div>
      <div className="frow2">{campo('peso', 'Peso', 'kg', 'decimal')}{campo('altura', 'Altura', 'cm')}</div>
    </>
  );
}

/* ── RECEITAS (estático por enquanto) ────────────────────────────────────── */
// FOTO real (stock) que combina com o prato: busca por palavras-chave (LoremFlickr, sem chave).
// `lock` torna a imagem estável por receita. Fallback ao gradiente se a imagem falhar (onError).
const fotoReceita = (rec) => {
  if (rec.foto_url) return rec.foto_url; // Pexels (server-side) quando há chave; senão fallback keyless abaixo
  const q = String(rec.foto || rec.nome || 'food').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9 ]/g, ' ').trim().split(/\s+/).filter((w) => w.length > 2).slice(0, 4).join(',');
  const seed = Math.abs([...String(rec.nome || 'x')].reduce((a, c) => ((a * 31 + c.charCodeAt(0)) | 0), 7)) % 100000;
  return `https://loremflickr.com/600/360/${encodeURIComponent(q || 'food')},food?lock=${seed}`;
};
// PRÉ-AQUECIMENTO: começa a buscar o 1.º lote antes de o utilizador abrir Receitas (chamado no Shell),
// para que a tela já abra com cartas prontas. A promessa fica guardada e é consumida pelo deck.
let _recPrime = null;
let _linkPartilhado = null; // link de receita partilhado (Android share) → auto-importa ao abrir Receitas
// RESERVA LOCAL no telefone: guarda o baralho restante (não consumido) + sempre as 2 últimas recebidas
// como semente garantida → a tela abre INSTANTÂNEA com estas e atualiza/estende em fundo.
const REC_LS = 'bb_receitas_cache_v1';
function lerRecCache() {
  try {
    const c = JSON.parse(localStorage.getItem(REC_LS) || 'null');
    if (!c || !Array.isArray(c.deck) || !c.deck.length) return null;
    if (c.ts && Date.now() - c.ts > 7 * 864e5) return null; // descarta cache com +7 dias
    return c;
  } catch { return null; }
}
function gravarRecCache(restante, ultimas, vistosSet) {
  try {
    const seen = new Set(); const deck = [];
    for (const r of [...(restante || []), ...(ultimas || [])]) { if (r && r.nome && !seen.has(r.nome)) { seen.add(r.nome); deck.push(r); if (deck.length >= 30) break; } }
    if (deck.length) localStorage.setItem(REC_LS, JSON.stringify({ deck, vistos: [...(vistosSet || [])].slice(-120), ts: Date.now() }));
  } catch { /* sem localStorage (modo privado) — sem reserva, segue normal */ }
}
// pré-aquece o 1.º lote SÓ quando NÃO há reserva local (com reserva, a tela já abre instantânea)
function primeReceitas() { if (_recPrime || lerRecCache()) return; _recPrime = sugerirReceitas().catch(() => null); }
function takePrime() { const p = _recPrime; _recPrime = null; return p; }
// Classificação das GUARDADAS por ingrediente principal (ícone/emoji + carrossel por categoria).
const REC_CATS = [ // padrões SEM acento (txt é normalizado sem diacríticos)
  { id: 'massa', label: 'Massas', emoji: '🍝', re: /massa|macarr|espaguet|esparguet|penne|fusilli|talharim|tagliat|lasanha|nhoque|gnocch|noodl|aletria|paccheri|rigat|ravioli|farfalle|spaghetti/ },
  { id: 'frango', label: 'Frango', emoji: '🍗', re: /frango|galinha|peito de ave|coxa de|sobrecoxa|peru/ },
  { id: 'carne', label: 'Carne', emoji: '🥩', re: /carne|bife|boi|vaca|vitela|porco|costel|moid|almond|hamburg|picanha|alcatra|lombo|lingui|salsich/ },
  { id: 'peixe', label: 'Peixe', emoji: '🐟', re: /peixe|atum|sardinh|cavala|bacalhau|salmao|camarao|marisco|polvo|lula|tilapia|merluza|pescada|file de p/ },
  { id: 'arroz', label: 'Arroz', emoji: '🍚', re: /arroz|risoto|risotto/ },
  { id: 'sopa', label: 'Sopas', emoji: '🍲', re: /sopa|caldo|canja|creme de (?!leite)/ },
  { id: 'salada', label: 'Saladas', emoji: '🥗', re: /salada|legumes|vegetais|verduras|salteado de/ },
  { id: 'ovos', label: 'Ovos', emoji: '🍳', re: /\bovo|omelet|fritada|mexid|quiche|fritata/ },
  { id: 'doce', label: 'Doces', emoji: '🍰', re: /bolo|doce|sobremesa|chocolate|pudim|mousse|torta|biscoito|bolach|panqueca|crepe|brigad|tapioca doce/ },
];
const REC_CAT_OUTROS = { id: 'outros', label: 'Outros', emoji: '🍽️' };
function catReceita(rec) {
  const txt = `${rec.nome || ''} ${(rec.usa || []).join(' ')}`.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  for (const c of REC_CATS) if (c.re.test(txt)) return c.id;
  return 'outros';
}
// ícones de categoria — set único mono-linha (do handoff), viewBox recortado p/ a arte encher o quadro
const CAT_SVG = {
  massa: '<path d="M4 11.5h16a8 8 0 0 1-16 0z"/><path d="M8.4 10.2c-1-1.6.4-3.1 1.6-2.3"/><path d="M12 10.2c-1-1.9.6-3.5 1.9-2.5"/><path d="M15.2 10.2c-.8-1.4.4-2.7 1.4-2"/>',
  frango: '<path d="M15.7 8.3a4.2 4.2 0 1 0-6 4.4l-3.4 3.4a2.4 2.4 0 1 0 .8 4 2.4 2.4 0 0 0 4-.8l3.4-3.4a4.2 4.2 0 0 0 1.2-7.6z"/>',
  carne: '<path d="M5 10c0-3 3.2-4.6 7-4.6s7 1.6 7 4.6c0 4.2-3.2 8.2-7 8.2S5 14.2 5 10z"/><path d="M8.8 9.6c2 1.3 4.4 1.3 6.4 0"/>',
  peixe: '<path d="M3.5 12c2.6-3.7 8.4-3.7 11 0-2.6 3.7-8.4 3.7-11 0z"/><path d="M14.5 12l5-3.2v6.4z"/><circle cx="7.4" cy="10.7" r=".8" fill="currentColor" stroke="none"/>',
  arroz: '<path d="M5 13.5h10a5 5 0 0 1-10 0z"/><path d="M11.5 12.8l7.5-5.3M12.7 14l7-4.6"/>',
  sopa: '<path d="M4.5 12.5h15a7.5 7.5 0 0 1-15 0z"/><path d="M9 8c-.7-1 .3-2 .9-1.4M12 8c-.7-1 .3-2 .9-1.4M15 8c-.7-1 .3-2 .9-1.4"/>',
  salada: '<path d="M3.6 13.5h16.8a8.4 8.4 0 0 1-16.8 0z"/><path d="M7.8 13c-2-2-1-5.2 1.6-4.8"/><path d="M12 13c-.4-3.4 2-5.4 4.4-4.2"/><path d="M10.6 13c-.3-2.2.8-3.8 2.2-3.6"/>',
  ovos: '<path d="M8.6 6.8c2.7-1.5 6-.2 6.5 2.4.3 1.4-.3 2.1.6 3.3.9 1.3.1 3.2-1.5 3.5-1.2.2-1.8-.6-3.1-.4-1.6.3-2.7 1-4 .2-1.6-.9-1.6-3-1.1-4.3.3-1 .1-1.7-.2-2.6-.4-1.4.5-2.8 2.3-3.5z"/><circle cx="11" cy="11" r="2.4"/>',
  doce: '<path d="M6 11.2h12l-1.1 7.1a1 1 0 0 1-1 .85H8.1a1 1 0 0 1-1-.85z"/><path d="M6 11.2a6 6 0 0 1 12 0z"/><path d="M12 5.2v2"/>',
  outros: '<circle cx="12" cy="12" r="7.5"/><circle cx="12" cy="12" r="3.8"/>',
};
const CatIco = ({ id }) => (
  <svg viewBox="3.4 3.4 17.5 17.5" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round"
    style={{ display: 'block', width: '100%', height: '100%' }} dangerouslySetInnerHTML={{ __html: CAT_SVG[id] || CAT_SVG.outros }} />
);
// swipe VERTICAL para as receitas: ↑ = gostei (👍), ↓ = passar (👎).
function useSwipeVert(onUp, onDown) {
  const [dy, setDy] = useState(0);
  const g = useRef({ x0: 0, y0: 0, vert: false, mov: false, dy: 0 });
  const onTouchStart = (e) => { const t = e.touches[0]; g.current = { x0: t.clientX, y0: t.clientY, vert: false, mov: true, dy: 0 }; };
  const onTouchMove = (e) => {
    const r = g.current; if (!r.mov) return;
    const t = e.touches[0]; const dX = t.clientX - r.x0; const dY = t.clientY - r.y0;
    if (!r.vert && Math.abs(dY) > Math.abs(dX) + 6) r.vert = true;
    if (r.vert) { r.dy = dY; setDy(dY); }
  };
  const onTouchEnd = () => { const r = g.current; r.mov = false; if (r.vert && r.dy < -80) onUp(); else if (r.vert && r.dy > 80) onDown(); setDy(0); };
  return { dy, touch: { onTouchStart, onTouchMove, onTouchEnd } };
}
function ReceitaCard({ rec, onVoto, onVer, acao }) {
  const usa = rec.usa || [], falta = rec.falta || [];
  const total = usa.length + falta.length, have = usa.length;
  const pct = total ? Math.round((have / total) * 100) : 0;
  const catId = catReceita(rec);
  const catLabel = ([...REC_CATS, REC_CAT_OUTROS].find((c) => c.id === catId) || {}).label || 'Receita';
  const mt = falta.length === 0 ? { b: 'Tem tudo!', s: 'pode fazer agora' }
    : falta.length === 1 ? { b: 'Quase lá', s: 'falta 1 ingrediente' }
    : { b: 'Dá pra fazer', s: `falta ${falta.length} ingredientes` };
  return (
    <div className={`rec-card${acao ? ` acted ${acao}` : ''}`}>
      <div className="rphoto">
        <span className="rec-hero-ic"><Ico name="recipe" size={50} stroke={1.6} color="#3f7a3f" /></span>
        <img className="rec-img" src={fotoReceita(rec)} alt="" loading="lazy" onError={(e) => { e.currentTarget.style.display = 'none'; }} />
        <div className="rphoto-scrim" />
        <div className="ptop">
          {total > 0 ? (
            <div className="match">
              <span className="ring" style={{ background: `conic-gradient(var(--leaf-d) 0 ${pct}%, #dfe6da ${pct}% 100%)` }}><i>{have}/{total}</i></span>
              <span className="mt"><b>{mt.b}</b><span>{mt.s}</span></span>
            </div>
          ) : <span />}
          <div className="ptags">
            {rec.tempo && <span className="pchip"><Ico name="clock" size={13} stroke={1.9} />{rec.tempo}</span>}
            {rec.dificuldade && <span className="pchip"><Ico name="flame" size={13} stroke={1.9} />{rec.dificuldade}</span>}
          </div>
        </div>
        {acao && <span className={`rec-acao ${acao}`}>{acao === 'up' ? 'Salvo ✓' : 'Passado'}</span>}
      </div>
      <div className="rbody">
        <div className="rcat">{catLabel}{rec.refeicao ? ` · ${rec.refeicao}` : ''}</div>
        <div className="rtitle">{rec.nome}</div>
        {rec.desc && <div className="rdesc">{rec.desc}</div>}
        {total > 0 && (
          <div className="inged">
            <div className="ingl">Ingredientes · <b>você tem {have} de {total}</b></div>
            <div className="chips">
              {usa.slice(0, 8).map((x, k) => <span className="ing have" key={`h${k}`}><Ico name="check" size={12} stroke={3} />{x}</span>)}
              {falta.slice(0, 4).map((x, k) => <span className="ing miss" key={`m${k}`}><Ico name="plus" size={12} stroke={3} />{x}</span>)}
            </div>
          </div>
        )}
      </div>
      <div className="actions">
        <button className={`act pass${acao === 'down' ? ' on' : ''}`} title="Passar" onClick={() => onVoto(rec, -1)}><Ico name="close" size={24} stroke={1.9} /></button>
        <button className="act view" title="Ver receita (em breve)" onClick={() => onVer && onVer(rec)}><Ico name="eye" size={27} stroke={1.8} /></button>
        <button className="act like" title={acao === 'up' ? 'Salvo' : 'Salvar'} onClick={() => onVoto(rec, 1)}><Ico name={acao === 'up' ? 'check' : 'heart'} size={24} stroke={acao === 'up' ? 2.6 : 1.6} fill={acao === 'up' ? 'none' : '#fff'} color="#fff" /></button>
      </div>
    </div>
  );
}
// Linha de receita "Da web" — abre ao tocar; apaga com swipe (sem botão ✕).
function LinhaWeb({ r, onAbrir, onRemover }) {
  const { dx, g, touch } = useSwipeDelete(() => onRemover(r));
  return (
    <div className="swrow">
      <div className="swrow-bg"><Ico name="close" size={18} /></div>
      <div className="rec-saved" role="button" style={{ transform: `translateX(${dx}px)`, transition: dx ? 'none' : 'transform .18s' }} {...touch}
        onClick={() => { if (g.current.horiz) return; onAbrir(r); }}>
        {r.foto ? <img className="rec-saved-img" src={r.foto} alt="" loading="lazy" onError={(e) => { e.currentTarget.style.visibility = 'hidden'; }} /> : <span className="rec-saved-img web-noimg"><Ico name="recipe" size={26} stroke={1.7} color="#3f7a3f" /></span>}
        <div className="rec-saved-b"><div className="rec-saved-n">{r.nome || r.site_nome || r.fonte}</div><div className="rec-saved-u">{r.site_nome || r.fonte}{r.ingredientes?.length ? ` · ${r.ingredientes.length} ingredientes` : ''}</div></div>
      </div>
    </div>
  );
}
function Receitas({ back }) {
  const [aba, setAba] = useState('sugestoes');
  const [deck, setDeck] = useState(null);   // lista de sugestões (carrossel horizontal)
  const [acoes, setAcoes] = useState({});   // nome → 'up' (salvo) | 'down' (passado)
  const [poucos, setPoucos] = useState(false);
  const [guardadas, setGuardadas] = useState(null);
  const [catSel, setCatSel] = useState(null); // categoria (ingrediente principal) escolhida nas Guardadas
  const [busca, setBusca] = useState('');      // busca nas Guardadas (nome/ingredientes)
  const [importadas, setImportadas] = useState(null); // receitas da web (aba "Da web")
  const [webSel, setWebSel] = useState(null);
  useVoltarFecha(() => setWebSel(null), !!webSel);
  const [linkInput, setLinkInput] = useState('');
  const [importando, setImportando] = useState(false);
  const [importErro, setImportErro] = useState('');
  const vistos = useRef(new Set());         // nomes já mostrados → não repetir
  const semMais = useRef(false);
  const aCarregar = useRef(false);
  const nGostei = guardadas ? guardadas.length : 0;
  const buscarMais = useCallback(() => {
    if (aCarregar.current || semMais.current) return;
    aCarregar.current = true;
    const primed = vistos.current.size === 0 ? takePrime() : null; // 1.º lote: usa o pré-aquecido se houver
    (primed || sugerirReceitas([...vistos.current].slice(-60))).then((d) => {
      aCarregar.current = false;
      if (!d) { if (primed) buscarMais(); return; } // prime falhou → busca normal já
      if (d.poucos) { setPoucos(true); setDeck((c) => c || []); return; }
      const novas = (d.receitas || []).filter((r) => !vistos.current.has(r.nome));
      novas.forEach((r) => vistos.current.add(r.nome));
      if (!novas.length) semMais.current = true; // LLM esgotou ideias novas
      setDeck((c) => [...(c || []), ...novas]);
    }).catch(() => { aCarregar.current = false; setDeck((c) => c || []); });
  }, []);
  const carregarGostei = useCallback(() => { receitasGostei().then((g) => setGuardadas(g || [])).catch(() => setGuardadas([])); }, []);
  useEffect(() => {
    vistos.current = new Set(); semMais.current = false; setAcoes({}); setPoucos(false);
    const cache = lerRecCache();
    if (cache) { // RESERVA: abre instantânea com o que ficou guardado; não repete o já visto
      cache.deck.forEach((r) => vistos.current.add(r.nome));
      (cache.vistos || []).forEach((n) => vistos.current.add(n));
      setDeck(cache.deck);
    } else setDeck(null);
    buscarMais();      // estende/atualiza em fundo (ou faz a 1.ª busca, se não havia reserva)
    carregarGostei();
  }, [buscarMais, carregarGostei]);
  // RESERVA: persiste as sugestões ainda NÃO tratadas (salvas/passadas saem) → próxima abertura instantânea
  useEffect(() => { if (deck && deck.length) gravarRecCache(deck.filter((r) => !acoes[r.nome]), [], vistos.current); }, [deck, acoes]);
  // PRÉ-BUSCA ao chegar perto do fim do carrossel (folheamento sem fim)
  const onScrollDeck = useCallback((e) => {
    const el = e.currentTarget;
    if (!semMais.current && !poucos && el.scrollLeft + el.clientWidth >= el.scrollWidth - el.clientWidth * 1.2) buscarMais();
  }, [poucos, buscarMais]);
  const votar = useCallback((rec, voto) => {
    avaliarReceita(rec.nome, voto, { desc: rec.desc, usa: rec.usa, foto: rec.foto }).catch(() => {});
    vistos.current.add(rec.nome);
    setAcoes((a) => ({ ...a, [rec.nome]: voto > 0 ? 'up' : 'down' }));
    if (voto > 0) setGuardadas((g) => (g && !g.some((x) => x.nome === rec.nome)) ? [{ nome: rec.nome, desc: rec.desc, usa: rec.usa, foto: rec.foto, foto_url: rec.foto_url }, ...g] : g);
  }, []);
  const remover = useCallback((rec) => { avaliarReceita(rec.nome, -1).catch(() => {}); setGuardadas((g) => (g || []).filter((x) => x.nome !== rec.nome)); }, []);
  const carregarImportadas = useCallback(() => { listarReceitasImportadas().then(setImportadas).catch(() => setImportadas([])); }, []);
  const importar = useCallback(async (url) => {
    const u = String(url || '').trim();
    if (!/^https?:\/\/\S+/i.test(u)) { setImportErro('Cole um link válido (começa por http).'); return; }
    setImportando(true); setImportErro('');
    try { const { receita } = await importarReceitaUrl(u); setImportadas((l) => [receita, ...(l || []).filter((x) => x.id !== receita.id)]); setLinkInput(''); }
    catch { setImportErro('Não consegui importar este link.'); }
    finally { setImportando(false); }
  }, []);
  const apagarImportada = useCallback((r) => { apagarReceitaImportada(r.id).catch(() => {}); setImportadas((l) => (l || []).filter((x) => x.id !== r.id)); setWebSel(null); }, []);
  // link de receita partilhado (Android) → abre na aba "Da web" e importa sozinho
  useEffect(() => { if (!_linkPartilhado) return; const l = _linkPartilhado; _linkPartilhado = null; setAba('web'); (async () => { await importar(l); carregarImportadas(); })(); }, [importar, carregarImportadas]);
  return (
    <>
      <Ctop title={t('mais.receitas')} sub={t('mais.receitasSub')} back onBack={back} />
      <div className="rec-seg">
        <button className={aba === 'sugestoes' ? 'on' : ''} onClick={() => setAba('sugestoes')}>Sugestões</button>
        <button className={aba === 'guardadas' ? 'on' : ''} onClick={() => { setAba('guardadas'); setCatSel(null); setBusca(''); carregarGostei(); }}>Guardadas {nGostei ? <span className="b">{nGostei}</span> : null}</button>
        <button className={aba === 'web' ? 'on' : ''} onClick={() => { setAba('web'); setWebSel(null); if (importadas == null) carregarImportadas(); }}>Da web</button>
      </div>
      <div className="scrollarea rec-wrap">
        {aba === 'sugestoes' ? (
          deck && deck.length ? (
            <>
              <div className="rec-deck" onScroll={onScrollDeck}>
                {deck.map((rec) => <ReceitaCard key={rec.nome} rec={rec} acao={acoes[rec.nome]} onVoto={votar} onVer={() => {}} />)}
              </div>
            </>
          ) : deck == null ? <div className="rec-sk"><span className="sk-row" style={{ height: 330, display: 'block' }} /></div>
            : poucos ? <p className="empty">Adicione itens à despensa ou registe uma compra para receber receitas com o que você tem em casa.</p>
              : <div className="rec-sk"><span className="sk-row" style={{ height: 330, display: 'block' }} /></div>
        ) : aba === 'web' ? (
          webSel ? (
            <div className="web-det">
              <button className="rec-cat-back" onClick={() => setWebSel(null)}><Ico name="back" size={15} stroke={2.4} /> <span>Voltar</span></button>
              {webSel.foto && <img className="web-det-img" src={webSel.foto} alt="" onError={(e) => { e.currentTarget.style.display = 'none'; }} />}
              <h2 className="web-det-n">{webSel.nome || webSel.fonte}</h2>
              <div className="web-det-meta">{[webSel.tempo, webSel.porcoes].filter(Boolean).join(' · ')}{(webSel.tempo || webSel.porcoes) ? ' · ' : ''}<a href={webSel.url} target="_blank" rel="noreferrer">{webSel.site_nome || webSel.fonte}</a></div>
              {webSel.ingredientes?.length > 0 && (<><h3 className="web-det-h">Ingredientes</h3><ul className="web-det-ing">{webSel.ingredientes.map((x, k) => <li key={k}>{x}</li>)}</ul></>)}
              {webSel.preparo ? (<><h3 className="web-det-h">Modo de preparo</h3><div className="web-det-prep">{webSel.preparo.split('\n').filter(Boolean).map((p, k) => <p key={k}>{p}</p>)}</div></>)
                : webSel.bruto ? (<><h3 className="web-det-h">Descrição</h3><div className="web-det-prep">{webSel.bruto.split('\n').filter(Boolean).map((p, k) => <p key={k}>{p}</p>)}</div></>) : null}
              {!webSel.ingredientes?.length && !webSel.preparo && !webSel.bruto && <p className="empty">Não consegui ler os detalhes desta página — abra a fonte original.</p>}
              <div className="web-det-acts"><a className="cbtn cbtn-leaf" href={webSel.url} target="_blank" rel="noreferrer">Abrir original</a><button className="cbtn cbtn-ghost" onClick={() => apagarImportada(webSel)}>Apagar</button></div>
            </div>
          ) : (
            <>
              <div className="web-import">
                <input value={linkInput} onChange={(e) => setLinkInput(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') importar(linkInput); }} placeholder="Cole o link de uma receita…" inputMode="url" aria-label="Link da receita" />
                <button onClick={() => importar(linkInput)} disabled={importando}>{importando ? '…' : 'Importar'}</button>
              </div>
              {importErro && <p className="web-erro">{importErro}</p>}
              <p className="web-dica">Ou use <b>Compartilhar → BigBag</b> no navegador do celular para salvar sozinho.</p>
              {importadas == null ? <div className="rec-sk"><span className="sk-row" style={{ height: 84, display: 'block' }} /></div>
                : importadas.length === 0 ? <p className="empty">Nenhuma receita da web ainda. Cole um link acima — ou compartilhe uma página de receita para o BigBag.</p>
                : importadas.map((r) => <LinhaWeb key={r.id} r={r} onAbrir={setWebSel} onRemover={apagarImportada} />)}
              {importadas?.length > 0 && <p className="web-dica" style={{ marginTop: 10 }}>Arraste um cartão para o lado para apagar.</p>}
            </>
          )
        ) : (
          guardadas == null ? <div className="rec-sk"><span className="sk-row" style={{ height: 84, display: 'block' }} /></div>
            : guardadas.length === 0 ? <p className="empty">Ainda não guardou receitas. Nas Sugestões, deslize ↑ (ou toque 👍) nas que gostar.</p>
            : (
              <>
                <div className="rec-busca">
                  <Ico name="search" size={17} stroke={2} />
                  <input value={busca} onChange={(e) => { setBusca(e.target.value); setCatSel(null); }} placeholder="Buscar receita guardada…" aria-label="Buscar receita guardada" />
                  {busca && <button className="rec-busca-x" title="Limpar" onClick={() => setBusca('')}><Ico name="close" size={14} stroke={2.6} /></button>}
                </div>
                {busca.trim() ? (() => {
                  const q = busca.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim();
                  const res = guardadas.filter((r) => `${r.nome || ''} ${(r.usa || []).join(' ')}`.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').includes(q));
                  return res.length ? res.map((rec) => (
                    <div className="rec-saved" key={rec.nome}>
                      <img className="rec-saved-img" src={fotoReceita(rec)} alt="" loading="lazy" onError={(e) => { e.currentTarget.style.visibility = 'hidden'; }} />
                      <div className="rec-saved-b"><div className="rec-saved-n">{rec.nome}</div>{rec.usa?.length > 0 && <div className="rec-saved-u">{rec.usa.slice(0, 4).join(' · ')}</div>}</div>
                      <button className="rec-saved-x" title="Remover das guardadas" onClick={() => remover(rec)}><Ico name="close" size={16} stroke={2.4} /></button>
                    </div>
                  )) : <p className="empty">Nenhuma receita guardada encontrada.</p>;
                })() : (catSel && guardadas.some((r) => catReceita(r) === catSel)) ? (() => {
                  const cat = [...REC_CATS, REC_CAT_OUTROS].find((c) => c.id === catSel);
                  return (
                    <>
                      <button className="rec-cat-back" onClick={() => setCatSel(null)}><Ico name="back" size={15} stroke={2.4} /> <span>{cat?.emoji} {cat?.label}</span></button>
                      <div className="rec-carousel">
                        {guardadas.filter((r) => catReceita(r) === catSel).map((rec) => (
                          <div className="rec-ccard" key={rec.nome}>
                            <img className="rec-ccard-img" src={fotoReceita(rec)} alt="" loading="lazy" onError={(e) => { e.currentTarget.style.visibility = 'hidden'; }} />
                            <button className="rec-ccard-x" title="Remover das guardadas" onClick={() => remover(rec)}><Ico name="close" size={15} stroke={2.6} color="#fff" /></button>
                            <div className="rec-ccard-b">
                              <div className="rec-ccard-n">{rec.nome}</div>
                              {rec.usa?.length > 0 && <div className="rec-ccard-u">{rec.usa.slice(0, 6).join(' · ')}</div>}
                            </div>
                          </div>
                        ))}
                      </div>
                      <div className="rec-hint">deslize na horizontal para folhear</div>
                    </>
                  );
                })() : (
                  <>
                    <div className="rec-cats-h"><h3>Categorias</h3></div>
                    <div className="rec-cats">
                      {[...REC_CATS, REC_CAT_OUTROS]
                        .map((c) => ({ ...c, n: guardadas.filter((r) => catReceita(r) === c.id).length }))
                        .filter((c) => c.n > 0)
                        .map((c) => (
                          <button className="rec-cat" key={c.id} onClick={() => setCatSel(c.id)}>
                            <span className="rec-cat-badge">{c.n}</span>
                            <span className="rec-cat-ic"><CatIco id={c.id} /></span>
                            <span className="rec-cat-l">{c.label}</span>
                          </button>
                        ))}
                    </div>
                  </>
                )}
              </>
            )
        )}
      </div>
    </>
  );
}

/* ── CONSULTAR PRODUTO: Código (barras) · Produto (foto ao vivo) ─────────── */
/* ── CONSULTAR REMÉDIO (Brasil) — preço nas farmácias ────────────────────── */
const FARM_NOME = {
  paguemenos: 'Pague Menos', saojoaofarmacias: 'São João', extrafarma: 'Extrafarma', drogariavenancio: 'Venâncio',
  drogal: 'Drogal', drogasmil: 'Drogasmil', drogariaglobo: 'Drogaria Globo', drogariarosario: 'Rosário',
  farmaciaindiana: 'Indiana', catarinense: 'Catarinense', farmais: 'Farmais', farmaconde: 'Farma Conde',
  drogariamoderna: 'Drogaria Moderna', farmagora: 'Farmagora', precopopular: 'Preço Popular',
  drogasil: 'Drogasil', pacheco: 'Pacheco', drogariasaopaulo: 'Drogaria São Paulo',
};
const nomeFarm = (f) => FARM_NOME[f] || (f ? f.charAt(0).toUpperCase() + f.slice(1) : '—');
// rótulo da apresentação (forma + dosagem) e unidade da embalagem (un/ml/g).
const unidEmb = (forma) => (/solu|xarope|susp|gota|elixir|colir|spray|aeros/i.test(forma || '') ? 'ml' : /creme|pomada|gel|pasta|po\b|granulad/i.test(forma || '') ? 'g' : 'un');

function Remedios({ back, standalone }) {
  const [q, setQ] = useState('');
  const [sug, setSug] = useState([]);        // marcas (1 por remédio)
  const [marca, setMarca] = useState(null);  // marca escolhida (cabeçalho)
  const [cat, setCat] = useState(null);      // catálogo hierárquico da marca (/catalogo)
  const [catBusy, setCatBusy] = useState(false);
  const [aberta, setAberta] = useState(null);// ean da apresentação expandida (acordeão)
  const [verSemOferta, setVerSemOferta] = useState(false); // colapsa a cauda SEM_OFERTA
  const [info, setInfo] = useState(null);    // EAN escolhido → ficha rica (scan / "detalhes")
  const [busy, setBusy] = useState(false);
  const [erro, setErro] = useState('');
  const [scan, setScan] = useState(false);
  const [usuario, setUsuario] = useState(null); // sessão OIDC (null = não logado) — só p/ acompanhar
  const [folha, setFolha] = useState(null);  // apresentação a acompanhar (abre a folha)
  const [toast, setToast] = useState('');
  const videoRef = useRef(null);
  const tmr = useRef(null);

  // sessão (para o "acompanhar"); ver é livre, isto não bloqueia nada
  useEffect(() => { let on = true; if (getToken()) verificarSessao().then((s) => { if (on) setUsuario(s?.user || null); }).catch(() => { if (on) setUsuario(null); }); else setUsuario(null); return () => { on = false; }; }, []);
  useEffect(() => { if (!toast) return undefined; const id = setTimeout(() => setToast(''), 2600); return () => clearTimeout(id); }, [toast]);

  function limpar() { setQ(''); setSug([]); setMarca(null); setCat(null); setAberta(null); setVerSemOferta(false); setInfo(null); setErro(''); }
  function onTxt(v) {
    setQ(v); setInfo(null); setMarca(null); setCat(null); setAberta(null); setVerSemOferta(false); setErro('');
    clearTimeout(tmr.current);
    const t = v.trim();
    if (t.length < 3) { setSug([]); return; }
    tmr.current = setTimeout(() => {
      buscarMedicamento(t).then((d) => setSug(d.resultados || [])).catch(() => setSug([]));
    }, 220);
  }
  // escolher uma marca → carrega o CATÁLOGO hierárquico (apresentações c/ rótulo de força curado)
  async function escolherMarca(b) {
    setMarca(b); setInfo(null); setCat(null); setAberta(null); setVerSemOferta(false); setSug([]); setErro(''); setCatBusy(true);
    try {
      const d = await catalogoMedicamento(b.produto);
      if (!d || !d.apresentacoes?.length) setErro('Não encontrei as apresentações desta marca.');
      else setCat(d);
    } catch { setErro('Não consegui carregar agora. Tente de novo.'); }
    finally { setCatBusy(false); }
  }
  // ficha rica (imagem + "para que serve" + preço/frete ao vivo) — usada pelo scan e pelo link "detalhes"
  async function abrir(ean) {
    setScan(false); setSug([]); setBusy(true); setErro('');
    try {
      const d = await infoMedicamento(ean);
      if (!d) setErro('Esse código não está na nossa base de medicamentos (CMED).');
      else { setInfo(d); setQ(d.identidade?.produto || ''); }
    } catch { setErro('Não consegui consultar agora. Tente de novo.'); }
    finally { setBusy(false); }
  }
  // câmara: lê o código de barras → abre a ficha do remédio
  useEffect(() => {
    if (!scan) return undefined;
    const saiu = new AbortController(); setErro('');
    lerCodigoBarras(videoRef.current, (cod) => abrir(cod), () => setErro('Câmera indisponível.'), { sinal: saiu.signal });
    return () => saiu.abort();
  }, [scan]); // eslint-disable-line react-hooks/exhaustive-deps

  // pediu p/ acompanhar: logado → folha de baseline; senão → folha de login (ver continua livre)
  function pedirAcompanhar(apz) { setFolha({ apz, modo: usuario ? 'baseline' : 'login' }); }

  return (
    <>
      {standalone
        ? <header className="rx-top"><span className="rx-mk"><Mk size={30} /></span><div className="rx-tt"><span><b>BigBag</b> Remédios</span><span className="rx-sub">compare o preço nas farmácias do Brasil</span></div></header>
        : <Ctop title="Consultar remédio" sub="preço nas farmácias" back onBack={back} />}
      <div className="scrollarea">
        <div className="med-search">
          <span className="med-si"><Ico name="search" size={18} stroke={2.2} /></span>
          <input className="med-inp" value={q} placeholder="Nome do remédio (ex.: dipirona)" onChange={(e) => onTxt(e.target.value)} autoFocus />
          {q && <button className="med-x" onClick={limpar} aria-label="limpar">×</button>}
        </div>
        <button className={`med-scan ${scan ? 'on' : ''}`} onClick={() => { setInfo(null); setMarca(null); setCat(null); setScan((s) => !s); }}>
          <Ico name="scan" size={20} stroke={2.2} /> {scan ? 'Fechar câmera' : 'Ler código de barras'}
        </button>

        {scan && <div className="med-cam"><video ref={videoRef} playsInline muted /><div className="med-cam-h">Aponte para o código de barras</div></div>}

        {/* FICHA RICA — pelo scan ou pelo link "ver com frete e detalhes" */}
        {info ? (
          <>
            <button className="med-back" onClick={() => setInfo(null)}><Ico name="back" size={15} stroke={2.4} /> {cat?.marca || marca?.produto || 'voltar'}</button>
            <FichaRemedio info={info} abrir={abrir} />
          </>
        /* NÍVEL 2 — apresentações da marca (CATÁLOGO: rótulo de força, programa, acompanhar) */
        ) : marca ? (
          <>
            <button className="med-back" onClick={() => { setMarca(null); setCat(null); setAberta(null); }}><Ico name="back" size={15} stroke={2.4} /> voltar à busca</button>
            <div className="med-var-h">
              <div className="med-var-t">{(cat?.marca || marca.produto)}{marca.generico ? <span className="med-gen">genérico</span> : null}</div>
              {(cat?.substancia || marca.substancia) && <div className="med-var-s">{[cat?.substancia || marca.substancia, cat?.tarja].filter(Boolean).join(' · ')}</div>}
            </div>
            {catBusy && <p className="empty">Carregando apresentações…</p>}
            {cat && (() => {
              // COM_OFERTA sempre visíveis; a cauda SEM_OFERTA (força a curar, sem preço) colapsa
              // num expander para não virar uma parede de linhas idênticas. Não esconde — só recolhe.
              const card = (a) => (
                <ApresentacaoCard key={a.ean} apz={a}
                  aberta={aberta === a.ean} onToggle={() => setAberta((x) => (x === a.ean ? null : a.ean))}
                  onAcompanhar={() => pedirAcompanhar(a)} onDetalhes={() => abrir(a.ean)} />
              );
              const comOferta = cat.apresentacoes.filter((a) => a.estado === 'COM_OFERTA');
              const semOferta = cat.apresentacoes.filter((a) => a.estado !== 'COM_OFERTA');
              return (
                <>
                  <div className="med-lbl">Apresentações <span className="med-lbl-s">por força clínica</span></div>
                  <div className="med-apz-list">
                    {comOferta.map(card)}
                    {semOferta.length > 0 && (
                      <>
                        <button className="med-semof-toggle" onClick={() => setVerSemOferta((v) => !v)} aria-expanded={verSemOferta}>
                          {verSemOferta ? '−' : '+'}{semOferta.length} apresentaç{semOferta.length > 1 ? 'ões' : 'ão'} sem oferta agora {verSemOferta ? '▴' : '▾'}
                        </button>
                        {verSemOferta && semOferta.map(card)}
                      </>
                    )}
                  </div>
                  <p className="med-obs">Apresentações ordenadas por força clínica (não por preço). Só informação e preço — <b>não é aconselhamento médico</b>.</p>
                </>
              );
            })()}
          </>
        /* NÍVEL 1 — uma entrada por remédio (marca) */
        ) : !busy && sug.length > 0 ? (
          <div className="med-sug">
            {sug.map((b) => (
              <button key={b.produto} className="med-row" onClick={() => escolherMarca(b)}>
                <div className="med-rt">{b.produto}{b.generico ? <span className="med-gen">genérico</span> : null}</div>
                <div className="med-rs">{[b.substancia, `${b.n_apresentacoes} apresentaç${b.n_apresentacoes > 1 ? 'ões' : 'ão'}`].filter(Boolean).join(' · ')}</div>
                <div className="med-rp"><span className="med-apartir">a partir de</span>{fmtPreco(b.menor_preco, 'BRL')}</div>
              </button>
            ))}
          </div>
        ) : null}

        {busy && <p className="empty">Consultando…</p>}
        {erro && <p className="empty">{erro}</p>}
      </div>

      {folha && <FolhaAcompanhar folha={folha} marca={cat?.marca || marca?.produto}
        onClose={() => setFolha(null)} onToast={setToast}
        onEntrar={() => { window.location.href = '/'; }} />}
      {toast && <div className="rx-toast">{toast}</div>}
    </>
  );
}

// Rótulo de estoque/frescor por farmácia: SÓ o booleano `disponivel` (o qtd_estoque traz
// sentinela 99999 do VTEX — nunca exibir como número). `frescor_h` → "há Xh"/"há Nd".
const frescorLabel = (h) => (h == null ? '' : h < 1 ? 'agora' : h < 48 ? `há ${Math.round(h)}h` : `há ${Math.round(h / 24)}d`);
// Agrega os sinais de programa por NOME (não tudo num balde): { nome → nº de farmácias }.
function programasPorNome(farmacias) {
  const m = new Map();
  for (const f of farmacias) if (f.programa?.nome) m.set(f.programa.nome, (m.get(f.programa.nome) || 0) + 1);
  return [...m.entries()].map(([nome, n]) => ({ nome, n }));
}

// Cartão de uma apresentação (acordeão): título = rótulo de força HUMANO; COM_OFERTA expande
// p/ as farmácias + acompanhar; SEM_OFERTA fica rebaixada. "força a curar" → badge âmbar.
function ApresentacaoCard({ apz, aberta, onToggle, onAcompanhar, onDetalhes }) {
  const comOferta = apz.estado === 'COM_OFERTA';
  const aCurar = apz.rotulo_forca === 'força a curar';
  const farmacias = apz.farmacias || [];
  const menor = farmacias.length ? Math.min(...farmacias.map((f) => f.preco)) : null;
  return (
    <div className={`med-apz ${comOferta ? '' : 'med-apz-off'} ${aberta ? 'on' : ''}`}>
      <button className="med-apz-h" onClick={comOferta ? onToggle : undefined} disabled={!comOferta} aria-expanded={aberta}>
        <div className="med-apz-l">
          <div className="med-apz-t">
            {aCurar ? 'Força a confirmar' : apz.rotulo_forca}
            {aCurar && <span className="med-badge-curar">força a confirmar</span>}
          </div>
          <div className="med-apz-s">{apz.qtd_efetiva ? `${apz.qtd_efetiva} ${unidEmb(apz.forma || '')}` : ''}{apz.papel === 'inicio' ? ' · dose de início' : ''}</div>
        </div>
        <div className="med-apz-r">
          {comOferta
            ? <><span className="med-apartir">a partir de</span><span className="med-apz-p">{fmtPreco(menor, 'BRL')}</span><span className="med-apz-cv">{farmacias.length} farmácia{farmacias.length > 1 ? 's' : ''} {aberta ? '▴' : '▾'}</span></>
            : <span className="med-apz-na">sem oferta agora</span>}
        </div>
      </button>
      {comOferta && aberta && (
        <div className="med-apz-body">
          <ListaFarmacias farmacias={farmacias} />
          <div className="med-apz-acts">
            <button className="rx-btn-leaf" onClick={onAcompanhar}><Ico name="bell" size={15} stroke={2.3} /> Acompanhar preço</button>
            <button className="rx-btn-ghost" onClick={onDetalhes}>Ver com frete e detalhes →</button>
          </div>
        </div>
      )}
    </div>
  );
}

// Farmácias de uma apresentação: chip de programa AGREGADO por nome no topo (postura 2,
// qualitativo, SEM número) + ponto 💊 por farmácia; preço normal e `preco_cond` (NÚMERO real
// publicado pela farmácia) são DISTINTOS do chip de programa.
function ListaFarmacias({ farmacias }) {
  const progs = programasPorNome(farmacias);
  const temCond = farmacias.some((f) => f.preco_cond != null && f.preco_cond > 0);
  return (
    <>
      {progs.length > 0 && (
        <div className="med-prog">
          <div className="med-prog-h">💊 {progs.map((p, i) => <span key={p.nome}>{i > 0 ? ' · ' : ''}Programa <b>{p.nome}</b> em {p.n} farmácia{p.n > 1 ? 's' : ''}</span>)}</div>
          <div className="med-prog-d">Desconto do laboratório à parte do preço abaixo — <b>cadastre-se na farmácia</b>; o valor final aparece no balcão. Não é o preço listado aqui.</div>
        </div>
      )}
      {farmacias.map((o) => (
        <div className={`med-of2 ${o.disponivel === false ? 'med-of2-eis' : ''}`} key={o.fonte}>
          <div className="med-of2-l">
            <span className="med-of-f">{o.programa?.nome ? <span className="med-prog-dot" title={`Tem programa ${o.programa.nome}`}>💊</span> : null}{nomeFarm(o.fonte)}</span>
            <span className="med-of2-sub">
              {o.disponivel === false ? <span className="med-of2-na">esgotada</span> : null}
              {o.frescor_h != null ? <span className="med-of2-fr">atualizado {frescorLabel(o.frescor_h)}</span> : null}
            </span>
          </div>
          <div className="med-of2-r">
            <span className="med-of-p">{fmtPreco(o.preco, 'BRL')}</span>
            {o.preco_cond != null && o.preco_cond > 0 && o.preco_cond < o.preco
              ? <span className="med-of2-cond">pode chegar a {fmtPreco(o.preco_cond, 'BRL')}<span className="med-of2-condt">condicional</span></span> : null}
          </div>
        </div>
      ))}
      {temCond && <p className="med-obs2"><b>Pode chegar a R$X</b> = preço com desconto que a própria farmácia publica (condicional, ex.: 1ª compra). Diferente do 💊 programa do laboratório acima, cujo valor só aparece no cadastro/balcão.</p>}
    </>
  );
}

// Folha "acompanhar": não-logado → convite a entrar (ver continua livre); logado → baseline
// DECLARADO com a MEDIANA de mercado pré-preenchida (aceita/corrige) → cria o monitor (dry-run).
function FolhaAcompanhar({ folha, marca, onClose, onEntrar, onToast }) {
  const { apz, modo } = folha;
  const [sug, setSug] = useState(null);   // { mediana, menor, n_ofertas }
  const [val, setVal] = useState('');     // texto do baseline (R$)
  const [mexeu, setMexeu] = useState(false);
  const [carregando, setCarregando] = useState(modo === 'baseline');
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState('');
  useEffect(() => {
    if (modo !== 'baseline') return undefined;
    let on = true;
    sugestaoMonitor(apz.ean).then((d) => { if (!on) return; setSug(d); const base = d.mediana ?? d.menor; if (base != null) setVal(String(base).replace('.', ',')); })
      .catch(() => { if (on) setErro('Não consegui sugerir um preço agora — pode digitar o seu.'); })
      .finally(() => { if (on) setCarregando(false); });
    return () => { on = false; };
  }, [modo, apz.ean]);
  const parseVal = (s) => { const n = Number(String(s).replace(/[^\d,.-]/g, '').replace(/\.(?=\d{3}\b)/g, '').replace(',', '.')); return Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : null; };
  async function confirmar() {
    const baseline = parseVal(val);
    if (baseline == null) { setErro('Informe um preço válido.'); return; }
    setSalvando(true); setErro('');
    const sugerida = sug && (sug.mediana ?? sug.menor);
    const origem = !mexeu && sugerida != null && Math.abs(baseline - sugerida) < 0.005 ? 'aceito_sugerido' : 'declarado';
    try { await criarMonitor({ ean: apz.ean, baseline, origem }); onClose(); onToast('Acompanhando este preço ✓'); }
    catch (e) { setErro(String(e?.message).includes('401') || String(e?.message).includes('403') ? 'Sua sessão expirou — entre de novo.' : 'Não consegui salvar agora. Tente de novo.'); setSalvando(false); }
  }
  return (
    <div className="rx-sheet-bg" onClick={onClose}>
      <div className="rx-sheet" onClick={(e) => e.stopPropagation()}>
        <div className="rx-sheet-grip" />
        {modo === 'login' ? (
          <>
            <div className="rx-sheet-t">Entre para acompanhar</div>
            <p className="rx-sheet-p">Ver os preços é livre. Para <b>acompanhar</b> um remédio, entre na sua conta — guardamos qual remédio você acompanha, por isso pede login.</p>
            <button className="rx-btn-leaf wide" onClick={onEntrar}>Entrar para acompanhar</button>
            <button className="rx-btn-ghost wide" onClick={onClose}>Agora não</button>
          </>
        ) : (
          <>
            <div className="rx-sheet-t">Acompanhar {marca}</div>
            <div className="rx-sheet-sub">{apz.rotulo_forca}{apz.qtd_efetiva ? ` · ${apz.qtd_efetiva} ${unidEmb(apz.forma || '')}` : ''}</div>
            <p className="rx-sheet-p">Qual preço você costuma pagar? Avisamos quando ficar bem abaixo desse valor. {carregando ? '' : sug?.mediana != null ? 'Sugerimos a mediana de mercado — aceite ou corrija.' : 'Digite o seu valor de referência.'}</p>
            <div className="rx-base">
              <span className="rx-base-c">R$</span>
              <input className="rx-base-i" value={carregando ? '' : val} placeholder={carregando ? 'calculando…' : '0,00'} inputMode="decimal"
                onChange={(e) => { setVal(e.target.value); setMexeu(true); }} disabled={carregando} aria-label="preço de referência" autoFocus />
            </div>
            {sug && sug.n_ofertas > 0 && <div className="rx-base-hint">Mediana de mercado: {fmtPreco(sug.mediana, 'BRL')} · menor hoje {fmtPreco(sug.menor, 'BRL')} ({sug.n_ofertas} farmácias com estoque)</div>}
            {erro && <div className="rx-sheet-err">{erro}</div>}
            <button className="rx-btn-leaf wide" onClick={confirmar} disabled={carregando || salvando}>{salvando ? 'Salvando…' : 'Acompanhar'}</button>
            <button className="rx-btn-ghost wide" onClick={onClose}>Cancelar</button>
            <p className="rx-sheet-fine">Você define o preço de referência. Ainda não enviamos notificações — por enquanto só guardamos o que você acompanha.</p>
          </>
        )}
      </div>
    </div>
  );
}

const CEP_REF = '22241040'; // CEP de referência (Rio) p/ o frete; trocável depois
const cepFmt = (c) => { const d = String(c || '').replace(/\D/g, ''); return d.length === 8 ? `${d.slice(0, 5)}-${d.slice(5)}` : c; };
function FichaRemedio({ info, abrir }) {
  const id = info.identidade || {};
  const m = info.melhor, cmp = info.comparacao;
  const [vivo, setVivo] = useState(null);
  const [carregVivo, setCarregVivo] = useState(true);
  const [cep, setCep] = useState(() => { try { return localStorage.getItem('bigbag_cep') || CEP_REF; } catch { return CEP_REF; } });
  const [cepEdit, setCepEdit] = useState(cepFmt(cep));
  function onCep(v) {
    setCepEdit(v);
    const d = v.replace(/\D/g, '').slice(0, 8);
    if (d.length === 8 && d !== cep) { setCep(d); try { localStorage.setItem('bigbag_cep', d); } catch { /* noop */ } }
  }
  const [expl, setExpl] = useState(null);
  useEffect(() => {
    let on = true; setVivo(null); setCarregVivo(true);
    precosAoVivo(info.ean, cep).then((d) => { if (on) setVivo(d); }).catch(() => {}).finally(() => { if (on) setCarregVivo(false); });
    return () => { on = false; };
  }, [info.ean, cep]);
  useEffect(() => {
    let on = true; setExpl(null);
    explicacaoMedicamento(info.ean).then((d) => { if (on && d && d.para_que_serve) setExpl(d); }).catch(() => {});
    return () => { on = false; };
  }, [info.ean]);
  const bulaUrl = `https://consultas.anvisa.gov.br/#/bulario/q/?nomeProduto=${encodeURIComponent(id.produto || '')}`;
  const best = vivo && vivo.melhor_entrega && vivo.melhor_entrega.entrega ? vivo.melhor_entrega : null;
  const listaAll = vivo && vivo.fontes && vivo.fontes.length ? vivo.fontes : (info.ofertas || []);
  // com CEP, esconde quem NÃO entrega ali (mantém quem entrega p/ pedidos maiores).
  const lista = vivo ? listaAll.filter((o) => o.entrega || o.frete_gratis_maiores) : listaAll;
  const ocultas = vivo ? listaAll.length - lista.length : 0;
  // URL do produto por farmácia (do cache /info; o caminho ao-vivo não a traz) → card clicável p/ o site.
  const urlPorFonte = {};
  (info.ofertas || []).forEach((o) => { if (o.url) urlPorFonte[o.fonte] = o.url; });
  return (
    <div className="med-ficha">
      {info.imagem && <div className="med-img"><img src={info.imagem} alt={id.produto || 'remédio'} loading="lazy" onError={(e) => { e.currentTarget.parentElement.style.display = 'none'; }} /></div>}
      <div className="med-head">
        <div className="med-htop">
          <span className="med-htt">{id.produto}</span>
          {id.generico ? <span className="med-gen">genérico</span> : id.tipo ? <span className="med-tipo">{id.tipo}</span> : null}
        </div>
        {id.substancia && <div className="med-hsub">{id.substancia}</div>}
        <div className="med-hap">{[id.apresentacao, id.laboratorio].filter(Boolean).join(' · ')}</div>
        {id.registro_fmt && <div className="med-hreg">Registro ANVISA {id.registro_fmt}</div>}
      </div>

      {expl && (
        <div className="med-expl">
          <div className="med-expl-h">💡 Para que serve <span className="med-expl-t">em linguagem simples</span></div>
          <p className="med-expl-p">{expl.para_que_serve}</p>
          {expl.como_usar && <p className="med-expl-l"><b>Como usar:</b> {expl.como_usar}</p>}
          {expl.cuidados && <p className="med-expl-l"><b>Cuidados:</b> {expl.cuidados}</p>}
          <p className="med-expl-d">Resumo automático com base no princípio ativo — <b>não substitui a bula nem a orientação médica</b>. <a href={bulaUrl} target="_blank" rel="noreferrer">Ver bula oficial (ANVISA) ↗</a></p>
        </div>
      )}

      {best ? (
        <div className="med-best">
          <div className="med-best-k">Mais barato com entrega · agora</div>
          <div className="med-best-p">{fmtPreco(best.total, 'BRL')}</div>
          <div className="med-best-f">em <b>{nomeFarm(best.fonte)}</b> · produto {fmtPreco(best.preco, 'BRL')} + frete {fmtPreco(best.frete, 'BRL')}{best.prazo ? ` (${best.prazo})` : ''}</div>
          {cmp && cmp.pct_vs_pmc != null && cmp.pct_vs_pmc > 0 && <div className="med-best-pmc">{cmp.pct_vs_pmc}% abaixo do teto legal (PMC {fmtPreco(cmp.pmc, 'BRL')})</div>}
        </div>
      ) : m ? (
        <div className="med-best">
          <div className="med-best-k">Mais barato {carregVivo ? '(atualizando…)' : ''}</div>
          <div className="med-best-p">{fmtPreco(m.preco, 'BRL')}</div>
          <div className="med-best-f">em <b>{nomeFarm(m.fonte)}</b></div>
          {cmp && cmp.pct_vs_pmc != null && cmp.pct_vs_pmc > 0 && <div className="med-best-pmc">{cmp.pct_vs_pmc}% abaixo do teto legal (PMC {fmtPreco(cmp.pmc, 'BRL')})</div>}
        </div>
      ) : <p className="empty">Sem preço nas farmácias que colhemos.</p>}

      {info.melhor_cond && (
        <div className="med-cond">
          <div className="med-cond-h">💊 Pode chegar a <b>{fmtPreco(info.melhor_cond.preco_cond, 'BRL')}</b> na {nomeFarm(info.melhor_cond.fonte)}</div>
          <div className="med-cond-o">{info.melhor_cond.preco_cond_obs} — preço normal {fmtPreco(info.melhor_cond.preco, 'BRL')}. Este desconto é <b>condicional</b> e pode não valer para todos.</div>
        </div>
      )}

      {(lista.length > 0 || vivo || carregVivo) && (
        <>
          <div className="med-lbl">Preço por farmácia (com frete)</div>
          <div className="med-cep">
            <span className="med-cep-l">📍 Entrega no CEP</span>
            <input className="med-cep-i" value={cepEdit} onChange={(e) => onCep(e.target.value)} placeholder="00000-000" inputMode="numeric" maxLength={9} aria-label="CEP de entrega" />
            {carregVivo ? <span className="med-cep-s">calculando…</span> : vivo ? <span className="med-cep-s ok">agora</span> : null}
          </div>
          {lista.map((o) => {
            const href = o.url || urlPorFonte[o.fonte]; // ao-vivo não traz url → fallback do cache (mesma fonte)
            const inner = (
              <>
                <div className="med-of2-l">
                  <span className="med-of-f">{nomeFarm(o.fonte)}{href ? <span className="med-of2-go" aria-hidden="true">↗</span> : null}</span>
                  {vivo ? (o.entrega ? <span className="med-of2-sub">+ frete {fmtPreco(o.frete, 'BRL')}{o.prazo ? ` · ${o.prazo}` : ''}</span>
                    : o.retira ? <span className="med-of2-na">só retirada na loja</span> : <span className="med-of2-na">não entrega aqui</span>) : null}
                  {vivo && (o.frete_gratis_acima || o.frete_gratis_maiores) ? <span className="med-of2-fg">🚚 frete grátis acima de {o.frete_gratis_acima ? fmtPreco(o.frete_gratis_acima, 'BRL') : `~${fmtPreco(o.frete_gratis_sub, 'BRL')}`}</span> : null}
                </div>
                <div className="med-of2-r">
                  {vivo && o.entrega && o.total != null
                    ? <><span className="med-of2-total">{fmtPreco(o.total, 'BRL')}</span><span className="med-of2-prod">prod. {fmtPreco(o.preco, 'BRL')}</span></>
                    : <span className="med-of-p">{fmtPreco(o.preco, 'BRL')}</span>}
                </div>
              </>
            );
            return href
              ? <a className="med-of2 med-of2-link" key={o.fonte} href={href} target="_blank" rel="noopener noreferrer" title={`Abrir ${nomeFarm(o.fonte)}`}>{inner}</a>
              : <div className="med-of2" key={o.fonte}>{inner}</div>;
          })}
          {vivo && lista.length === 0 && <p className="empty">Nenhuma farmácia entrega neste CEP — tente outro CEP.</p>}
          {ocultas > 0 && <p className="med-obs2">{ocultas} {ocultas > 1 ? 'farmácias não entregam' : 'farmácia não entrega'} neste CEP (ocultada{ocultas > 1 ? 's' : ''}).</p>}
          <p className="med-obs">Preço e frete capturados <b>agora</b> nas farmácias, para entrega no CEP acima. Os valores podem mudar a qualquer momento — confirme no site da farmácia antes de comprar. Só informação e preço, <b>não é aconselhamento médico</b>.</p>
        </>
      )}

      {info.outras_embalagens && info.outras_embalagens.length > 1 && (
        <>
          <div className="med-lbl">Outras embalagens <span className="med-lbl-s">mesmo remédio, tamanhos diferentes</span></div>
          {info.outras_embalagens.map((e) => (
            <button key={e.ean} className={`med-eq ${e.referencia ? 'ref' : ''}`} onClick={() => !e.referencia && abrir(e.ean)} disabled={e.referencia}>
              <div className="med-eq-n">{e.qtd_embalagem ? `${e.qtd_embalagem} ${unidEmb(e.forma)}` : e.produto}{e.referencia ? <span className="med-atual">este</span> : null}</div>
              <div className="med-eq-r">
                <span className="med-eq-p">{fmtPreco(e.menor_preco, 'BRL')}</span>
                {e.preco_por_dose != null && <span className="med-eq-d">{fmtPreco(e.preco_por_dose, 'BRL')}/{unidEmb(e.forma)}</span>}
              </div>
            </button>
          ))}
          <p className="med-note">Preço por {unidEmb(id.forma)} para comparar os tamanhos. Só informação e preço — não é aconselhamento médico.</p>
        </>
      )}

      {info.equivalentes && info.equivalentes.length > 0 && (
        <>
          <div className="med-lbl">Equivalentes <span className="med-lbl-s">outras marcas, mesma substância e apresentação</span></div>
          {info.equivalentes.map((e) => (
            <button key={e.ean} className="med-eq" onClick={() => abrir(e.ean)}>
              <div className="med-eq-n">{e.produto}{e.generico ? <span className="med-gen">genérico</span> : null}</div>
              <div className="med-eq-r">
                <span className="med-eq-p">{fmtPreco(e.menor_preco, 'BRL')}</span>
                {e.preco_por_dose != null && <span className="med-eq-d">{fmtPreco(e.preco_por_dose, 'BRL')}/{unidEmb(e.forma)}</span>}
              </div>
            </button>
          ))}
          <p className="med-note">Mesma substância, força e forma ({id.forma || 'mesma forma'}{id.dosagem ? ` ${id.dosagem}` : ''}) — preço por {unidEmb(id.forma)} comparável. Confirme a troca com o farmacêutico. Só informação e preço — não é aconselhamento médico.</p>
        </>
      )}
    </div>
  );
}

function Scanner({ go: irPara, back: voltar, somente, itemId, nomeItem, paraLista, paraComparar, paraDespensa, addCmp, k, modoIni = 'codigo' }) { // itemId: identificar linha do talão; paraLista: ADICIONAR à lista; paraComparar: ADICIONAR ao cesto de comparação
  // o que se lê volta para a tela que pediu: comparação ou despensa
  const junta = paraComparar || paraDespensa, entregar = paraDespensa ? guardarNaDespensa : addCmp;
  // quem saiu da tela não é puxado para outra quando a resposta chega
  const naTela = useNaTela();
  const go = useCallback((...a) => { if (naTela.current) irPara(...a); }, [irPara, naTela]);
  const back = useCallback(() => { if (naTela.current) voltar(); }, [voltar, naTela]);
  const [modo, setModo] = useState(modoIni);
  useEffect(() => { setModo(modoIni); setFoto(null); }, [k, modoIni]);
  const [erro, setErro] = useState(false);
  const [luz, setLuz] = useState(false);
  const [temLuz, setTemLuz] = useState(false);
  const [foto, setFoto] = useState(null); // null=pré-visualizar · {fase:'procurando'|'resultados'|'nada'|'erro'|'semcam', cands?}
  const [idLoad, setIdLoad] = useState(false); // a identificar (ligar EAN à linha)
  const [chk, setChk] = useState(false);       // a verificar se o EAN existe
  const [registo, setRegisto] = useState(null); // EAN desconhecido → cadastro: {ean, fotos:[], semcam?, erro?, naoLido?}
  const [regBusy, setRegBusy] = useState(false);
  useVoltarFecha(() => { setRegisto(null); setChk(false); }, !!registo);
  const [anIdx, setAnIdx] = useState(0);       // foto a mostrar no "Analisando" (cicla as várias)
  // URLs das fotos do cadastro (criadas 1×; revogadas ao mudar) — evita leak do createObjectURL inline
  const fotoUrls = useMemo(() => (registo?.fotos || []).map((f) => URL.createObjectURL(f)), [registo?.fotos]);
  useEffect(() => () => fotoUrls.forEach((u) => URL.revokeObjectURL(u)), [fotoUrls]);
  // enquanto ANALISA (pode demorar), cicla pelas várias fotos tiradas — passa o tempo
  useEffect(() => {
    if (!regBusy || (registo?.fotos?.length || 0) < 2) { setAnIdx(0); return undefined; }
    const id = setInterval(() => setAnIdx((i) => (i + 1) % registo.fotos.length), 1400);
    return () => clearInterval(id);
  }, [regBusy, registo?.fotos?.length]);
  const videoRef = useRef(null);
  const trackRef = useRef(null);
  const fotoVideoRef = useRef(null);
  const code = modo === 'codigo';
  const previewFoto = !code && foto == null && !idLoad && !registo; // câmara da foto (consulta)
  const camFoto = previewFoto || !!registo;                          // câmara de fotos: consulta OU cadastro
  // ao ler/captar: se for identificação (itemId), LIGA o EAN à linha do talão. Em
  // CONSULTA, verifica se o EAN existe; se NÃO, oferece CADASTRO por foto (VLM) em
  // vez de abrir uma ficha vazia (caso: filtros de café sem cadastro).
  const aoCodigo = async (cod) => {
    if (itemId) {
      setIdLoad(true);
      try { await identificarProduto({ ean: cod, itemId }); } catch { /* segue à ficha */ }
      go('ficha', { ean: cod, nome: nomeItem }, { replace: true }); return;
    }
    setChk(true);
    try {
      // BASE LOCAL primeiro: se conhecemos o EAN (catálogo PT/Mercadona/off PT pré-carregado),
      // resolve INSTANTÂNEO/OFFLINE sem ir ao servidor. Telemetria: hit só se há NOME local
      // utilizável (um registo sem nome é, na prática, um miss).
      const fl = await fichaLocal(cod);
      registarHitLocal(cod, !!fl?.nome, paraLista ? 'lista' : paraDespensa ? 'despensa' : junta ? 'comparar' : 'consulta');
      if (fl?.nome) {
        // CONSULTA → ficha (a própria ficha trata o nome via /info quando online).
        if (!paraLista && !junta) { go('ficha', { ean: cod }); return; }
        // LISTA/COMPARAR guardam o NOME verbatim → só usam o nome local quando é PT-fiável:
        // origem 'pt_cat' (lojas PT) ou 'uso' (já traduzido no servidor). 'merc_es'/'pt_off'
        // podem trazer nome estrangeiro → caem no caminho do servidor, que TRADUZ e persiste.
        const ptOk = fl.origem === 'pt_cat' || fl.origem === 'uso';
        if (ptOk) {
          if (junta) { entregar({ ean: cod, nome: fl.nome }); back(); return; }
          await juntarFila([{ nome: fl.nome, ean: cod }]);
          go('lista', { destaque: cod }); return; // adicionado → volta à lista, com o item EM DESTAQUE
        }
      }
      // MODO LISTA: montar a lista tem de ser RÁPIDO. Só precisa de NOME+EAN → UMA chamada
      // (/consultar?pt=1 resolve, TRADUZ, persiste e PROMOVE a base_local → o PRÓXIMO scan deste EAN
      // é HIT local instantâneo). Salta o /info (era um 2.º round-trip só p/ a ficha rica, inútil para
      // adicionar). Offline ou EAN desconhecido → identificar por foto.
      if (paraLista) {
        let nmL = null;
        try { const c = await consultarProdutoEan(cod, { pt: true }); nmL = c?.nome || null; } catch { /* offline → foto */ }
        if (nmL) { await juntarFila([{ nome: nmL, ean: cod }]); go('lista', { destaque: cod }); return; } // adicionado → volta à lista, item EM DESTAQUE
        setRegisto({ ean: cod, fotos: [], naoLido: true }); return;
      }
      const info = await infoProduto({ ean: cod });
      let nm = info?.nome || info?.off?.nome || info?.vlm?.nome || info?.base?.nome;
      // NOME TRADUZIDO + PERSISTIDO via /consultar?pt=1 — para CONSULTA e COMPARAR: o /info devolve o
      // nome cru do catálogo/OFF (Mercadona-ES/Lidl-FR → "Eggs"). Isto traduz, persiste, ficha lê o PT.
      const fichaMagra = !!info?.ficha_magra;
      try { const c = await consultarProdutoEan(cod, { pt: true }); if (c?.nome) nm = c.nome; } catch { /* fica o nm do /info */ }
      // MODO COMPARAR: junta ao cesto de comparação (sem ir à ficha). Com nome → junta já;
      // sem nome → cadastro por foto e depois junta.
      if (junta) {
        if (nm) { entregar({ ean: cod, nome: nm }); back(); } // junta e VOLTA já à Comparar (sem tela intermédia)
        else setRegisto({ ean: cod, fotos: [], naoLido: true }); // não-identificado → foto p/ identificar
        return;
      }
      // CONSULTA: ficha MAGRA (sem nutrição NEM imagem — só um nome/marca, talvez só
      // DECODIFICADO do EAN) → pede FOTOS (VLM identifica), não abre uma ficha inútil.
      // Só vai à ficha quando há mesmo algo a mostrar (nutrição/imagem/entrada real).
      if (fichaMagra) { setRegisto({ ean: cod, fotos: [], naoLido: true }); return; }
      if (info?.existe || nm) { go('ficha', { ean: cod }); return; }
      setRegisto({ ean: cod, fotos: [], naoLido: true });
    } catch { if (paraLista || junta) setRegisto({ ean: cod, fotos: [], naoLido: true }); else go('ficha', { ean: cod }); }
    finally { setChk(false); }
  };
  // CÓDIGO: câmara + leitura REAL (mesma função provada da v1). Pára enquanto verifica
  // (chk) ou em cadastro (registo) para não re-disparar.
  useEffect(() => {
    if (!code || chk || registo) return undefined;
    const saiu = new AbortController(); setErro(false); setTemLuz(false); setLuz(false);
    (async () => {
      const leitor = await lerCodigoBarras(videoRef.current, aoCodigo, () => setErro(true), { sinal: saiu.signal });
      if (saiu.signal.aborted) return;
      const tr = leitor.getTrack();
      if (tr && (tr.getCapabilities?.() || {}).torch) { trackRef.current = tr; setTemLuz(true); }
    })();
    return () => { saiu.abort(); trackRef.current = null; };
  }, [code, chk, registo, go, itemId, nomeItem]);
  // PRODUTO: câmara AO VIVO dentro do app (não abre a câmara nativa). O disparo
  // captura o frame atual e envia ao reconhecimento por imagem (matchFoto da v1).
  useEffect(() => {
    if (!camFoto) return undefined;
    let stream, saiu = false;
    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } } });
        if (saiu) { stream.getTracks().forEach((t) => t.stop()); return; } // saiu enquanto a câmera abria
        if (fotoVideoRef.current) { fotoVideoRef.current.srcObject = stream; fotoVideoRef.current.play().catch(() => {}); }
      } catch { if (saiu) return; if (registo) setRegisto((r) => r && { ...r, semcam: true }); else setFoto({ fase: 'semcam' }); }
    })();
    return () => { saiu = true; stream?.getTracks().forEach((t) => t.stop()); };
  }, [camFoto]); // eslint-disable-line react-hooks/exhaustive-deps
  // CADASTRO: acumula fotos do produto novo e envia ao VLM (identificarProduto c/ ean+fotos).
  function capturarRegisto() {
    const v = fotoVideoRef.current; if (!v || !v.videoWidth) return;
    const cv = document.createElement('canvas'); cv.width = v.videoWidth; cv.height = v.videoHeight;
    cv.getContext('2d').drawImage(v, 0, 0, cv.width, cv.height);
    try { navigator.vibrate?.(30); } catch { /* noop */ }
    cv.toBlob((blob) => { if (blob) setRegisto((r) => (r ? { ...r, fotos: [...r.fotos, new File([blob], `reg${r.fotos.length}.jpg`, { type: 'image/jpeg' })], erro: false } : r)); }, 'image/jpeg', 0.85);
  }
  async function registar() {
    if (!registo?.fotos.length || regBusy) return;
    setRegBusy(true);
    try {
      const r = await identificarProduto({ ean: registo.ean, fotos: registo.fotos });
      const nm = r?.vlm?.nome || r?.off?.nome || 'Produto';
      if (junta) { entregar({ ean: registo.ean, nome: nm }); back(); } // junta e volta já à Comparar
      else if (paraLista) { await juntarFila([{ nome: nm, ean: registo.ean }]); setRegisto(null); go('lista', { destaque: registo.ean }); } // adicionado → volta à lista, item EM DESTAQUE
      else go('ficha', { ean: registo.ean, nome: nm }, { replace: true }); // passa o nome → a ficha não pisca "sem nome"
    } catch { setRegBusy(false); setRegisto((r) => r && { ...r, erro: true }); }
  }
  async function lanterna() {
    const tr = trackRef.current; if (!tr) return; const n = !luz;
    try { await tr.applyConstraints({ advanced: [{ torch: n }] }); setLuz(n); } catch { /* noop */ }
  }
  function capturar() {
    const v = fotoVideoRef.current; if (!v || !v.videoWidth) return;
    const cv = document.createElement('canvas'); cv.width = v.videoWidth; cv.height = v.videoHeight;
    cv.getContext('2d').drawImage(v, 0, 0, cv.width, cv.height);
    try { navigator.vibrate?.(40); } catch { /* noop */ }
    setFoto({ fase: 'procurando' });
    cv.toBlob(async (blob) => {
      if (!blob) { setFoto({ fase: 'erro' }); return; }
      const file = new File([blob], 'produto.jpg', { type: 'image/jpeg' });
      try {
        if (itemId) { // identificação por FOTO: liga a linha do talão (VLM lê EAN/rótulo) → ficha
          const r = await identificarProduto({ itemId, fotos: [file] });
          if (!r?.ean && (!r?.vlm || r.vlm.erro)) throw new Error('foto não lida');
          // sem código de barras no pacote, a ficha abre-se pela própria compra
          go('ficha', r.ean ? { ean: r.ean, nome: nomeItem } : { item_id: itemId, nome: nomeItem }, { replace: true });
        } else { // consulta: reconhecimento por imagem → candidatos
          const r = await matchFoto(file);
          const cands = r.candidatos || [];
          setFoto(cands.length ? { fase: 'resultados', cands } : { fase: 'nada' });
        }
      } catch { setFoto({ fase: 'erro' }); }
    }, 'image/jpeg', 0.85);
  }
  return (
    <>
      <Ctop
        title={registo ? (paraLista || junta ? 'Identificar por foto' : 'Cadastrar produto') : paraDespensa ? t('desp.ler') : junta ? 'Escanear para comparar' : paraLista ? 'Adicionar à lista' : itemId ? 'Identificar produto' : 'Consultar produto'}
        sub={registo ? `EAN ${registo.ean}` : itemId ? nomeTalao(nomeItem) : (code ? 'aponte para o código' : 'fotografe o produto')}
        back onBack={registo ? () => { setRegisto(null); setChk(false); } : back}
      />
      <div className="scrollarea" style={{ display: 'flex', flexDirection: 'column' }}>
        {registo ? (regBusy ? (
          // VLM a processar a(s) foto(s): animação "analisando" em vez de tela sem nome
          <div className="analisando">
            <div className="an-card">
              {fotoUrls[anIdx] && <img key={anIdx} src={fotoUrls[anIdx]} alt="produto" className="an-img" />}
              <span className="an-scan" />
            </div>
            <div className="an-txt">Analisando produto<i className="an-dots" /></div>
            <div className="sc-hint" style={{ margin: 0 }}>{registo.fotos.length > 1 ? `a ler o rótulo — foto ${anIdx + 1}/${registo.fotos.length}…` : 'a ler o rótulo — um instante…'}</div>
          </div>
        ) : (
          <>
            <div className="sc-cam photo">
              {!registo.semcam && <video ref={fotoVideoRef} playsInline muted />}
              <div className="sc-frame" />
            </div>
            {registo.fotos.length > 0 && (
              <div style={{ display: 'flex', gap: 8, overflowX: 'auto', padding: '0 0 10px', flexShrink: 0 }}>
                {registo.fotos.map((f, i) => <img key={i} src={fotoUrls[i]} alt="" style={{ width: 60, height: 60, objectFit: 'cover', borderRadius: 10, border: '2px solid #fff', flex: '0 0 auto' }} />)}
              </div>
            )}
            <button className="cbtn cbtn-amber" style={{ width: '100%', marginBottom: 10, flexShrink: 0 }} onClick={capturarRegisto} disabled={registo.semcam}>
              <Ico name="camera" size={18} color="#3a2606" /> Tirar foto {registo.fotos.length ? `(${registo.fotos.length})` : ''}
            </button>
            {registo.fotos.length > 0 && (
              <button className="cbtn cbtn-leaf" style={{ width: '100%', marginBottom: 12, flexShrink: 0 }} onClick={registar}>{paraLista ? 'Identificar e adicionar' : 'Cadastrar produto'}</button>
            )}
            <div className="sc-hint">{
              registo.semcam ? 'Sem acesso à câmera — verifique a permissão.'
                : registo.erro ? (paraLista ? 'Falha ao adicionar. Tente de novo.' : 'Falha ao cadastrar. Tente de novo.')
                : registo.naoLido && !paraLista ? 'Não encontrei pelo código — vamos identificar por foto.'
                  : paraLista ? 'Fotografe a frente e o rótulo — quantas precisar.'
                    : 'Fotografe a frente e o rótulo.'
            }</div>
            {!paraLista && !registo.semcam && !registo.erro && (
              <div className="sc-hint" style={{ marginTop: 6, color: 'var(--amber-d)', fontWeight: 700 }}>
                <Ico name="spark" size={13} color="var(--amber-d)" /> Não esqueça a <b>tabela nutricional</b> (verso) — é ela que dá a análise de saúde.
              </div>
            )}
          </>
        )) : foto?.fase === 'resultados' ? (
          <>
            <p className="sc-hint" style={{ marginTop: 4 }}>Qual destes é? Toque para ver a ficha.</p>
            {foto.cands.map((c) => (
              <div className="frow" key={c.ean} onClick={() => go('ficha', { ean: c.ean, nome: c.nome })}>
                <span className="fdot" style={{ background: '#cfe0ee', overflow: 'hidden', padding: 0 }}>{c.imagem ? <img src={c.imagem} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : inicial(c.nome)}</span>
                <div className="fb"><div className="fn">{c.nome ? nomeTalao(c.nome) : c.ean}</div><div className="fs">{(c.marca && limparMarca(c.marca)) || ''}{c.score != null ? ` · ${Math.round(c.score * 100)}% parecido` : ''}</div></div>
                <span style={{ color: 'var(--ink-3)' }}>›</span>
              </div>
            ))}
            <button className="cbtn cbtn-leaf" style={{ width: '100%', marginTop: 6 }} onClick={() => setFoto(null)}><Ico name="camera" size={18} color="#f7fff2" /> Tirar outra</button>
          </>
        ) : (
          <>
            <div className={`sc-cam ${code ? '' : 'photo'}`}>
              {code && <video ref={videoRef} playsInline muted />}
              {previewFoto && <video ref={fotoVideoRef} playsInline muted />}
              {temLuz && code && <button className={`sc-torch ${luz ? 'on' : ''}`} onClick={lanterna} aria-label="Lanterna"><Ico name="torch" size={15} stroke={2} color={luz ? '#5a4410' : '#fff'} /></button>}
              {(foto?.fase === 'procurando' || idLoad || chk) && <span style={{ position: 'absolute', font: '800 15px var(--disp)', color: 'var(--ink)', background: 'rgba(251,253,246,.9)', padding: '8px 16px', borderRadius: 999 }}>{chk ? 'Verificando…' : idLoad ? 'Identificando…' : 'Reconhecendo…'}</span>}
              <div className="sc-frame">{code && <><i className="tr" /><i className="bl" /></>}</div>
              <span style={{ position: 'absolute', bottom: 12 }}><Mk size={34} /></span>
            </div>
            {previewFoto && <button className="cbtn cbtn-leaf" style={{ width: '100%', marginBottom: 12, flexShrink: 0 }} onClick={capturar}><Ico name="camera" size={18} color="#f7fff2" /> Tirar foto</button>}
            {!code && (foto?.fase === 'nada' || foto?.fase === 'erro' || foto?.fase === 'semcam') &&
              <button className="cbtn cbtn-leaf" style={{ width: '100%', marginBottom: 12, flexShrink: 0 }} onClick={() => setFoto(null)}><Ico name="camera" size={18} color="#f7fff2" /> Tentar de novo</button>}
            <div className="sc-hint">{
              foto?.fase === 'procurando' ? 'Reconhecendo o produto…'
                : foto?.fase === 'nada' ? 'Não reconheci. Tente outra foto, mais perto e com boa luz.'
                : foto?.fase === 'erro' ? 'Falha ao reconhecer. Tente de novo.'
                : foto?.fase === 'semcam' ? 'Sem acesso à câmera — verifique a permissão.'
                : erro ? 'Não consegui acessar a câmera — verifique a permissão.'
                : code ? 'É só apontar para o código de barras — eu encontro o produto.'
                : 'Enquadre o produto e toque em Tirar foto.'
            }</div>
          </>
        )}
        {!registo && (
          <div className="scanmode">
            {[
              ['codigo', 'scan', 'Código', () => { setModo('codigo'); setFoto(null); }],
              ['produto', 'photoprod', 'Foto', () => { setModo('foto'); setFoto(null); }],
              ['voz', 'mic', 'Voz', () => go('voz')],
              ['texto', 'search', t('mais.nome'), () => go('texto')],
            ].filter(([id]) => !somente || somente.includes(id)).map(([id, ic, lb, on]) => (
              <button key={id} className={`smode ${(id === 'codigo' && code) || (id === 'produto' && !code) ? 'on' : ''}`} onClick={on}>
                <Ico name={ic} size={24} stroke={2} /><span>{lb}</span>
              </button>
            ))}
          </div>
        )}
      </div>
    </>
  );
}
// VOZ: grava → vozParaProduto (nome) → consultarProdutoNome → ficha (mesma
// mecânica e endpoints da v1; aqui só a UI cartoon). Toca no orbe para falar/parar.
function Voz({ go, back }) {
  const naTela = useNaTela();
  const [estado, setEstado] = useState('pronto'); // pronto|gravando|ouvindo|nada|embalado|erro
  const [ouvido, setOuvido] = useState('');
  const mrRef = useRef(null);
  const streamRef = useRef(null);
  useEffect(() => () => { // limpeza ao sair: pára gravação/microfone
    try { if (mrRef.current?.state === 'recording') mrRef.current.stop(); } catch { /* noop */ }
    streamRef.current?.getTracks().forEach((t) => t.stop());
  }, []);
  async function alternar() {
    if (estado === 'gravando') { mrRef.current?.stop(); return; }
    if (estado === 'ouvindo') return;
    setOuvido('');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!naTela.current) { stream.getTracks().forEach((t) => t.stop()); return; } // saiu enquanto o microfone abria
      streamRef.current = stream;
      const mr = new MediaRecorder(stream); const pedacos = [];
      mr.ondataavailable = (e) => { if (e.data.size) pedacos.push(e.data); };
      mr.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        if (!naTela.current) return; // saiu a meio da gravação: não há o que consultar
        setEstado('ouvindo');
        try {
          const { produto } = await vozParaProduto(new Blob(pedacos, { type: mr.mimeType || 'audio/webm' }));
          if (!produto) { setEstado('nada'); return; }
          setOuvido(produto);
          const r = await consultarProdutoNome(produto);
          if (!naTela.current) return;
          if (r.encontrado && (r.sku_id || r.ean)) go('ficha', { sku_id: r.sku_id, ean: r.ean, nome: r.nome || produto });
          else setEstado('embalado');
        } catch { setEstado('erro'); }
      };
      mrRef.current = mr; mr.start(); setEstado('gravando');
    } catch { setEstado('erro'); setOuvido('microfone'); }
  }
  const txt = {
    pronto: 'Toque e diga o produto', gravando: 'Ouvindo… toque para parar', ouvindo: 'Reconhecendo…',
    nada: 'Não percebi. Toque e tente de novo.', embalado: `Entendi “${ouvido}” — para a ficha, leia o código de barras.`,
    erro: ouvido === 'microfone' ? 'Sem acesso ao microfone — verifique a permissão.' : 'Falha. Toque e tente de novo.',
  }[estado];
  const rec = estado === 'gravando';
  return (
    <>
      <Ctop title="Consultar por voz" sub="" back onBack={back} />
      <div className="voz-wrap">
        <button className={`voz-orb ${rec ? 'rec' : ''}`} onClick={alternar} disabled={estado === 'ouvindo'} aria-label="falar">
          <Ico name="mic" size={46} stroke={2} color="#f4fff0" />
        </button>
        <div><Mk size={60} /></div>
        <div className="voz-bubble">{txt}</div>
        {estado === 'embalado' && <button className="cbtn cbtn-leaf" onClick={() => go('scanner')}><Ico name="scan" size={18} color="#f7fff2" /> Ler código</button>}
      </div>
    </>
  );
}
