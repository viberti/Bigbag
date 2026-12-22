#!/usr/bin/env bash
# BACKUP da BD app_bigbag (revisão de metodologia 2026-06-12 — era a lacuna nº1:
# meses de talões reais sem backup; os e2e correm contra esta BD).
# Corre NO SERVIDOR como user dev (cron diário 04:10 + à mão antes de migrações
# arriscadas). Retenção 14 dias. Valida o dump (gzip -t + marcador final do
# mysqldump) — backup que não valida é apagado e o erro fica no log.
#   uso:  bash /home/dev/bigbag/scripts/backup_db.sh
#   sem apagar cópias antigas:  SEM_LIMPEZA=1 bash …/backup_db.sh
#   restaurar (runbook): gunzip < FICHEIRO | mysql -u$DB_USER -p... app_bigbag
set -euo pipefail
# o cron só procura em /usr/bin:/bin, e o mysqldump deste servidor (wrapper do docker) está em /usr/local/bin:
# à mão funcionava e às 04:10 não (21 e 22-12-2026)
export PATH="/usr/local/bin:$PATH"
cd /   # o cwd herdado do sudo pode ser ilegível p/ o dev (matou a 1.ª corrida no find)
ENV=/home/dev/bigbag/backend/.env
DIR=/home/dev/backups/bigbag
set -a; source "$ENV"; set +a
mkdir -p "$DIR"; chmod 700 "$DIR"

F="$DIR/app_bigbag_$(date +%Y%m%d_%H%M%S).sql.gz"
trap 'rm -f "$F"' ERR   # falha a meio não deixa dump parcial na retenção
# MYSQL_PWD evita a password no ps; --single-transaction = dump consistente sem
# locks (InnoDB); --no-tablespaces: o MySQL 8 exige PROCESS global p/ tablespaces
# e o user bigbag é confinado a app_bigbag.* DE PROPÓSITO (isolamento do host).
MYSQL_PWD="$DB_PASSWORD" mysqldump -u "$DB_USER" -h "${DB_HOST:-127.0.0.1}" \
  --single-transaction --quick --no-tablespaces --routines --triggers "$DB_NAME" | gzip > "$F"
chmod 600 "$F"

# validação: gzip íntegro E o mysqldump terminou ("Dump completed" no fim)
if ! gunzip -t "$F" || ! gunzip -c "$F" | tail -1 | grep -q "Dump completed"; then
  echo "ERRO: backup inválido — removido: $F" >&2
  rm -f "$F"
  exit 1
fi

# retenção local: 14 dias
[[ -n "${SEM_LIMPEZA:-}" ]] || find "$DIR" -name 'app_bigbag_*.sql.gz' -mtime +14 -delete
echo "backup OK: $F ($(du -h "$F" | cut -f1)) · $(ls "$DIR" | wc -l) na retenção local"

# ── OFF-SITE (Cloudflare R2, 2026-06-13): o backup local vive no MESMO disco do
# servidor — não protege de morte do VPS. Encripta client-side (gpg simétrico,
# passphrase no .env E no doc privado do PC do dono — o R2 só vê blobs opacos)
# e envia por rclone. Gracioso: sem remote configurado, avisa e não falha (o
# backup local continua válido). Retenção remota: 90 dias E o que couber no teto.
RCLONE=/home/dev/bin/rclone
REMOTO=r2:bigbag-backups
# TETO de gasto (pedido do dono, 2026-06-13): o R2 não tem hard-cap nativo — este é o
# nosso (5 GB = metade do free tier). Até 2026-12-20 o teto RECUSAVA o envio; com dumps de
# centenas de MB × 90 dias isso parava o off-site em poucos dias → agora saem as cópias
# mais antigas, sempre DEPOIS de a nova estar lá, e ficam pelo menos 3.
TETO=5368709120
MANTER=3
podar_remoto() {
  local lista total n nome tam
  lista=$("$RCLONE" lsf --files-only --format ps --separator ';' "$REMOTO" | grep '^app_bigbag_' | sort)
  total=$(awk -F';' '{t+=$2} END {printf "%.0f", t}' <<< "$lista")
  n=$(wc -l <<< "$lista")
  while IFS=';' read -r nome tam; do
    if (( total <= TETO || n <= MANTER )); then break; fi
    "$RCLONE" deletefile "$REMOTO/$nome"
    total=$((total - tam)); n=$((n - 1))
  done <<< "$lista"
  if (( total > TETO )); then echo "AVISO: off-site com $((total/1024/1024)) MB, acima do teto, com só $n cópias" >&2; fi
}
if [[ -n "${BACKUP_GPG_PASS:-}" ]] && "$RCLONE" listremotes 2>/dev/null | grep -q '^r2:'; then
  G="$F.gpg"
  trap 'rm -f "$G"' ERR   # daqui em diante o local já é válido: uma falha no envio não o apaga
  gpg --batch --yes --symmetric --cipher-algo AES256 --passphrase "$BACKUP_GPG_PASS" -o "$G" "$F"
  TAM=$(stat -c %s "$G")
  if (( TAM * MANTER > TETO )); then
    rm -f "$G"
    echo "TETO: dump de $((TAM/1024/1024)) MB não cabe $MANTER vezes em 5 GB — upload RECUSADO; investigar" >&2
    exit 1
  fi
  "$RCLONE" copyto "$G" "$REMOTO/$(basename "$G")" --s3-no-check-bucket
  # só se apaga o antigo com o novo confirmado lá, inteiro
  [[ "$("$RCLONE" lsf --format s "$REMOTO/$(basename "$G")")" == "$TAM" ]] || { rm -f "$G"; echo "ERRO: off-site não confirmado" >&2; exit 1; }
  rm -f "$G"  # o .gpg local é só veículo; o claro fica na retenção local
  if [[ -z "${SEM_LIMPEZA:-}" ]]; then
    "$RCLONE" delete "$REMOTO/" --min-age 90d || true
    podar_remoto
  fi
  echo "off-site OK: $REMOTO/$(basename "$G") · $("$RCLONE" lsf "$REMOTO/" | wc -l) no R2"
else
  echo "off-site: remote r2 não configurado (rclone config) — só backup local"
fi
