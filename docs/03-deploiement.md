# Code source et déploiement

## Branches

- `main` : dernière version **stable**, celle qui est (ou sera) en production. On n'y travaille jamais directement.
- `fonction/<nom>` : une branche par nouvelle fonctionnalité (ex. `fonction/rappels-echeances`).
- `correctif/<nom>` : une branche par correction.

Chaque modification est enregistrée avec un message clair en français (ex. « Rappels : calcul à partir de la date limite de signature »).

## Cycle d'une évolution

1. Le développement se fait sur une branche dédiée (aucun outil installé sur le Mac : seuls `git` et `ssh`, fournis par macOS, sont utilisés).
2. La branche est envoyée sur GitHub → **GitHub Actions** vérifie le code (tests, compilation) puis **met à jour la préproduction automatiquement**.
3. Hugo teste sur `https://preprod-gestion.<domaine>`.
4. Une demande de fusion (*pull request*) résume les changements. **Hugo la fusionne** dans `main` s'il est d'accord.
5. **Hugo déclenche la production** : GitHub → onglet *Actions* → « Mettre en production » → *Run workflow*, en tapant `PRODUCTION` pour confirmer.

Claude ne déclenche jamais l'étape 5.

## Ce que fait un déploiement

Fichiers : [`.github/workflows/`](../.github/workflows/) et [`scripts/deploiement/activer-version.sh`](../scripts/deploiement/activer-version.sh).

1. GitHub installe les dépendances, lance les tests et compile l'application.
2. Le résultat est envoyé par SSH dans un **nouveau dossier de version** : `~/comhugo-gestion/releases/<date>-<code>`.
3. Les migrations de base de données sont appliquées.
4. Le lien `~/comhugo-gestion/current` est basculé vers la nouvelle version, puis l'application redémarre.
5. La page `/api/sante` est interrogée : si elle ne répond pas, on revient automatiquement à la version précédente.
6. Les 5 dernières versions sont conservées.

Organisation sur chaque lune :

```
~/comhugo-gestion/
  current -> releases/2026-12-20-a1b2c3d     (version active)
  releases/                                  (5 dernières versions)
  shared/.env                                (configuration secrète, droits 600)
  shared/fichiers/                           (pièces jointes : devis signés, contrats)
  shared/sauvegardes/                        (copies de la base)
```

## Revenir à une version précédente

**Code** : GitHub → *Actions* → « Revenir à la version précédente » (à venir avec le premier déploiement), ou par SSH :

```bash
~/comhugo-gestion/current/scripts/deploiement/activer-version.sh --precedente
```

**Base de données** : une migration n'est jamais destructive sans sauvegarde préalable. Voir [05-sauvegardes-restauration.md](05-sauvegardes-restauration.md).

## Secrets GitHub nécessaires

Dans GitHub → *Settings* → *Environments* : deux environnements `preproduction` et `production`, chacun avec :

| Secret | Contenu |
|---|---|
| `SSH_HOTE` | Nom du serveur o2switch |
| `SSH_UTILISATEUR` | Identifiant cPanel de la lune |
| `SSH_CLE_PRIVEE` | Clé SSH dédiée au déploiement (générée pour ce seul usage) |
| `SSH_EMPREINTE` | Empreinte du serveur (protection contre l'usurpation) |
| `URL_APPLICATION` | Adresse publique, pour la vérification `/api/sante` |

o2switch n'autorise le SSH que depuis des adresses IP déclarées. Les adresses de GitHub Actions changent : la méthode retenue (liste d'IP, ou passage par l'outil d'autorisation o2switch) sera validée lors du premier accès au serveur — voir [SUIVI.md](../SUIVI.md).
