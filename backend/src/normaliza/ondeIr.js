// CONSELHO DE MERCADO: com a lista de hoje, a que mercado compensa ir? (dono, 2026-12-17)
// Usa só factos: o que a casa PAGOU em cada mercado (talões) e as promoções em vigor. O preço de catálogo
// não entra (regra do dono: é só referência). Diz sempre em quantos produtos se baseia: "não comprado lá"
// não quer dizer que o mercado não tenha.
// Juízo humano (revisão: 2026-12-17, dono):
export const REGRAS = {
  MESES: 12,            // compras mais antigas já não dizem o preço de hoje
  ULTIMAS: 3,           // preço do mercado = mediana das últimas 3 compras lá
  MIN_IDAS: 3,          // mercado onde a casa foi menos do que isto em 6 meses não se aconselha
  FALTA: 1,             // € que "pesa" cada produto nunca comprado nesse mercado (obriga a outra paragem)
  PARAGEM: 4,           // € que tem de render uma segunda paragem
  DISPERSAO: 1.8,       // preço 1,8× acima/abaixo do habitual = outro produto, não outro preço → não compara
  EMPATE: 0.03,         // dois mercados a menos de 3% um do outro: tanto faz
  MIN_PRODUTOS: 3,      // com menos produtos conhecidos não há conselho
};
const mediana = (v) => { const s = [...v].sort((a, b) => a - b), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const cent = (v) => Math.round(v * 100) / 100;

// Um item → quanto custa a linha em cada mercado. null = não há como saber em lado nenhum.
// compras: mais recentes primeiro [{ loja, data, ppb, unidade, pu, pef }] · promos: [{ loja, por_base, unidade_base, … }]
export function precosPorLoja(it, lojas) {
  const boas = it.compras.filter((c) => lojas.has(c.loja));
  const comBase = boas.filter((c) => c.ppb > 0 && !c.pef && c.unidade);
  const conta = {}; for (const c of comBase) conta[c.unidade] = (conta[c.unidade] || 0) + 1;
  const u = it.unidade || Object.keys(conta).sort((a, b) => conta[b] - conta[a])[0] || null;
  const naBase = comBase.filter((c) => c.unidade === u);
  // por kg/L/un sempre que a maioria das compras o permite; senão pelo preço da embalagem
  const porBase = !!it.unidade || (naBase.length > 0 && naBase.length * 2 >= boas.length);
  const linhas = porBase ? naBase : boas.filter((c) => c.pu > 0);
  const valor = (c) => (porBase ? c.ppb : c.pu);
  let fator = it.unidade ? Number(it.qtd_medida) || 0.5 : Number(it.quantidade) || 1;
  if (porBase && !it.unidade) {
    const tam = linhas.filter((c) => c.pu > 0).slice(0, 9).map((c) => c.pu / c.ppb);
    if (tam.length) fator *= mediana(tam); // tamanho habitual da embalagem, o mesmo para todos os mercados
  }
  const res = new Map();
  for (const c of linhas) { const r = res.get(c.loja) || res.set(c.loja, { v: [], data: c.data }).get(c.loja); if (r.v.length < REGRAS.ULTIMAS) r.v.push(valor(c)); }
  const pagos = [...res.values()].map((r) => mediana(r.v));
  const promos = porBase ? (it.promos || []).filter((p) => p.por_base > 0 && p.unidade_base === u && lojas.has(p.loja)) : [];
  if (!pagos.length) return null; // sem compras não há tamanho nem preço habitual com que comparar
  const habitual = mediana(pagos);
  const out = new Map();
  for (const [loja, r] of res) {
    const v = mediana(r.v), rz = v / habitual, igual = rz <= REGRAS.DISPERSAO && rz >= 1 / REGRAS.DISPERSAO;
    out.set(loja, { custo: (igual ? v : habitual) * fator, data: r.data, compara: igual });
  }
  for (const p of promos) {
    const custo = p.por_base * fator, ja = out.get(p.loja), rz = p.por_base / habitual;
    if (rz >= 1 || rz < 1 / REGRAS.DISPERSAO || (ja?.compara && ja.custo <= custo)) continue; // mais cara do que o habitual não é promoção
    out.set(p.loja, { custo, compara: true, promo: p });
  }
  // comprado lá, mas noutra unidade (pão ao quilo num, à unidade noutro): vende, só não dá para comparar
  for (const c of boas) if (!out.has(c.loja)) out.set(c.loja, { custo: habitual * fator, data: c.data, compara: false });
  return { habitual: habitual * fator, lojas: out };
}

// itens da lista (com .compras e .promos) → { mercados (melhor primeiro), dupla, semDados }
export function ondeIr(itens, lojasAtivas) {
  const lojas = new Set(lojasAtivas);
  const linhas = [], semDados = [];
  for (const it of itens) { const p = precosPorLoja(it, lojas); if (p) linhas.push({ id: it.id, nome: it.nome, ...p }); else semDados.push(it.nome); }
  const base = { total_itens: itens.length, com_dados: linhas.length, sem_dados: semDados, ativas: [...lojas] }; // ativas: onde a casa costuma ir, para escolher mesmo sem conselho
  if (linhas.length < REGRAS.MIN_PRODUTOS) return { ...base, mercados: [], dupla: null, empate: null };
  const avaliar = (grupo) => {
    let total = 0, faltam = 0; const its = [];
    for (const l of linhas) {
      const op = grupo.map((loja) => ({ loja, ...l.lojas.get(loja) })).filter((x) => x.custo != null).sort((a, b) => a.custo - b.custo)[0];
      total += op ? op.custo : l.habitual; if (!op) faltam += 1;
      its.push({ id: l.id, nome: l.nome, habitual: cent(l.habitual), ...(op ? { loja: op.loja, custo: cent(op.custo), data: op.data || null, compara: op.compara, promo: op.promo || null } : { falta: true }) });
    }
    return { total: cent(total), tem: linhas.length - faltam, faltam, nota: total + faltam * REGRAS.FALTA, itens: its };
  };
  const mercados = [...lojas].map((loja) => ({ loja, ...avaliar([loja]) })).filter((m) => m.tem > 0).sort((a, b) => a.nota - b.nota || b.tem - a.tem);
  // em quantos produtos cada mercado é o mais barato (só quando há mais do que um a vender)
  for (const m of mercados) m.mais_barato = linhas.filter((l) => { const x = l.lojas.get(m.loja); return x?.compara && [...l.lojas].some(([k, y]) => k !== m.loja && y.compara && y.custo > x.custo * 1.02) && ![...l.lojas].some(([, y]) => y.compara && y.custo < x.custo); }).length;
  let dupla = null;
  for (let i = 0; i < mercados.length; i++) for (let j = i + 1; j < mercados.length; j++) {
    const d = { lojas: [mercados[i].loja, mercados[j].loja], ...avaliar([mercados[i].loja, mercados[j].loja]) };
    if (d.nota + REGRAS.PARAGEM < mercados[0].nota && (!dupla || d.nota < dupla.nota)) dupla = d;
  }
  if (dupla) {
    const n = (l) => dupla.itens.filter((x) => x.loja === l).length;
    if (n(dupla.lojas[1]) > n(dupla.lojas[0])) dupla.lojas.reverse();
    dupla.poupa = cent(mercados[0].total - dupla.total); dupla.a_mais = dupla.tem - mercados[0].tem;
    delete dupla.nota;
  }
  // diferença pequena demais para mandar alguém a outro lado: diz-se que tanto faz
  const empate = mercados.length > 1 && mercados[1].nota - mercados[0].nota < REGRAS.EMPATE * mercados[0].nota ? mercados[1].loja : null;
  for (const m of mercados) delete m.nota;
  return { ...base, mercados, dupla, empate };
}
