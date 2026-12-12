#!/usr/bin/env bash
# Crée un lien à usage unique, valable 30 minutes, pour que Hugo crée lui-même son compte administrateur.
#   creer-lien-admin.sh                  première création (refusée si le compte existe déjà)
#   creer-lien-admin.sh --reinitialiser  nouveau mot de passe et nouvelle double authentification
#                                        (téléphone et codes de secours perdus) ; ferme toutes les sessions
# Le lien précédent non utilisé est annulé. Le jeton n'est stocké que sous forme d'empreinte.
set -euo pipefail
umask 077
. "$HOME/comhugo-gestion/bin/acces-base.sh"

case "${1:-}" in
  "") MODE=creation ;;
  --reinitialiser) MODE=reset ;;
  *) echo "Usage : creer-lien-admin.sh [--reinitialiser]"; exit 1 ;;
esac

COMPTES="$(sql -e "SELECT COUNT(*) FROM users")"
if [ "$MODE" = creation ] && [ "$COMPTES" != "0" ]; then
  echo "Le compte administrateur existe déjà. Pour le réinitialiser : creer-lien-admin.sh --reinitialiser"; exit 1
fi
if [ "$MODE" = reset ] && [ "$COMPTES" = "0" ]; then
  echo "Aucun compte à réinitialiser. Pour le créer : creer-lien-admin.sh"; exit 1
fi

JETON="$(openssl rand -base64 32 | tr '+/' '-_' | tr -d '=\n')"
sql <<SQL
UPDATE setup_tokens SET expires_at = UTC_TIMESTAMP(3) WHERE used_at IS NULL AND expires_at > UTC_TIMESTAMP(3);
INSERT INTO setup_tokens (id, token_hash, purpose, expires_at, created_at)
  VALUES (UUID(), SHA2('$JETON', 256), '$MODE', UTC_TIMESTAMP(3) + INTERVAL 30 MINUTE, UTC_TIMESTAMP(3));
INSERT INTO activity_log (action, details, created_at)
  VALUES ('lien_installation_cree', JSON_OBJECT('type', '$MODE'), UTC_TIMESTAMP(3));
SQL

URL="$(grep -E '^APP_URL=' "$RACINE/shared/.env" | cut -d= -f2-)"
echo "Lien valable 30 minutes, utilisable une seule fois :"
echo "${URL%/}/premiere-connexion?jeton=$JETON"
