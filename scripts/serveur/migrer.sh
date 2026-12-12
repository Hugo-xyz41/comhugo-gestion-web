#!/usr/bin/env bash
# Applique, dans l'ordre, les migrations SQL pas encore appliquées à la base de la lune.
#   migrer.sh <dossier-des-migrations>
# Lancé par deployer.sh après la sauvegarde et avant l'activation de la nouvelle version.
# Les migrations ne font qu'ajouter (tables, colonnes) : la version précédente reste utilisable.
set -euo pipefail
umask 077
DOSSIER="${1:?Indiquer le dossier des migrations}"
. "$HOME/comhugo-gestion/bin/acces-base.sh"

sql -e "CREATE TABLE IF NOT EXISTS schema_migrations (version VARCHAR(64) NOT NULL PRIMARY KEY, applied_at DATETIME(3) NOT NULL) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4"

appliquees=0
for fichier in $(find "$DOSSIER" -maxdepth 1 -name '*.sql' | sort); do
  version="$(basename "$fichier" .sql)"
  [[ "$version" =~ ^[0-9]{3}_[a-z0-9_]+$ ]] || { echo "Nom de migration invalide : $version"; exit 1; }
  [ "$(sql -e "SELECT COUNT(*) FROM schema_migrations WHERE version = '$version'")" = "0" ] || continue
  echo "Migration $version…"
  { cat "$fichier"; printf "\nINSERT INTO schema_migrations (version, applied_at) VALUES ('%s', UTC_TIMESTAMP(3));\n" "$version"; } | sql
  appliquees=$((appliquees + 1))
done
echo "Migrations : $appliquees appliquée(s), base à jour."
