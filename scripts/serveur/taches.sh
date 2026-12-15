#!/usr/bin/env bash
# Lancé par le cron de la lune toutes les 15 minutes : demande à l'application d'exécuter ses tâches planifiées
# (calcul des rappels du matin…). L'application décide elle-même si c'est l'heure et ne fait rien deux fois.
# Le secret n'apparaît jamais en ligne de commande (fichier d'en-tête temporaire, lisible par la lune seule).
set -euo pipefail
umask 077

RACINE="$HOME/comhugo-gestion"
ENV="$RACINE/shared/.env"
valeur() { grep -E "^$1=" "$ENV" | head -1 | cut -d= -f2- | sed -E 's/^"(.*)"$/\1/'; }

[ -e "$RACINE/shared/MAINTENANCE" ] && exit 0
[ -e "$RACINE/courante" ] || exit 0

# Protections du serveur (https forcé, PHP et fichiers cachés refusés) et droits des dossiers : sans effet si déjà en place.
"$RACINE/bin/securiser-htaccess.sh" || true
chmod 700 "$RACINE/bin" "$RACINE/depot" "$RACINE/journaux" "$RACINE/construction" "$RACINE/shared" 2>/dev/null || true
chmod 600 "$RACINE/shared/.env" "$RACINE"/journaux/*.log 2>/dev/null || true

URL="$(valeur APP_URL)"
ENTETE="$(mktemp)"
trap 'rm -f "$ENTETE"' EXIT
printf 'Authorization: Bearer %s\n' "$(valeur CRON_SECRET)" > "$ENTETE"

OPTIONS=(--silent --show-error --max-time 120 --request POST --header "@$ENTETE")
# La préproduction utilise un certificat auto-signé ; la production, un certificat valide vérifié.
[ "$(valeur APP_ENV)" = "preproduction" ] && OPTIONS+=(--insecure)

if ! REPONSE="$(curl "${OPTIONS[@]}" --write-out '\n%{http_code}' "${URL%/}/api/taches")"; then
  echo "[$(date '+%Y-%m-%d %H:%M:%S')] Tâches : application injoignable."
  exit 1
fi
CODE="${REPONSE##*$'\n'}"
CORPS="${REPONSE%$'\n'*}"
if [ "$CODE" != "200" ]; then
  echo "[$(date '+%Y-%m-%d %H:%M:%S')] Tâches : réponse $CODE."
  exit 1
fi
# On ne journalise que les exécutions réelles (pas les « déjà fait aujourd'hui »).
if printf '%s' "$CORPS" | grep -q '"lance":true'; then
  echo "[$(date '+%Y-%m-%d %H:%M:%S')] Tâches : $CORPS"
fi
