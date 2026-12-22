-- 105: talão com leitura duvidosa conferido por uma pessoa (2026-12-22). Aditiva.
-- Confirmar põe needs_review=0 (os preços voltam a contar nas comparações); estas colunas dizem que foi
-- uma pessoa e não a soma a fechar, para a qualidade da leitura não parecer melhor do que é.
ALTER TABLE fatura
  ADD COLUMN revisto_em TIMESTAMP NULL DEFAULT NULL COMMENT 'quando alguém confirmou a leitura duvidosa',
  ADD COLUMN revisto_por VARCHAR(120) NULL DEFAULT NULL COMMENT 'quem confirmou';
