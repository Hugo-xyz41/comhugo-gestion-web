# Environnements

Aucun logiciel n'est installé sur le Mac de Hugo (voir [07-installation-poste.md](07-installation-poste.md)). Le « développement » se fait donc en ligne.

| | Développement / tests automatiques | Préproduction | Production |
|---|---|---|---|
| Où | GitHub Actions et serveur de préproduction (tests automatiques avant chaque mise en ligne) | Lune o2switch « préproduction » | Lune o2switch « production » |
| Adresse | — | `https://sc3lmay3747.universe.wf` (lune `sc3lmay3747`) | `https://gestor.wf` (lune `sc4lmay3747`) |
| Base de données | Temporaire | Base dédiée sur la lune préproduction | Base dédiée sur la lune production |
| Données | Jeux de test | Démonstration (marquées « DÉMO ») | Réelles |
| E-mails | Jamais envoyés | Redirigés vers l'adresse de test de Hugo | Envoyés réellement, après validation |
| Mise à jour | À chaque modification | Automatique à chaque envoi d'une branche sur GitHub | Manuelle, par Hugo uniquement |

Les trois environnements ne partagent **aucune** base, aucun mot de passe, aucune clé.

## Données de démonstration (préproduction uniquement)

`~/comhugo-gestion/bin/donnees-test.sh` crée 4 clients « TEST · … » avec contacts et sites, plus 5 clients d'exemple avec chacun une maintenance différente, (domaines réservés `.example`, numéros réservés à la fiction 01 99 00 …) ; `--effacer` les supprime avec leur historique. Le script refuse de fonctionner si `APP_ENV` n'est pas `preproduction` ou si le serveur est celui de gestor.wf : la production reste vide.

Les tests sur base réelle utilisent une **troisième** base, `sc3lmay3747_test`, entièrement vidée à chaque série de tests.

## Variable `APP_ENV`

Chaque environnement déclare son nom : `development`, `preproduction` ou `production`.

Le module d'envoi d'e-mails vérifie cette variable **avant chaque envoi** :

- `production` : envoi au destinataire choisi, toujours après « Envoyer » puis « Oui, envoyer maintenant » ; copie cachée à l'adresse réglée par Hugo.
- `preproduction` : le message part **uniquement** à `EMAIL_REDIRECTION` (sans copie cachée), objet préfixé `[PRÉPROD]`, bandeau rappelant le destinataire prévu. Sans `EMAIL_REDIRECTION`, rien ne part.
- `development` : aucun envoi, jamais.

Code : `src/lib/emails/envoi.ts` (`destinationEnvoi`, testé).

Si la variable est absente ou inconnue, **aucun e-mail ne part**.

## Fichier `.env`

Le modèle est [`.env.example`](../.env.example). Le vrai fichier `.env` (créé sur le serveur, secrets générés sur place et jamais affichés) :

- n'est **jamais** ajouté au dépôt Git ;
- se trouve sur la lune dans `~/comhugo-gestion/shared/.env`, hors du dossier public, droits `600` (lisible par le seul compte de la lune).

Le mot de passe SMTP n'est pas dans `.env` : il est saisi par Hugo dans l'application (phase 3) et stocké **chiffré** en base avec la clé `APP_ENCRYPTION_KEY`.
