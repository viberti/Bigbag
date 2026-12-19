-- 102: QR fiscal do talão, lido no telefone (2026-12-19). Aditiva.
-- fatura_job.qr = texto do QR enviado com a foto; fatura.atcud = código único do documento (dedup exata).
ALTER TABLE fatura_job ADD COLUMN qr VARCHAR(1000) NULL COMMENT 'texto do QR fiscal lido no telefone' AFTER mime;
ALTER TABLE fatura ADD COLUMN atcud VARCHAR(70) NULL COMMENT 'código único do documento (QR fiscal)' AFTER numero_fatura;
ALTER TABLE fatura ADD INDEX idx_fatura_atcud (atcud);
