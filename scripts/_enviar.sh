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

# Impressão digital de tudo o que o servidor pode carregar: a pasta backend/ inteira menos os testes (o
# código também lê JSON de backend/data e backend/scripts). O servidor guarda a da versão que está A CORRER,
# em $NO_AR: igual → só mudaram telas ou documentos e reiniciar (uns 20 s a aquecer) não serve para nada.
NO_AR="$(dirname "$DEST")/.bigbag-no-ar"
impressao() {
  local l; l="$(git ls-tree "$1:backend" | awk -F'\t' '$2 != "test"')"
  # lista sem src/ = a conta falhou; nunca devolver uma marca "igual" por engano (deixava de reiniciar)
  [[ "$l" == *$'\tsrc'* ]] || return 1
  printf '%s' "$l" | git hash-object --stdin
}

# enviar <ref> <com frontend: 0|1>     REINICIAR=1 → reinicia sempre (ex.: mudou o .env)
enviar() {
  local ref="$1" front="$2" curto marca; curto="$(git rev-parse --short "$1^{commit}")"; marca="$(impressao "$1" || true)"
  [[ "$marca" =~ ^[0-9a-f]{40}$ ]] || { echo "ERRO: não consegui calcular a impressão do backend." >&2; exit 1; }
  echo "a enviar $ref ($curto) para $HOST:$DEST …"
  ssh "$HOST" "sudo -u dev rm -rf $STAGE && sudo -u dev mkdir -p $STAGE"
  git archive --format=tar "$ref" | ssh "$HOST" "sudo -u dev tar -x -C $STAGE"
  ssh "$HOST" "set -e
    # a marca sai ANTES de mexer nos ficheiros e só volta com o /health OK: um envio que falhe a meio
    # obriga sempre o seguinte a reiniciar
    reiniciar=1
    if [ '${REINICIAR:-0}' != '1' ] && [ \"\$(cat $NO_AR 2>/dev/null)\" = '$marca' ] && systemctl is-active -q bigbag-backend; then reiniciar=0; fi
    if [ \$reiniciar -eq 1 ]; then rm -f $NO_AR; fi
    sudo -u dev rsync -a --delete ${PROTEGIDOS[*]} $STAGE/ $DEST/
    sudo -u dev rm -rf $STAGE
    if [ \$reiniciar -eq 1 ]; then sudo -u dev npm --prefix $DEST/backend install --no-audit --no-fund -s; fi
    if [ $front -eq 1 ]; then
      sudo -u dev npm --prefix $DEST/frontend install --no-audit --no-fund -s
      (cd $DEST/frontend && sudo -u dev npm run build -s >/dev/null && echo 'frontend BUILT')
    fi
    if [ \$reiniciar -eq 1 ]; then sudo systemctl restart bigbag-backend; else echo 'backend igual ao que está no ar — NÃO reiniciado'; fi
    for i in 1 2 3 4 5 6; do sleep 2
      h=\$(curl -s -o /dev/null -w '%{http_code}' http://localhost:4200/health)
      if [ \"\$h\" = '200' ]; then echo '$marca' > $NO_AR; echo 'health OK — servidor em $ref ($curto)'; exit 0; fi
    done
    echo 'ERRO: /health não respondeu 200 — ver journalctl -u bigbag-backend' >&2; exit 1"
}
