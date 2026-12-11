# Environnements

| | Développement | Préproduction | Production |
|---|---|---|---|
| Où | Mac de Hugo | Lune o2switch « préproduction » | Lune o2switch « production » |
| Adresse | `http://localhost:3000` | `https://preprod-gestion.<domaine>` | `https://gestion.<domaine>` |
| Base de données | PostgreSQL local (Postgres.app) | Base dédiée sur la lune préproduction | Base dédiée sur la lune production |
| Données | Démonstration | Démonstration (marquées « DÉMO ») | Réelles |
| E-mails | Capturés, jamais envoyés | Redirigés vers l'adresse de test de Hugo | Envoyés réellement, après validation |
| Mise à jour | En continu | Automatique à chaque envoi d'une branche sur GitHub | Manuelle, par Hugo uniquement |

Les trois environnements ne partagent **aucune** base, aucun mot de passe, aucune clé.

## Variable `APP_ENV`

Chaque environnement déclare son nom : `development`, `preproduction` ou `production`.

Le module d'envoi d'e-mails vérifie cette variable **avant chaque envoi** :

- `production` : envoi normal (toujours après validation manuelle).
- `preproduction` : le destinataire est remplacé par `EMAIL_REDIRECTION` ; l'objet est préfixé `[PRÉPROD]`.
- `development` : aucun envoi réseau ; le message est enregistré localement pour consultation.

Si la variable est absente ou inconnue, **aucun e-mail ne part**.

## Fichier `.env`

Le modèle est [`.env.example`](../.env.example). Le vrai fichier `.env` :

- n'est **jamais** ajouté au dépôt Git ;
- se trouve sur la lune dans `~/comhugo-gestion/shared/.env`, hors du dossier public, droits `600` (lisible par le seul compte de la lune).

Le mot de passe SMTP n'est pas dans `.env` : il est saisi par Hugo dans l'application (phase 3) et stocké **chiffré** en base avec la clé `APP_ENCRYPTION_KEY`.
