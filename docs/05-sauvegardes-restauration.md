# Sauvegardes et restauration

## Trois niveaux de sauvegarde

| Niveau | Quoi | Fréquence | Conservation | Où |
|---|---|---|---|---|
| 1. o2switch | Toute la lune (fichiers + bases) | Quotidienne (outil de sauvegarde cPanel o2switch) | Selon o2switch — à vérifier | Infrastructure o2switch |
| 2. Application | Copie complète de la base (`mysqldump`, compressée, vérifiée) + pièces jointes — script `bin/sauvegarder.sh` | Chaque nuit à 3 h 15 (cron) | 30 jours | `~/comhugo-gestion/shared/sauvegardes/` |
| 3. Hors serveur | Copie du niveau 2 | Chaque nuit | 30 jours | **À mettre en place** : NextCloud o2switch inclus (ou autre stockage, à décider) |

Une copie est aussi faite **automatiquement avant chaque mise en ligne** (`deployer.sh`).

## Récupérer toutes ses données

À tout moment, par SSH ou via le gestionnaire de fichiers cPanel : télécharger le dernier fichier de `shared/sauvegardes/`. Il se restaure dans n'importe quel serveur MariaDB ou MySQL. L'application proposera aussi des exports CSV/Excel (phase 7).

## Procédure de restauration

> À réaliser par Claude (ou un développeur), avec l'accord de Hugo. Cette procédure sera **testée en préproduction** avant l'ouverture de la production.

1. Mettre l'application en maintenance : `~/comhugo-gestion/bin/maintenance.sh on` *(à créer avant l'ouverture de la production)*.
2. Faire une sauvegarde de l'état actuel, même endommagé.
3. Choisir le fichier de sauvegarde à restaurer (date).
4. Restaurer la base :
   - `gunzip -c <fichier>.sql.gz | mysql <base>`
5. Restaurer les pièces jointes si nécessaire (`shared/fichiers/`).
6. Vérifier `/api/sante` puis les écrans principaux.
7. Retirer la maintenance et consigner l'opération dans `SUIVI.md`.
