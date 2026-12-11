#!/usr/bin/env bash
# PRODUCTION UNIQUEMENT — lancé par le cron de la lune toutes les 5 minutes.
# Met en ligne la dernière version PUBLIÉE par Hugo sur GitHub (étiquette « vX.Y.Z » créée par « Publier une version »).
# Une version qui a échoué n'est pas retentée automatiquement.
set -euo pipefail

RACINE="$HOME/comhugo-gestion"
DEPOT="$RACINE/depot"
[ -e "$RACINE/shared/MAINTENANCE" ] && exit 0   # pas de mise en ligne pendant une maintenance
[ -d "$DEPOT/.git" ] || git clone --quiet "git@github.com:Hugo-xyz41/comhugo-gestion-web.git" "$DEPOT"
git -C "$DEPOT" fetch --quiet --prune --tags --force origin

DERNIERE="$(git -C "$DEPOT" tag -l 'v*' --sort=-v:refname | head -1)"
[ -n "$DERNIERE" ] || exit 0
[ "$DERNIERE" = "$(cat "$RACINE/version-active" 2>/dev/null || true)" ] && exit 0
[ "$DERNIERE" = "$(cat "$RACINE/version-echouee" 2>/dev/null || true)" ] && exit 0

mkdir -p "$RACINE/journaux"
if "$RACINE/bin/deployer.sh" "$DERNIERE" >> "$RACINE/journaux/deploiements.log" 2>&1; then
  rm -f "$RACINE/version-echouee"
else
  echo "$DERNIERE" > "$RACINE/version-echouee"
fi
