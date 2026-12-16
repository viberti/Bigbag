-- 100: preços COM DATAS (promoções da semana e preço normal) de lojas que os publicam assim (2026-12-16).
-- Nascem com o Aldi PT: o site mostra já a promoção da semana que vem. Ficam FORA de
-- catalogo_produto.preco (que fica NULL nessas fontes) para nenhum ecrã mostrar como "preço de
-- hoje" uma promoção futura ou vencida. Ler sempre por v_preco_vigente. Aditiva.
CREATE TABLE IF NOT EXISTS catalogo_preco_datado (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  fonte VARCHAR(16) NOT NULL,
  sku_fonte VARCHAR(24) NOT NULL,
  tipo ENUM('normal','promocao') NOT NULL,
  preco DECIMAL(10,2) NOT NULL,
  preco_normal DECIMAL(10,2) NULL COMMENT 'preço riscado, quando a loja o mostra',
  preco_por_base DECIMAL(12,4) NULL,
  moeda VARCHAR(4) NOT NULL DEFAULT 'EUR',
  valido_de DATE NOT NULL,
  valido_ate DATE NULL COMMENT 'NULL = sem data de fim publicada',
  visto_em DATETIME NOT NULL COMMENT 'última colheita que ainda o viu no site',
  UNIQUE KEY uq_preco_datado (fonte, sku_fonte, tipo, valido_de, preco),
  KEY idx_vigencia (fonte, valido_de, valido_ate)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Em vigor HOJE. Sem data de fim só conta enquanto o site ainda o mostra (colheita semanal + folga).
CREATE OR REPLACE VIEW v_preco_vigente AS
SELECT * FROM catalogo_preco_datado
 WHERE valido_de <= CURDATE()
   AND (valido_ate >= CURDATE() OR (valido_ate IS NULL AND visto_em >= NOW() - INTERVAL 9 DAY));
