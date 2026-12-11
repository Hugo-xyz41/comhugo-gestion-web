# Sauvegardes et restauration

## Trois niveaux de sauvegarde

| Niveau | Quoi | Fréquence | Conservation | Où |
|---|---|---|---|---|
| 1. o2switch | Toute la lune (fichiers + bases) | Quotidienne (outil de sauvegarde cPanel o2switch) | Selon o2switch — à vérifier | Infrastructure o2switch |
| 2. Application | Copie complète de la base (`mysqldump`, compressée, vérifiée) + pièces jointes — script `bin/sauvegarder.sh` | Chaque nuit à 3 h 15 (cron) | 30 jours | `~/comhugo-gestion/shared/sauvegardes/` |
| 3. Hors serveur | Copie de la sauvegarde de la nuit | Chaque nuit | Sans limite (à purger manuellement) | NextCloud o2switch inclus — **actif en production depuis le 12/12/2026** (préproduction : non, données de test) |

Une copie est aussi faite **automatiquement avant chaque mise en ligne** (`deployer.sh`).

## Récupérer toutes ses données

À tout moment, par SSH ou via le gestionnaire de fichiers cPanel : télécharger le dernier fichier de `shared/sauvegardes/`. Il se restaure dans n'importe quel serveur MariaDB ou MySQL. L'application proposera aussi des exports CSV/Excel (phase 7).

## Procédure de restauration

> À réaliser par Claude (ou un développeur), **avec l'accord de Hugo**. Procédure testée en préproduction le 11/12/2026 (données et pièces jointes revenues exactement à l'état sauvegardé).

Une seule commande, sur la lune concernée :

```bash
~/comhugo-gestion/bin/restaurer.sh base-AAAAMMJJ-HHMMSS-nuit.sql.gz [fichiers-AAAAMMJJ-HHMMSS-nuit.tar.gz]
```

Elle enchaîne automatiquement :

1. mode maintenance (page « Maintenance en cours », aucune mise en ligne automatique) ;
2. sauvegarde de l'état actuel, même endommagé (`…-avant-restauration`) ;
3. vidage de la base puis restauration de la sauvegarde choisie (état **exactement** identique) ;
4. restauration des pièces jointes si une archive est indiquée (l'ancien dossier est conservé dans `shared/fichiers.ancien`) ;
5. fin de maintenance et contrôle de santé.

Consigner ensuite l'opération dans `SUIVI.md`.

Depuis une copie NextCloud : déposer le fichier dans `~/comhugo-gestion/shared/sauvegardes/` (gestionnaire de fichiers cPanel), puis lancer la même commande.

## Mode maintenance

```bash
~/comhugo-gestion/bin/maintenance.sh on | off | etat
```

## Copie hors serveur (NextCloud)

Script `bin/copier-hors-serveur.sh`, lancé après chaque sauvegarde de la nuit. Il ne fait rien tant que le fichier `~/comhugo-gestion/shared/.nextcloud` n'existe pas. Ce fichier est créé **par Hugo** (droits 600) :

```
NEXTCLOUD_URL=https://adresse-de-votre-nextcloud
NEXTCLOUD_UTILISATEUR=identifiant
NEXTCLOUD_MOT_DE_PASSE_APPLI=mot de passe d'application dédié
```

Les copies arrivent dans le dossier NextCloud `comhugo-sauvegardes/<lune>/`. Le mot de passe d'application peut être révoqué à tout moment depuis NextCloud (Paramètres → Sécurité).

En cas d'erreur « HTTP 401 » dans `journaux/sauvegardes.log` : le mot de passe d'application est invalide ou révoqué. Un mot de passe d'application NextCloud compte 29 caractères (5 groupes de 5 séparés par des tirets) ; en recréer un et le recoller dans `shared/.nextcloud`.
