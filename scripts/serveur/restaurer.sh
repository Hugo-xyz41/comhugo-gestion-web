#!/usr/bin/env bash
# Restaure la base MariaDB à partir d'une sauvegarde de shared/sauvegardes/.
#   restaurer.sh base-AAAAMMJJ-HHMMSS-motif.sql.gz [fichiers-AAAAMMJJ-HHMMSS-motif.tar.gz]
# Étapes : maintenance → sauvegarde de l'état actuel → restauration → fin de maintenance → contrôle de santé.
# À n'utiliser qu'avec l'accord de Hugo (voir docs/05-sauvegardes-restauration.md).
set -euo pipefail
umask 077

RACINE="$HOME/comhugo-gestion"
DOSSIER="$RACINE/shared/sauvegardes"
SAUVEGARDE="${1:?Indiquer le fichier base-….sql.gz à restaurer}"
FICHIERS="${2:-}"
[ -f "$SAUVEGARDE" ] || SAUVEGARDE="$DOSSIER/$SAUVEGARDE"
[ -f "$SAUVEGARDE" ] || { echo "Sauvegarde introuvable : $1"; exit 1; }
gzip -t "$SAUVEGARDE"

URL="$(grep -E '^DATABASE_URL=' "$RACINE/shared/.env" | cut -d= -f2-)"
UTIL="$(printf '%s' "$URL" | sed -E 's#^mysql://([^:]+):.*#\1#')"
MDP="$(printf '%s' "$URL" | sed -E 's#^mysql://[^:]+:([^@]+)@.*#\1#')"
HOTE="$(printf '%s' "$URL" | sed -E 's#^mysql://[^@]+@([^:/]+).*#\1#')"
BASE="$(printf '%s' "$URL" | sed -E 's#^.*/([^/?]+).*$#\1#')"
IDENT="$(mktemp)"
trap 'rm -f "$IDENT"' EXIT
printf '[client]\nuser=%s\npassword=%s\nhost=%s\n' "$UTIL" "$MDP" "$HOTE" > "$IDENT"

"$RACINE/bin/maintenance.sh" on
"$RACINE/bin/sauvegarder.sh" avant-restauration

echo "Restauration de $(basename "$SAUVEGARDE")…"
# On vide d'abord la base (l'état actuel vient d'être sauvegardé) pour retrouver EXACTEMENT l'état sauvegardé,
# sans tables créées après la sauvegarde.
SUPPRESSIONS="$(mariadb --defaults-extra-file="$IDENT" -N "$BASE" -e \
  "SELECT CONCAT('DROP TABLE IF EXISTS \`', table_name, '\`;') FROM information_schema.tables WHERE table_schema = DATABASE();")"
{ echo "SET FOREIGN_KEY_CHECKS=0;"; printf '%s\n' "$SUPPRESSIONS"; echo "SET FOREIGN_KEY_CHECKS=1;"; } \
  | mariadb --defaults-extra-file="$IDENT" "$BASE"
gunzip -c "$SAUVEGARDE" | mariadb --defaults-extra-file="$IDENT" "$BASE"

if [ -n "$FICHIERS" ]; then
  [ -f "$FICHIERS" ] || FICHIERS="$DOSSIER/$FICHIERS"
  rm -rf "$RACINE/shared/fichiers.ancien" && mv "$RACINE/shared/fichiers" "$RACINE/shared/fichiers.ancien"
  tar -xzf "$FICHIERS" -C "$RACINE/shared"
  echo "Pièces jointes restaurées (ancienne version conservée dans shared/fichiers.ancien)."
fi

"$RACINE/bin/maintenance.sh" off
URL_APP="$(grep -E '^APP_URL=' "$RACINE/shared/.env" | cut -d= -f2-)"
# Certificat vérifié, sauf pour l'adresse technique *.universe.wf de la préproduction (auto-signée par o2switch).
OPTION=""; case "$URL_APP" in *.universe.wf*) OPTION="-k" ;; esac
for _ in 1 2 3 4 5 6; do
  sleep 5
  if curl $OPTION -fsS --max-time 30 "$URL_APP/api/sante" | grep -q '"statut":"ok"'; then echo "Restauration terminée, application en bonne santé."; exit 0; fi
done
echo "ATTENTION : l'application ne répond pas après la restauration."; exit 1
