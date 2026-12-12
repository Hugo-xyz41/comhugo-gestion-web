# À inclure (« source ») dans les scripts serveur : accès à la base de la lune sans exposer le mot de passe.
# Définit BASE (nom de la base), IDENT (fichier temporaire d'identifiants, effacé à la sortie) et la fonction sql.
RACINE="${RACINE:-$HOME/comhugo-gestion}"
_URL_BASE="$(grep -E '^DATABASE_URL=' "$RACINE/shared/.env" | cut -d= -f2-)"
# mysql://utilisateur:motdepasse@hote:port/base
BASE="$(printf '%s' "$_URL_BASE" | sed -E 's#^.*/([^/?]+).*$#\1#')"
IDENT="$(mktemp)"
trap 'rm -f "$IDENT"' EXIT
printf '[client]\nuser=%s\npassword=%s\nhost=%s\n' \
  "$(printf '%s' "$_URL_BASE" | sed -E 's#^mysql://([^:]+):.*#\1#')" \
  "$(printf '%s' "$_URL_BASE" | sed -E 's#^mysql://[^:]+:([^@]+)@.*#\1#')" \
  "$(printf '%s' "$_URL_BASE" | sed -E 's#^mysql://[^@]+@([^:/]+).*#\1#')" > "$IDENT"
unset _URL_BASE
sql() { mariadb --defaults-extra-file="$IDENT" --default-character-set=utf8mb4 --batch --skip-column-names "$BASE" "$@"; }
