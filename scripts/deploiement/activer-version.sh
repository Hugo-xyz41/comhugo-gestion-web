#!/usr/bin/env bash
# Active une version de l'application sur une lune o2switch.
#   activer-version.sh <VERSION>    active releases/<VERSION> (après migrations)
#   activer-version.sh --precedente revient à la version active précédente
#
# À VALIDER lors du premier accès SSH : chemin du binaire Node.js (NODE_BIN)
# et commande de redémarrage de l'application cPanel.
set -euo pipefail

RACINE="$HOME/comhugo-gestion"
RELEASES="$RACINE/releases"
PARTAGE="$RACINE/shared"
GARDER=5

redemarrer() {
  # Phusion Passenger (outil « Setup Node.js App ») redémarre l'application à la modification de ce fichier.
  mkdir -p "$RACINE/current/tmp"
  touch "$RACINE/current/tmp/restart.txt"
}

basculer() {
  ln -sfn "$1" "$RACINE/current.tmp"
  mv -Tf "$RACINE/current.tmp" "$RACINE/current"
}

if [ "${1:-}" = "--precedente" ]; then
  ACTUELLE="$(readlink "$RACINE/current")"
  PRECEDENTE="$(ls -1d "$RELEASES"/*/ | sed 's:/$::' | grep -v "^$ACTUELLE$" | sort | tail -1)"
  [ -n "$PRECEDENTE" ] || { echo "Aucune version précédente."; exit 1; }
  basculer "$PRECEDENTE"
  redemarrer
  echo "Retour à $(basename "$PRECEDENTE")."
  exit 0
fi

VERSION="${1:?Version manquante}"
CIBLE="$RELEASES/$VERSION"
[ -d "$CIBLE" ] || { echo "Version introuvable : $CIBLE"; exit 1; }

# Fichiers partagés entre versions (configuration secrète, pièces jointes)
ln -sfn "$PARTAGE/.env" "$CIBLE/.env"
mkdir -p "$PARTAGE/fichiers" "$PARTAGE/sauvegardes"

# Sauvegarde de la base puis migrations (scripts ajoutés avec le squelette applicatif)
if [ -f "$CIBLE/scripts/sauvegarde.sh" ]; then bash "$CIBLE/scripts/sauvegarde.sh" avant-deploiement; fi
if [ -f "$CIBLE/scripts/migrer.mjs" ]; then (cd "$CIBLE" && "${NODE_BIN:-node}" scripts/migrer.mjs); fi

basculer "$CIBLE"
redemarrer

# Nettoyage : ne garder que les dernières versions
ls -1d "$RELEASES"/*/ | sed 's:/$::' | sort | head -n -"$GARDER" | xargs -r rm -rf

echo "Version $VERSION active."
