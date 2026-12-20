// Cupons dos cartões de cliente → BigBag (avisos na lista). Lê JSON por stdin; sem --gravar só mostra.
//   [{ "loja": "Continente", "cartao": "Ana", "cupons": [{ "desconto": 25, "texto": "EM AZEITE", "de": "AAAA-MM-DD", "ate": "AAAA-MM-DD", "por_ativar": false }] }]
// Cada bloco é a conta COMPLETA: o que já lá não está passa a atual=0 (nada se apaga). Bloco vazio é recusado:
// não dá para distinguir "sem cupons" de "a página não carregou"; os cupons caem sozinhos na validade.
import { readFileSync } from 'node:fs';
import { getPool, closePool } from '../src/db.js';
import { lerCupom } from '../src/normaliza/cuponsLista.js';

const gravar = process.argv.includes('--gravar');
const DIA = /^\d{4}-\d{2}-\d{2}$/;
const blocos = JSON.parse(readFileSync(0, 'utf8'));
for (const b of blocos) {
  if (!['Continente', 'Lidl'].includes(b.loja)) throw new Error(`loja desconhecida: ${b.loja}`);
  if (!b.cupons?.length) throw new Error(`${b.loja}: sem cupons, nada alterado`);
  for (const c of b.cupons) {
    if (!(c.desconto > 0 && c.desconto <= 100) || !c.texto || !DIA.test(c.ate) || (c.de && !DIA.test(c.de))) throw new Error(`cupom inválido: ${JSON.stringify(c)}`);
  }
}
const pool = getPool();
const con = await pool.getConnection();
try {
  await con.beginTransaction();
  for (const b of blocos) {
    const cartao = b.cartao || '';
    if (gravar) await con.query('UPDATE cupom SET atual = 0 WHERE loja = ? AND cartao = ?', [b.loja, cartao]);
    for (const c of b.cupons) {
      const l = lerCupom(c.texto);
      console.log(gravar ? 'GRAVADO' : 'GRAVARIA', b.loja, cartao, `${c.desconto}%`, c.texto, '→', [...l.produtos, ...l.marcas.map((m) => `marca ${m}`)].join(' | ') || '(sem produto)');
      if (gravar) await con.query(
        `INSERT INTO cupom (loja, cartao, desconto, texto, valido_de, valido_ate, por_ativar) VALUES (?,?,?,?,?,?,?)
         ON DUPLICATE KEY UPDATE desconto = VALUES(desconto), valido_de = VALUES(valido_de), por_ativar = VALUES(por_ativar), atual = 1, visto_em = NOW()`,
        [b.loja, cartao, c.desconto, c.texto.trim().slice(0, 200), c.de || null, c.ate, c.por_ativar ? 1 : 0]);
    }
  }
  await con.commit();
} catch (e) { await con.rollback(); throw e; } finally { con.release(); }
await closePool();
process.exit(0);
