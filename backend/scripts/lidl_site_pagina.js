// Corre NA PÁGINA https://www.lidl.pt/mre/purchase-history com a sessão do dono (ferramenta de navegador). SÓ LEITURA:
// não ativa cupons. Trocar JA pelos "dia total" de `importar_lidl_site.mjs --ultimos`.
// Devolve { cupons, novos } — `novos` é o JSON que o importador recebe; nunca traz NIF do comprador nem cartão.
const JA = new Set([/* '2026-12-16 30.70', … */]);
const ler = async (u) => { const r = await fetch(u); const t = await r.text(); try { return JSON.parse(t); } catch { throw new Error(`SESSÃO? ${u} devolveu ${r.status} sem dados`); } };
const promo = await ler('/prm/api/v1/PT/promotionslist?language=pt-PT');
const cupons = promo.sections.flatMap((s) => s.promotions).map((p) => `${p.offer} | ${p.title} | ${p.description} | até ${p.endValidityDate.slice(0, 10)}${p.isActivated ? ' | ATIVADO' : ''}`);
const limite = new Date(Date.now() - 55 * 864e5).toISOString();
const novos = [];
for (let pagina = 1, ha = true; ha && pagina <= 6; pagina++) {
  const l = await ler(`/mre/api/v1/tickets?country=PT&page=${pagina}`);
  for (const i of l.items) {
    if (i.date < limite) { ha = false; break; }
    const { ticket } = await ler(`/mre/api/v1/tickets/${i.id}?country=PT&languageCode=pt-PT`);
    const html = ticket.htmlPrintedReceipt;
    const qr = /A:503340855\*[^"<]*?\*F:(\d{8})\*G:([^*]+)\*H:([^*]+)\*[^"<]*?\*O:([\d.]+)/.exec(html);
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const pago = /Total\s+(\d+,\d\d)/.exec([...doc.querySelectorAll('span[id^=purchase_summary]')].map((s) => s.textContent).join(' '));
    const total = pago ? Number(pago[1].replace(',', '.')) : Number(qr?.[4]);
    if (JA.has(`${ticket.date.slice(0, 10)} ${total.toFixed(2)}`)) continue;
    const porLinha = new Map(), nome = new Map();
    doc.querySelectorAll('span[id^=purchase_list_line]').forEach((s) => {
      porLinha.set(s.id, (porLinha.get(s.id) || '') + s.textContent);
      if (s.dataset.artDescription) nome.set(s.id, s.dataset.artDescription);
    });
    // "PAO C/NOZES TRIGO SA  2,39 x 2": com quantidade o nome vem cortado → usa o nome inteiro do artigo
    const linhas = [...porLinha].map(([id, t]) => {
      const x = t.replace(/\s+/g, ' ').trim(), m = /^(.+?) (\d+,\d\d x \d+ \d+,\d\d [ABCDF])$/.exec(x), n = nome.get(id);
      return m && n?.startsWith(m[1]) ? `${n} ${m[2]}` : x;
    }).filter(Boolean);
    novos.push({ instante: ticket.date.slice(0, 19), numero: qr?.[2], atcud: qr?.[3], total, linhas });
  }
}
({ cupons, novos });
