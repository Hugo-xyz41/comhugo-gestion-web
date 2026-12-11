# Poste de travail de Hugo : aucune installation

**Décision du 11/12/2026 : aucun logiciel n'est installé sur le Mac de Hugo.**

Le Mac ne sert qu'à écrire les fichiers du projet et à les envoyer sur GitHub, avec les deux outils **déjà fournis par macOS** :

- `git` (gestion des versions) ;
- `ssh` (connexion chiffrée à GitHub et à o2switch).

Tout le reste se passe en ligne :

| Besoin | Où |
|---|---|
| Installer les dépendances, compiler, lancer les tests | GitHub Actions (serveurs de GitHub) |
| Tester l'application | Préproduction sur la lune o2switch |
| Faire tourner l'application | Production sur la lune o2switch |

## Clés d'accès (à la place des mots de passe)

Les accès se font par **clés SSH** créées avec l'outil intégré à macOS (`ssh-keygen`) :

- la partie **privée** reste sur le Mac, dans `~/.ssh/`, et n'est jamais transmise ;
- seule la partie **publique** est déclarée chez GitHub ou o2switch ;
- chaque clé n'a qu'un rôle (ex. écrire dans ce seul dépôt GitHub) et peut être supprimée à tout moment depuis GitHub ou cPanel.

| Clé | Déclarée où | Droits |
|---|---|---|
| `comhugo_github` | GitHub → dépôt → *Settings* → *Deploy keys* | Écriture dans **ce seul dépôt** |
| `comhugo_o2switch` | cPanel → *Accès SSH* (lune préproduction puis production) | Accès à la lune concernée uniquement |
| Clé de déploiement GitHub Actions | Créée sur le serveur, stockée en secret GitHub | Déploiement uniquement |
