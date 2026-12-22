-- 106: id de envio do talão, gerado no telefone e igual em todos os reenvios (2026-12-22). Aditiva.
-- O telefone passa a reenviar sozinho: se a 1.ª vez chegou e só a resposta se perdeu, a 2.ª recebe o mesmo
-- job em vez de criar outra leitura (paga, e que aparecia como "talão repetido"). NULL = app antiga.
ALTER TABLE fatura_job
  ADD COLUMN envio VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NULL DEFAULT NULL COMMENT 'id do envio, igual nos reenvios',
  ADD UNIQUE KEY uq_envio (usuario_id, envio);
