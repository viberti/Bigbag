#!/usr/bin/env bash
# ROLLBACK do deploy. Modelo PUSH (netcup, desde 2026-07-01): reenvia a árvore de uma
# ref (tag/commit) do PC para o servidor e espelha — igual ao deploy.sh, mas de um ref
# antigo. NÃO reescreve história (a ref de origem fica intacta). Migrações NÃO fazem
# rollback: são aditivas por regra (CLAUDE.md) — código antigo convive com colunas novas.
#   uso:  bash scripts/rollback.sh v0.0.133.0        (ou um hash)
#         bash scripts/rollback.sh v0.0.133.0 -f     (também rebuild do frontend)
set -euo pipefail
cd "$(dirname "$0")/.."

source scripts/_enviar.sh     # o mesmo envio do deploy, com as mesmas proteções
REF="${1:?uso: rollback.sh <tag|commit> [-f]}"
FRONT=0; [[ "${2:-}" == "-f" ]] && FRONT=1

git rev-parse -q --verify "$REF^{commit}" >/dev/null || { echo "ref '$REF' não existe no repo local (git fetch --tags?)." >&2; exit 1; }

read -r -p "Rollback do SERVIDOR para '$REF'$([[ $FRONT == 1 ]] && echo " (com rebuild do frontend)"). Confirmas? [s/N] " ok
[[ "$ok" == "s" || "$ok" == "S" ]] || { echo "cancelado."; exit 1; }

enviar "$REF" "$FRONT"
echo "NOTA: o próximo deploy normal (deploy.sh) volta a pôr o servidor no topo do ramo."
