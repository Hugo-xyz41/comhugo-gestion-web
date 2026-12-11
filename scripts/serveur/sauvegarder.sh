#!/usr/bin/env bash
# Sauvegarde de la base MariaDB et des pièces jointes de la lune où il est exécuté.
#   sauvegarder.sh [motif]     motif facultatif ajouté au nom (ex. avant-deploiement)
# Lancé chaque nuit par le cron ; conserve 30 jours. Le mot de passe ne passe jamais en ligne de commande.
set -euo pipefail
umask 077

RACINE="$HOME/comhugo-gestion"
DOSSIER="$RACINE/shared/sauvegardes"
CONSERVER_JOURS=30
MOTIF="${1:-nuit}"
mkdir -p "$DOSSIER"

URL="$(grep -E '^DATABASE_URL=' "$RACINE/shared/.env" | cut -d= -f2-)"
# mysql://utilisateur:motdepasse@hote:port/base
UTIL="$(printf '%s' "$URL" | sed -E 's#^mysql://([^:]+):.*#\1#')"
MDP="$(printf '%s' "$URL" | sed -E 's#^mysql://[^:]+:([^@]+)@.*#\1#')"
HOTE="$(printf '%s' "$URL" | sed -E 's#^mysql://[^@]+@([^:/]+).*#\1#')"
BASE="$(printf '%s' "$URL" | sed -E 's#^.*/([^/?]+).*$#\1#')"

IDENT="$(mktemp)"
trap 'rm -f "$IDENT"' EXIT
printf '[client]\nuser=%s\npassword=%s\nhost=%s\n' "$UTIL" "$MDP" "$HOTE" > "$IDENT"

HORODATAGE="$(date +%Y%m%d-%H%M%S)"
mysqldump --defaults-extra-file="$IDENT" --single-transaction --routines --triggers "$BASE" \
  | gzip -9 > "$DOSSIER/base-$HORODATAGE-$MOTIF.sql.gz"
tar -czf "$DOSSIER/fichiers-$HORODATAGE-$MOTIF.tar.gz" -C "$RACINE/shared" fichiers

# Vérification : l'archive doit être lisible et contenir la fin de sauvegarde MariaDB
gzip -t "$DOSSIER/base-$HORODATAGE-$MOTIF.sql.gz"
zcat "$DOSSIER/base-$HORODATAGE-$MOTIF.sql.gz" | tail -1 | grep -q "Dump completed" \
  || { echo "Sauvegarde incomplète : $HORODATAGE"; exit 1; }

find "$DOSSIER" -type f -mtime +"$CONSERVER_JOURS" -delete
echo "[$(date '+%Y-%m-%d %H:%M:%S')] Sauvegarde $HORODATAGE-$MOTIF terminée."

# Copie hors serveur pour la sauvegarde de la nuit (les copies de sécurité ponctuelles restent sur le serveur).
if [ "$MOTIF" = "nuit" ] && [ -x "$RACINE/bin/copier-hors-serveur.sh" ]; then
  "$RACINE/bin/copier-hors-serveur.sh" "$DOSSIER/base-$HORODATAGE-$MOTIF.sql.gz" "$DOSSIER/fichiers-$HORODATAGE-$MOTIF.tar.gz" \
    || echo "ATTENTION : la copie hors serveur a échoué (la sauvegarde locale est intacte)."
fi
