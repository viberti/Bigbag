-- 104: operações da lista já feitas, para um reenvio não somar duas vezes (2026-12-22). Aditiva.
-- Rede fraca: o servidor grava, a resposta perde-se e o telefone envia de novo. O telefone manda o mesmo
-- `op` nas duas vezes; a 2.ª encontra-o aqui e devolve o resultado da 1.ª. Só "adicionar" e "+/-" (os que somam).
CREATE TABLE IF NOT EXISTS lista_op (
  op VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY COMMENT 'id gerado no telefone, igual nos reenvios',
  item_id BIGINT NULL COMMENT 'lista_item.id que resultou',
  criado_em TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
