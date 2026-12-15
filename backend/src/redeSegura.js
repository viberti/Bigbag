// Abrir um URL que veio do UTILIZADOR (importar receita): só a internet pública. Sem isto, um link
// (ou um redirecionamento) podia fazer o servidor pedir endereços internos dele próprio.
// A verificação é feita no IP a que a ligação se vai mesmo fazer (no `lookup`), e em cada salto.
import dns from 'node:dns';
import net from 'node:net';
import { Agent, fetch as fetchUndici } from 'undici';

const bloqueados = new net.BlockList();
for (const [ip, bits] of [['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16],
  ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['224.0.0.0', 4], ['240.0.0.0', 4]]) bloqueados.addSubnet(ip, bits, 'ipv4');

export function ipPublico(ip) {
  const v = net.isIP(ip);
  if (v === 4) return !bloqueados.check(ip, 'ipv4');
  // IPv6: só o espaço global unicast (2000::/3), fora os túneis que embrulham um IPv4 (2002::/16, 2001:0::/32)
  if (v === 6) return /^[23][0-9a-f]{3}:/i.test(ip) && !/^2002:/i.test(ip) && !/^2001:(0{0,4}):/i.test(ip);
  return false;
}

const agente = new Agent({
  connect: {
    lookup(host, opts, cb) {
      dns.lookup(host, { ...opts, all: true }, (err, ends) => {
        if (err) return cb(err);
        const ok = ends.filter((e) => ipPublico(e.address));
        if (!ok.length) return cb(new Error('endereço não permitido'));
        return opts.all ? cb(null, ok) : cb(null, ok[0].address, ok[0].family);
      });
    },
  },
});

export function validarUrl(u) {
  const url = new URL(u);
  if (!/^https?:$/.test(url.protocol) || (url.port && !['80', '443'].includes(url.port))) throw new Error('endereço não permitido');
  const host = url.hostname.replace(/^\[|\]$/g, '');
  if (net.isIP(host) && !ipPublico(host)) throw new Error('endereço não permitido'); // IP literal não passa pelo lookup
  return url;
}

// Devolve { url, texto } seguindo até 5 redirecionamentos e lendo no máximo `maxBytes`.
export async function abrirPagina(endereco, { headers = {}, timeoutMs = 13000, maxBytes = 5_000_000 } = {}) {
  const signal = AbortSignal.timeout(timeoutMs);
  let url = validarUrl(endereco);
  for (let salto = 0; salto <= 5; salto++) {
    const r = await fetchUndici(url.href, { headers, redirect: 'manual', signal, dispatcher: agente });
    const para = r.status >= 300 && r.status < 400 ? r.headers.get('location') : null;
    if (para) { await r.body?.cancel(); url = validarUrl(new URL(para, url).href); continue; }
    const partes = []; let n = 0;
    for await (const p of r.body || []) {
      partes.push(p); n += p.length;
      if (n >= maxBytes) break;
    }
    return { url: url.href, texto: Buffer.concat(partes).toString('utf8') };
  }
  throw new Error('demasiados redirecionamentos');
}
