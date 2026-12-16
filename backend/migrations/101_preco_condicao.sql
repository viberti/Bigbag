-- 101: preço que só vale com uma condição ("Lidl Plus") não se confunde com o preço de prateleira (2026-12-16).
-- Aditiva. A vista é recriada porque o `SELECT *` fixa as colunas no momento da criação.
ALTER TABLE catalogo_preco_datado ADD COLUMN condicao VARCHAR(40) NULL COMMENT 'NULL = para todos; ex.: Lidl Plus' AFTER preco_por_base;
CREATE OR REPLACE VIEW v_preco_vigente AS
SELECT * FROM catalogo_preco_datado
 WHERE valido_de <= CURDATE()
   AND (valido_ate >= CURDATE() OR (valido_ate IS NULL AND visto_em >= NOW() - INTERVAL 9 DAY));
