-- 107 — DESPENSA também com produtos SEM código de barras (dono, 2026-12-23): só cerca de um terço dos produtos comprados tem
-- código conhecido. Uma linha é um código (como até aqui) OU um produto da casa (sku_id). Não-destrutivo: nenhuma linha muda.
ALTER TABLE despensa
  MODIFY ean VARCHAR(20) NULL,
  ADD COLUMN sku_id BIGINT UNSIGNED NULL AFTER ean,
  ADD UNIQUE KEY uniq_sku (sku_id);
