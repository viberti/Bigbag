// O quadro tocado voa para a lista (dono, 2026-12-23: "põe o item na lista com um movimento legal"): levanta-se, faz uma curva e pousa no seu
// lugar, que cresce um pouco ao recebê-lo. Só enfeite: o item já está gravado quando o voo começa, e os toques seguintes não esperam.
const VOO_MS = 560, POUSO_MS = 240;
export function voar({ id, de, copia }, rolo) {
  if (!copia.animate || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
  const raiz = rolo.closest('.v2'), sel = CSS.escape(id), area = rolo.getBoundingClientRect();
  const naLista = rolo.querySelector(`[data-id="${sel}"]`), r = naLista?.getBoundingClientRect();
  const mini = raiz.querySelector(`[data-mini="${sel}"]`);
  const alvo = mini || (r && r.bottom > area.top + 20 && r.top < area.bottom - 20 ? naLista : null);
  const p = alvo ? alvo.getBoundingClientRect() : { left: area.left + area.width / 2 - 30, top: area.top - 60, width: 60, height: 60 };
  const linha = p.width > de.width * 1.8; // visão "nomes": pousa no começo da linha
  const x = (linha ? p.left + 30 : p.left + p.width / 2) - (de.left + de.width / 2), y = p.top + p.height / 2 - (de.top + de.height / 2);
  const s = linha ? 0.3 : p.width / de.width, giro = x > 0 ? 7 : -7;
  copia.className = 'fq fq-a voo'; copia.setAttribute('aria-hidden', 'true'); copia.tabIndex = -1;
  Object.assign(copia.style, { left: `${de.left}px`, top: `${de.top}px`, width: `${de.width}px`, height: `${de.height}px` });
  raiz.appendChild(copia);
  const fim = () => copia.remove();
  copia.animate([
    { transform: 'translate(0,0) scale(1)', easing: 'cubic-bezier(.2,.8,.4,1)' },
    { transform: `translate(${x * 0.05}px,${y * 0.05 - 10}px) scale(1.14) rotate(${giro}deg)`, offset: 0.26, easing: 'cubic-bezier(.5,0,.8,.6)' },
    { transform: `translate(${x * 0.4}px,${y * 0.68}px) scale(${(1.1 + s) / 2}) rotate(${giro / 2}deg)`, offset: 0.7, easing: 'cubic-bezier(.2,.5,.3,1)' },
    { transform: `translate(${x}px,${y}px) scale(${s}) rotate(0deg)` },
  ], { duration: VOO_MS, fill: 'forwards' }).onfinish = fim;
  setTimeout(fim, VOO_MS + 400); // separador escondido a meio do voo
  const total = VOO_MS + POUSO_MS, chega = VOO_MS / total;
  alvo?.animate([{ opacity: 0, transform: 'scale(.9)' }, { opacity: 0, transform: 'scale(.9)', offset: chega - 0.02 }, { opacity: 1, transform: 'scale(1.1)', offset: chega + 0.1 }, { opacity: 1, transform: 'scale(1)' }], { duration: total });
}
