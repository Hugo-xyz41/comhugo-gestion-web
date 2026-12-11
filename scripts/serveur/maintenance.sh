#!/usr/bin/env bash
# Active ou désactive le mode maintenance de l'application sur la lune où il est exécuté.
#   maintenance.sh on | off | etat
# En maintenance : page « Maintenance en cours » pour tous, aucune mise en ligne automatique.
set -euo pipefail

RACINE="$HOME/comhugo-gestion"
DRAPEAU="$RACINE/shared/MAINTENANCE"

redemarrer() { mkdir -p "$RACINE/app/tmp"; touch "$RACINE/app/tmp/restart.txt"; }

case "${1:-etat}" in
  on)  date '+%Y-%m-%d %H:%M:%S' > "$DRAPEAU"; redemarrer; echo "Maintenance ACTIVÉE." ;;
  off) rm -f "$DRAPEAU"; redemarrer; echo "Maintenance désactivée." ;;
  etat) if [ -e "$DRAPEAU" ]; then echo "Maintenance active depuis $(cat "$DRAPEAU")."; else echo "Pas de maintenance."; fi ;;
  *) echo "Usage : maintenance.sh on | off | etat"; exit 1 ;;
esac
