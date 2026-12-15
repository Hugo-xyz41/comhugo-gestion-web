#!/usr/bin/env bash
# Durcit le .htaccess du dossier public de l'application (celui qui contient la configuration Passenger de cPanel) :
#   1. toute visite en http:// est renvoyée (301) vers https:// (sauf /.well-known/, pour le renouvellement du certificat) ;
#   2. aucun fichier PHP, script ou fichier caché (.env, .git…) ne peut être demandé : refus 403 avant même l'application ;
#   3. pas de liste du contenu des dossiers.
# Le bloc est encadré par des marqueurs et placé AVANT celui de cPanel ; il n'est réécrit que s'il a changé.
# Une copie du fichier est gardée ; si l'application ne répond plus après la modification, la copie est remise en place.
# Lancé par bin/taches.sh (toutes les 15 minutes) : sans effet tant que rien n'a changé.
set -euo pipefail
umask 077

RACINE="$HOME/comhugo-gestion"
DEBUT="# DEBUT COMHUGO SECURITE"
FIN="# FIN COMHUGO SECURITE"

BLOC="$DEBUT (géré par bin/securiser-htaccess.sh, ne pas modifier à la main)
Options -Indexes
<IfModule mod_rewrite.c>
RewriteEngine On
RewriteCond %{HTTPS} !=on
RewriteCond %{HTTP:X-Forwarded-Proto} !=https
RewriteCond %{REQUEST_URI} !^/\\.well-known/
RewriteRule ^ https://%{HTTP_HOST}%{REQUEST_URI} [R=301,L]
RewriteRule \\.(php[0-9]?|phtml|phar|pl|py|cgi|asp|aspx|jsp|sh|bak|sql)$ - [F,L,NC]
RewriteCond %{REQUEST_URI} !^/\\.well-known/
RewriteRule (^|/)\\. - [F,L]
</IfModule>
$FIN"

# Après un échec, plus aucun essai tant que le fichier témoin n'est pas supprimé (pour ne pas couper le site toutes les 15 minutes).
ECHEC="$RACINE/journaux/htaccess.echec"
[ -e "$ECHEC" ] && exit 0

# Dossier public : celui dont le .htaccess déclare l'application (PassengerAppRoot …/comhugo-gestion/app).
HTACCESS=""
for f in "$HOME"/public_html/.htaccess "$HOME"/*/.htaccess "$HOME"/public_html/*/.htaccess; do
  [ -f "$f" ] || continue
  if grep -qF "PassengerAppRoot \"$RACINE/app\"" "$f"; then HTACCESS="$f"; break; fi
done
[ -n "$HTACCESS" ] || { echo "[$(date '+%Y-%m-%d %H:%M:%S')] securiser-htaccess : .htaccess de l'application introuvable."; exit 0; }

# Contenu voulu : notre bloc, puis le reste du fichier sans l'ancien bloc.
RESTE="$(awk -v d="$DEBUT" -v f="$FIN" 'index($0,d)==1{saute=1;next} saute&&index($0,f)==1{saute=0;next} !saute' "$HTACCESS")"
VOULU="$(printf '%s\n%s\n' "$BLOC" "$RESTE")"
[ "$VOULU" = "$(cat "$HTACCESS")" ] && exit 0

COPIE="$RACINE/journaux/htaccess.avant-securite"
cp -p "$HTACCESS" "$COPIE"
TEMP="$(mktemp "$(dirname "$HTACCESS")/.htaccess.XXXXXX")"
printf '%s\n' "$VOULU" > "$TEMP"
chmod 644 "$TEMP"
mv -f "$TEMP" "$HTACCESS"

# Vérification : l'application répond toujours en https ; sinon, retour à la copie.
URL="$(grep -E '^APP_URL=' "$RACINE/shared/.env" | head -1 | cut -d= -f2- | sed -E 's/^"(.*)"$/\1/')"
OPTION=(); case "$URL" in *.universe.wf*) OPTION=(--insecure) ;; esac
sleep 2
if curl "${OPTION[@]}" -fsS --max-time 20 "${URL%/}/api/sante" | grep -q '"statut":"ok"'; then
  echo "[$(date '+%Y-%m-%d %H:%M:%S')] securiser-htaccess : protections installées dans $HTACCESS."
else
  cp -p "$COPIE" "$HTACCESS"
  date '+%Y-%m-%d %H:%M:%S' > "$ECHEC"
  echo "[$(date '+%Y-%m-%d %H:%M:%S')] securiser-htaccess : ÉCHEC, l'application ne répondait plus ; ancien fichier remis en place."
  exit 1
fi
