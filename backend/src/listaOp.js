// Operações da lista que SOMAM (adicionar, +/-) feitas UMA só vez, mesmo que o telefone as reenvie por a
// resposta se ter perdido (rede fraca no mercado). `op` = id gerado no telefone, igual em todos os reenvios.
// Sem `op` (clientes antigos) faz-se sempre, como antes.
export const opValida = (v) => (typeof v === 'string' && /^[\w-]{8,64}$/.test(v) ? v : null);

// Corre `fazer(ligacao)` → { id, ... } na MESMA transação que regista a operação: ou ficam as duas, ou nenhuma.
// Dois envios em simultâneo: o 2.º espera pelo 1.º na chave primária e depois lê o resultado dele.
export async function umaVez(pool, op, fazer) {
  const chave = opValida(op);
  if (!chave) return fazer(pool);
  const c = await pool.getConnection();
  try {
    await c.beginTransaction();
    const [r] = await c.query('INSERT IGNORE INTO lista_op (op) VALUES (?)', [chave]);
    if (!r.affectedRows) {
      const [[ja]] = await c.query('SELECT item_id FROM lista_op WHERE op = ?', [chave]);
      await c.commit();
      return { id: ja?.item_id ?? null, consolidado: true, repetida: true };
    }
    const feito = await fazer(c);
    await c.query('UPDATE lista_op SET item_id = ? WHERE op = ?', [feito?.id ?? null, chave]);
    await c.commit();
    return feito;
  } catch (e) { await c.rollback().catch(() => {}); throw e; } finally { c.release(); }
}
