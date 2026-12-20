-- 103: cupons dos cartões de cliente, para avisar na lista de compras (2026-12-20). Aditiva.
-- Cada leitura traz TODOS os cupons de uma loja+cartão: os que deixaram de aparecer (usados, retirados) ficam atual=0.
CREATE TABLE IF NOT EXISTS cupom (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  loja VARCHAR(40) NOT NULL COMMENT 'cadeia: Continente, Lidl',
  cartao VARCHAR(40) NOT NULL DEFAULT '' COMMENT 'de quem é o cartão; vazio = o da casa',
  desconto TINYINT UNSIGNED NOT NULL COMMENT 'percentagem',
  texto VARCHAR(200) NOT NULL COMMENT 'como a loja o escreve',
  valido_de DATE NULL,
  valido_ate DATE NOT NULL,
  por_ativar TINYINT(1) NOT NULL DEFAULT 0 COMMENT '1 = só vale depois de ativado no app da loja',
  atual TINYINT(1) NOT NULL DEFAULT 1 COMMENT '0 = já não aparece na conta',
  visto_em TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_cupom (loja, cartao, texto, valido_ate),
  KEY idx_validade (atual, valido_ate)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
