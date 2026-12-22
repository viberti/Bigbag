// Talões digitais do site do Lidl → BigBag (tarefa diária no PC; a página é lida no navegador, com a sessão do dono).
//   --ultimos             mostra "dia total" dos talões Lidl dos últimos 60 dias (para saber quais faltam)
//   < talões.json         ensaio: valida e diz o que faria, sem gravar
//   --gravar < talões.json   grava os que faltam (JSON = lista no formato de src/ingest/lidlSite.js)
// Talão repetido (já fotografado ou já importado) nunca entra duas vezes.
import { readFileSync } from 'node:fs';
import { getPool } from '../src/db.js';
import { talaoDoSite } from '../src/ingest/lidlSite.js';
import { distribuirDesconto, validarLinhas } from '../src/ingest/reconcile.js';
import { persistirFatura, duplicadaPeloQr } from '../src/ingest/persist.js';
import { posPersistencia } from '../src/ingest/processarNota.js';
import { extrairFormato, precoPorBase } from '../src/normaliza/formato.js';

const pool = getPool();
let falhas = 0;
if (process.argv.includes('--ultimos')) {
  const [r] = await pool.query(`SELECT f.data_compra d, f.total_impresso t FROM fatura f JOIN loja l ON l.id = f.loja_id
    WHERE l.cadeia = 'Lidl' AND f.data_compra >= CURDATE() - INTERVAL 60 DAY ORDER BY f.data_compra`);
  for (const x of r) console.log(x.d, Number(x.t).toFixed(2));
} else {
  const gravar = process.argv.includes('--gravar');
  for (const t of JSON.parse(readFileSync(0, 'utf8'))) {
    const rotulo = `${t.instante} ${t.total}`;
    try {
      const d = talaoDoSite(t);
      const rec = distribuirDesconto(d.itens, { descontoGlobal: 0, totalImpresso: d.total_impresso });
      const inc = validarLinhas(d.itens);
      if (!rec.extracaoBate || inc.length) throw new Error('não reconcilia');
      const ja = await duplicadaPeloQr(pool, { nif: d.loja.nif, dia: d.data_compra.slice(0, 10), numero: d.numero_fatura, atcud: d.atcud, total: d.total_impresso });
      if (ja) { console.log('JÁ EXISTE', rotulo, `#${ja.id}`); continue; }
      if (!gravar) { console.log('GRAVARIA', rotulo, d.itens.length, 'itens'); continue; }
      const itens = rec.itens.map((it) => ({
        ...it,
        preco_por_base: it.is_non_product ? null : precoPorBase({ preco_liquido: it.preco_liquido, quantidade: it.quantidade },
          extrairFormato([it.descricao_original, it.linha_peso].filter(Boolean).join(' '))),
      }));
      const r = await persistirFatura(pool, { ...d, itens, desconto_global: rec.descontoGlobal }, { // inclui o cupão que vinha espalhado pelas linhas
        metodo: null, origemCaptura: 'lidlplus', atcud: d.atcud, // sem foto nem IA na leitura
        totalReconciliado: rec.totalReconciliado, discrepancia: rec.discrepancia, extracaoJson: { origem: 'lidl.pt', ...d },
      });
      if (r.duplicada) { console.log('JÁ EXISTE', rotulo, `#${r.fatura_id}`); continue; }
      const { listaRec } = await posPersistencia(pool, r.fatura_id, { cadeia: 'Lidl' });
      console.log('GRAVADO', rotulo, `#${r.fatura_id}`, r.n_itens, 'itens; saíram da lista:', listaRec?.comprados?.join(', ') || 'nada');
    } catch (e) { falhas++; console.log('FALHOU', rotulo, e.message); }
  }
}
process.exit(falhas ? 1 : 0);
