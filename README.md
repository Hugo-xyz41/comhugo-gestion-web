# COM'HUGO GESTION WEB

Application web métier de **Com'Hugo – Hugo Leroy** : gestion des sites internet clients, des prestations (hébergement, nom de domaine, maintenance), des renouvellements, des e-mails clients validés manuellement, de la prospection, des fiches techniques WordPress et des audits SEO.

> Propriétaire du code, des comptes et des données : Hugo Leroy (Com'Hugo).

## État du projet

Voir [SUIVI.md](SUIVI.md) : phases terminées, en cours, à venir, décisions et problèmes connus.

## Documentation

| Document | Contenu |
|---|---|
| [docs/01-architecture.md](docs/01-architecture.md) | Architecture, technologies, organisation du code |
| [docs/02-environnements.md](docs/02-environnements.md) | Développement, préproduction, production, variables de configuration |
| [docs/03-deploiement.md](docs/03-deploiement.md) | Git, branches, mise en préproduction et en production, retour à une version précédente |
| [docs/04-base-de-donnees.md](docs/04-base-de-donnees.md) | Modèle de données et relations |
| [docs/05-sauvegardes-restauration.md](docs/05-sauvegardes-restauration.md) | Sauvegardes et procédure de restauration |
| [docs/06-securite.md](docs/06-securite.md) | Sécurité, secrets, RGPD |
| [docs/07-installation-poste.md](docs/07-installation-poste.md) | Installation de l'environnement de développement sur le Mac |

## Règles d'or

1. **Aucun e-mail n'est envoyé à un client sans validation explicite** depuis l'interface.
2. **Aucune mise en production sans l'accord explicite** de Hugo (bouton « Mettre en production » déclenché par lui).
3. **Aucun secret dans le code** : mots de passe, clés API et identifiants SMTP sont dans des fichiers `.env` hors du dépôt ou chiffrés en base.
4. **Aucune donnée inventée** : une information non vérifiable (ex. audit SEO) est affichée comme « non vérifiée ».
