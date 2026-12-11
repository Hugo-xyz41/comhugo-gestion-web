#!/usr/bin/env bash
# Copie les sauvegardes d'une date vers le NextCloud de Hugo (WebDAV), hors du serveur de l'application.
#   copier-hors-serveur.sh <fichier1> [fichier2 …]
# Appelé par sauvegarder.sh. Ne fait rien (et le signale) tant que shared/.nextcloud n'existe pas.
#
# shared/.nextcloud (droits 600), rempli par Hugo lui-même :
#   NEXTCLOUD_URL=https://adresse-de-votre-nextcloud
#   NEXTCLOUD_UTILISATEUR=identifiant
#   NEXTCLOUD_MOT_DE_PASSE_APPLI=mot de passe d'application (jamais le mot de passe principal)
set -euo pipefail
umask 077

RACINE="$HOME/comhugo-gestion"
CONFIG="$RACINE/shared/.nextcloud"
[ -f "$CONFIG" ] || { echo "Copie hors serveur non configurée (shared/.nextcloud absent)."; exit 0; }

lire() { grep -E "^$1=" "$CONFIG" | cut -d= -f2- | tr -d '\r'; }
URL="$(lire NEXTCLOUD_URL)"; URL="${URL%/}"
UTIL="$(lire NEXTCLOUD_UTILISATEUR)"
MDP="$(lire NEXTCLOUD_MOT_DE_PASSE_APPLI)"
[ -n "$URL" ] && [ -n "$UTIL" ] && [ -n "$MDP" ] || { echo "shared/.nextcloud incomplet."; exit 1; }

# Identifiants passés par un fichier temporaire, jamais en ligne de commande.
NETRC="$(mktemp)"
trap 'rm -f "$NETRC"' EXIT
HOTE="$(printf '%s' "$URL" | sed -E 's#^https?://([^/:]+).*#\1#')"
printf 'machine %s login %s password %s\n' "$HOTE" "$UTIL" "$MDP" > "$NETRC"

LUNE="$(whoami)"
BASE_DAV="$URL/remote.php/dav/files/$UTIL"
for dossier in comhugo-sauvegardes "comhugo-sauvegardes/$LUNE"; do
  # 201 = créé, 405 = existe déjà
  code="$(curl -sS --netrc-file "$NETRC" -o /dev/null -w '%{http_code}' -X MKCOL "$BASE_DAV/$dossier")"
  case "$code" in 201|405) ;; *) echo "NextCloud : impossible de créer $dossier (HTTP $code)."; exit 1 ;; esac
done

for fichier in "$@"; do
  nom="$(basename "$fichier")"
  code="$(curl -sS --netrc-file "$NETRC" -o /dev/null -w '%{http_code}' -T "$fichier" "$BASE_DAV/comhugo-sauvegardes/$LUNE/$nom")"
  case "$code" in 201|204) echo "Copié hors serveur : $nom" ;; *) echo "NextCloud : échec de la copie de $nom (HTTP $code)."; exit 1 ;; esac
done
