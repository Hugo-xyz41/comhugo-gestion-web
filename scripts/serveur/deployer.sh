#!/usr/bin/env bash
# Met en ligne une version de COM'HUGO GESTION WEB sur la lune où il est exécuté.
#
#   deployer.sh <branche|étiquette>   récupère, teste, compile et active cette version
#   deployer.sh --precedente           revient à la version active précédente
#
# Le serveur RÉCUPÈRE le code sur GitHub (clé en lecture seule) : aucune connexion entrante n'est nécessaire.
# Installé dans ~/comhugo-gestion/bin/ (voir docs/03-deploiement.md).
set -euo pipefail

RACINE="$HOME/comhugo-gestion"
DEPOT_URL="git@github.com:Hugo-xyz41/comhugo-gestion-web.git"
GARDER=5
export PATH="/opt/alt/alt-nodejs22/root/usr/bin:$PATH"
export NODE_OPTIONS="--max-old-space-size=2048"
export UV_THREADPOOL_SIZE=2   # limite de fils d'exécution des lunes o2switch
export NEXT_TELEMETRY_DISABLED=1

journal() { echo "[$(date '+%Y-%m-%d %H:%M:%S')] $*"; }

exec 9>"$RACINE/.verrou-deploiement"
flock -n 9 || { journal "Un déploiement est déjà en cours."; exit 1; }

url_application() { grep -E '^APP_URL=' "$RACINE/shared/.env" | cut -d= -f2-; }

# « app » est un dossier FIXE (déclaré dans cPanel) contenant lanceur.js ;
# « courante » est le lien vers la version active, suivi par le lanceur à chaque démarrage.
redemarrer() { mkdir -p "$RACINE/app/tmp"; touch "$RACINE/app/tmp/restart.txt"; }

activer() {
  ln -sfn "$1" "$RACINE/courante.tmp"
  mv -Tf "$RACINE/courante.tmp" "$RACINE/courante"
  redemarrer
}

# Vérifie que l'application répond ET qu'elle exécute bien la version attendue.
verifier_sante() {
  local attendue="$1" url reponse; url="$(url_application)"
  for _ in 1 2 3 4 5 6 7 8 9 10 11 12; do
    sleep 5
    # Certificat vérifié, sauf pour l'adresse technique *.universe.wf de la préproduction (auto-signée par o2switch).
    local option=""; case "$url" in *.universe.wf*) option="-k" ;; esac
    reponse="$(curl $option -fsS --max-time 30 "$url/api/sante" 2>/dev/null || true)"
    if printf '%s' "$reponse" | grep -q '"statut":"ok"' && printf '%s' "$reponse" | grep -qF "$attendue"; then return 0; fi
  done
  return 1
}

if [ "${1:-}" = "--precedente" ]; then
  ACTUELLE="$(readlink "$RACINE/courante")"
  PRECEDENTE="$(ls -1d "$RACINE"/releases/*/ | sed 's:/$::' | grep -vx "$ACTUELLE" | sort | tail -1)"
  [ -n "$PRECEDENTE" ] || { journal "Aucune version précédente."; exit 1; }
  activer "$PRECEDENTE"
  if verifier_sante "$(basename "$PRECEDENTE")"; then journal "Retour à $(basename "$PRECEDENTE")."; exit 0; fi
  journal "ÉCHEC : la version précédente ne répond pas."; exit 1
fi

REF="${1:?Indiquer une branche ou une étiquette}"

# 1. Récupération du code
[ -d "$RACINE/depot/.git" ] || git clone --quiet "$DEPOT_URL" "$RACINE/depot"
git -C "$RACINE/depot" fetch --quiet --prune --tags --force origin
SHA="$(git -C "$RACINE/depot" rev-parse --verify --quiet "origin/$REF^{commit}" \
    || git -C "$RACINE/depot" rev-parse --verify --quiet "refs/tags/$REF^{commit}")" \
  || { journal "Référence introuvable : $REF"; exit 1; }
VERSION="$(date +%Y%m%d-%H%M%S)-${SHA:0:7}"
journal "Version $VERSION ($REF)"

# 2. Construction dans un dossier temporaire
TRAVAIL="$RACINE/construction/$VERSION"
mkdir -p "$TRAVAIL"
trap 'rm -rf "$TRAVAIL"' EXIT
git -C "$RACINE/depot" archive "$SHA" | tar -x -C "$TRAVAIL"
cd "$TRAVAIL"
if [ -f package-lock.json ]; then npm ci --no-audit --no-fund; else npm install --no-audit --no-fund; fi
npm run typecheck
# Base de test distincte (préproduction uniquement, nom terminé par _test) : active les tests sur base réelle.
TEST_DATABASE_URL="$(grep -E '^TEST_DATABASE_URL=' "$RACINE/shared/.env" | cut -d= -f2- || true)"
export TEST_DATABASE_URL
npm test
unset TEST_DATABASE_URL
npm run build

# 3. Assemblage de la version autonome
CIBLE="$RACINE/releases/$VERSION"
mkdir -p "$CIBLE/.next" "$CIBLE/tmp"
cp -a .next/standalone/. "$CIBLE/"
cp -a .next/static "$CIBLE/.next/static"
[ -d public ] && cp -a public "$CIBLE/public"
cp scripts/serveur/demarrage.js "$CIBLE/demarrage.js"
[ -d migrations ] && cp -a migrations "$CIBLE/migrations"
echo "$REF $VERSION" > "$CIBLE/VERSION"

# 4. Outils serveur de cette version (sauf ce script, mis à jour à la main pour ne pas se modifier en cours d'exécution)
for outil in scripts/serveur/*.sh; do
  [ "$(basename "$outil")" = "deployer.sh" ] && continue
  install -m 700 "$outil" "$RACINE/bin/$(basename "$outil")"
done

# 5. Sauvegarde de la base, migrations, puis activation, vérification, retour arrière automatique si besoin
[ -x "$RACINE/bin/sauvegarder.sh" ] && "$RACINE/bin/sauvegarder.sh" avant-deploiement
if [ -d "$CIBLE/migrations" ]; then
  "$RACINE/bin/migrer.sh" "$CIBLE/migrations" \
    || { journal "ÉCHEC des migrations : la version active n'a pas changé (sauvegarde faite juste avant)."; exit 1; }
fi
PRECEDENTE="$(readlink "$RACINE/courante" 2>/dev/null || true)"
cp "$TRAVAIL/scripts/serveur/lanceur.js" "$RACINE/app/lanceur.js"
activer "$CIBLE"
if verifier_sante "$VERSION"; then
  echo "$REF" > "$RACINE/version-active"
  journal "Version $VERSION active et en bonne santé."
else
  journal "ÉCHEC : l'application ne répond pas."
  if [ -n "$PRECEDENTE" ]; then activer "$PRECEDENTE"; journal "Retour automatique à $(basename "$PRECEDENTE")."; fi
  exit 1
fi

# 6. Nettoyage : ne conserver que les dernières versions
{ ls -1d "$RACINE"/releases/*/ | sed 's:/$::' | sort | head -n -"$GARDER" | grep -vx "$CIBLE" || true; } | xargs -r rm -rf
journal "Terminé."
