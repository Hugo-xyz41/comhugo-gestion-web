# Code source et mise en ligne

## Branches

- `main` : dernière version **stable**. On n'y travaille jamais directement.
- `fonction/<nom>` : une branche par nouvelle fonctionnalité (ex. `fonction/rappels-echeances`).
- `correctif/<nom>` : une branche par correction.

Chaque modification est enregistrée avec un message clair en français.

## Principe : c'est le serveur qui va chercher les versions

o2switch n'autorise le SSH que depuis 5 adresses IP déclarées, alors que les serveurs de GitHub changent sans cesse d'adresse. **GitHub n'envoie donc rien au serveur** : chaque lune récupère elle-même le code sur GitHub avec une clé **en lecture seule** (`~/.ssh/github_lecture`), puis l'installe, le teste, le compile et l'active.

| Étape | Qui | Comment |
|---|---|---|
| Vérification | GitHub Actions | À chaque envoi : types, tests, compilation ([`verification.yml`](../.github/workflows/verification.yml)). Ne met rien en ligne. |
| Préproduction | Claude, depuis le Mac de Hugo (IP autorisée) | `ssh … ~/comhugo-gestion/bin/deployer.sh fonction/<nom>` |
| Production | **Hugo uniquement** | GitHub → *Releases* → *Draft a new release* → étiquette `vX.Y.Z` (ex. `v1.0.0`) → *Publish release*. La lune de production vérifie toutes les 5 minutes s'il existe une nouvelle version publiée et l'installe. |

Claude ne crée jamais d'étiquette `v…` et ne publie jamais de version.

## Ce que fait `deployer.sh`

Fichier : [`scripts/serveur/deployer.sh`](../scripts/serveur/deployer.sh), installé dans `~/comhugo-gestion/bin/`.

1. Récupère la branche ou l'étiquette demandée depuis GitHub.
2. Installe les dépendances, vérifie les types, lance les tests, compile (un seul processeur, à cause des limites des lunes).
   En préproduction, les tests sur base réelle utilisent une base **séparée** (`sc3lmay3747_test`, variable `TEST_DATABASE_URL`) ; ils refusent toute base dont le nom ne se termine pas par `_test`. La production n'a pas cette variable.
3. Assemble une version autonome dans `releases/<date>-<code>` (avec le dossier `migrations/`).
4. Installe dans `bin/` les outils serveur de cette version (`migrer.sh`, `creer-lien-admin.sh`…), sauf `deployer.sh` lui-même, mis à jour à la main.
5. **Sauvegarde la base**, puis applique les migrations SQL nouvelles (`bin/migrer.sh`, table `schema_migrations`). En cas d'échec, la version active ne change pas.
6. Bascule le lien `courante` vers cette version et redémarre l'application (Passenger).
7. Interroge `/api/sante` et vérifie que **la nouvelle version** répond : sinon, **retour automatique** à la version précédente.
8. Conserve les 5 dernières versions.

Règle des migrations : elles ne font qu'**ajouter** (tables, colonnes) pour que la version précédente reste utilisable en cas de retour arrière. Une suppression de colonne se fait en deux temps, sur deux versions.

Organisation sur chaque lune :

```
~/comhugo-gestion/
  app/lanceur.js                            (dossier fixe, « Application root » dans cPanel)
  courante -> releases/20261211-180100-a1b2c3d   (version active, suivie par le lanceur)
  releases/                                 (5 dernières versions)
  bin/deployer.sh, bin/surveiller-publications.sh
  depot/                                    (copie du dépôt GitHub, lecture seule)
  shared/.env                               (configuration secrète, droits 600)
  shared/fichiers/                          (pièces jointes)
  shared/sauvegardes/                       (copies de la base)
  journaux/                                 (journal des mises en ligne)
```

Application Node.js déclarée dans cPanel : *Application root* `comhugo-gestion/app`, *Startup file* `lanceur.js` (suit le lien `courante`, dont `demarrage.js` charge `shared/.env` puis lance le serveur Next.js). CloudLinux mémorise le chemin réel du dossier d'application : on ne peut pas y mettre directement un lien vers la version, Node.js 22, mode production.

## Revenir à une version précédente

```bash
~/comhugo-gestion/bin/deployer.sh --precedente
```

Base de données : une migration n'est jamais appliquée sans sauvegarde préalable. Voir [05-sauvegardes-restauration.md](05-sauvegardes-restauration.md).

## Tâches planifiées (cron)

| Lune | Tâche | Quand |
|---|---|---|
| Production | `bin/surveiller-publications.sh` : installe la dernière version `vX.Y.Z` publiée | Toutes les 5 minutes |
| Production et préproduction | `bin/sauvegarder.sh` : sauvegarde de la base et des pièces jointes | Chaque nuit à 3 h 15 |
| Production et préproduction (étape 2) | `bin/taches.sh` : appelle `POST /api/taches` avec `CRON_SECRET` (en-tête lu depuis un fichier temporaire, jamais en ligne de commande) ; l'application calcule les rappels une fois par jour à partir de l'heure réglée (7 h par défaut, heure de Paris), puis le rapport quotidien (9 h par défaut) et le résumé envoyé à Hugo seul ; à chaque passage, la disponibilité des sites (alerte à Hugo seul) et, chaque nuit à partir de 3 h, l'analyse des signes de piratage. Journal : `journaux/taches.log` | Toutes les 15 minutes |

Tant qu'aucune version n'est publiée, la production affiche une page « Aucune version n'est encore publiée » (servie par `lanceur.js`).

Une version dont la mise en ligne échoue n'est pas retentée automatiquement : la production reste sur la version précédente.
