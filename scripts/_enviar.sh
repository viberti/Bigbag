#!/usr/bin/env bash
# Parte COMUM de deploy.sh e rollback.sh (usar com `source`): enviar uma ref ao servidor e espelhá-la.
# Vive num sítio só porque o rollback tinha uma cópia antiga da lista de proteções: sem o filtro do
# .gitignore, voltar atrás apagava do servidor o que lá é gerado (fretes_gratis.json, token do Lidl).
HOST=netcup-prod             # alias SSH do servidor (user root, Debian); ~/.ssh/config
DEST=/home/dev/bigbag        # árvore do projeto no servidor (dono: dev)
STAGE="$(dirname "$DEST")/.bigbag-stage"   # FORA de $DEST, senão o --delete auto-apaga-se

# O que o espelho NUNCA apaga. `:- .gitignore` = tudo o que o git ignora é gerado no servidor; mas as
# regras lidas são as do .gitignore que JÁ está no servidor, e uma ref antiga pode não ter lá a linha —
# por isso os ficheiros gerados conhecidos vão também por extenso.
PROTEGIDOS=(
  "--filter=':- .gitignore'"
  "--exclude='/backend/scripts/fretes_gratis.json'" "--exclude='/backend/.lidlplus_token'"
  "--exclude='.env'" "--exclude='.env.*'" "--exclude='node_modules/'"
  "--exclude='/frontend/dist'" "--exclude='/frontend/dist.bak-*'"
  "--exclude='/backend/uploads'" "--exclude='/logs'" "--exclude='/bigbag.db'"
  "--exclude='/Notas pessoais'"
)

# enviar <ref> <com frontend: 0|1>
enviar() {
  local ref="$1" front="$2" curto; curto="$(git rev-parse --short "$1^{commit}")"
  echo "a enviar $ref ($curto) para $HOST:$DEST …"
  ssh "$HOST" "sudo -u dev rm -rf $STAGE && sudo -u dev mkdir -p $STAGE"
  git archive --format=tar "$ref" | ssh "$HOST" "sudo -u dev tar -x -C $STAGE"
  ssh "$HOST" "set -e
    sudo -u dev rsync -a --delete ${PROTEGIDOS[*]} $STAGE/ $DEST/
    sudo -u dev rm -rf $STAGE
    sudo -u dev npm --prefix $DEST/backend install --no-audit --no-fund -s
    if [ $front -eq 1 ]; then
      sudo -u dev npm --prefix $DEST/frontend install --no-audit --no-fund -s
      (cd $DEST/frontend && sudo -u dev npm run build -s >/dev/null && echo 'frontend BUILT')
    fi
    sudo systemctl restart bigbag-backend
    for i in 1 2 3 4 5 6; do sleep 2
      h=\$(curl -s -o /dev/null -w '%{http_code}' http://localhost:4200/health)
      if [ \"\$h\" = '200' ]; then echo 'health OK — servidor em $ref ($curto)'; exit 0; fi
    done
    echo 'ERRO: /health não respondeu 200 — ver journalctl -u bigbag-backend' >&2; exit 1"
}
