# Architecture

## Vue d'ensemble

```
            Navigateur (Mac, PC, iPhone, tablette)
                         │ HTTPS
                         ▼
   ┌──────────── o2switch Cloud — lune « production » ────────────┐
   │  Application Next.js (Node.js, outil cPanel « Setup Node.js App »)│
   │   ├─ Interface (pages, composants, charte Com'Hugo)            │
   │   ├─ Actions serveur / API (validation Zod, contrôle de session)│
   │   └─ Modules métier (src/modules/*)                            │
   │                                                                 │
   │  Base de données MariaDB 11.4                                   │
   │  Dossier privé : pièces jointes, sauvegardes, .env              │
   │  Cron cPanel ──► tâches planifiées (rappels, rapport 9 h, audits)│
   └─────────────────────────────────────────────────────────────────┘
                         │ SMTP (465/587)            │ HTTPS
                         ▼                           ▼
            Messagerie pro de Com'Hugo     Sites clients audités, API Google PageSpeed

   Lune « préproduction » : même structure, base séparée, envoi aux clients bloqué.
   GitHub : code source et vérifications automatiques (GitHub Actions).
   Mise en ligne : le serveur récupère lui-même les versions sur GitHub (clé en lecture seule).
```

## Technologies

| Rôle | Choix | Pourquoi |
|---|---|---|
| Langage | TypeScript | Erreurs détectées avant la mise en ligne |
| Application | Next.js (App Router), sortie `standalone` | Interface + serveur dans un seul projet ; tourne sur le Node.js de cPanel |
| Style | Tailwind CSS + composants maison | Charte Com'Hugo (#110020, #E5293A, #F0F0F0), pas de thème générique |
| Base de données | MariaDB 11.4 (fournie par o2switch) | Relationnelle, standard, exportable ; PostgreSQL o2switch trop ancien (9.6) |
| Accès aux données | mysql2 (requêtes paramétrées) + migrations SQL versionnées (`migrations/`, appliquées par `bin/migrer.sh`) | Pas d'injection SQL, SQL lisible, aucune dépendance superflue |
| Authentification | Module interne s'appuyant sur la cryptographie intégrée à Node.js (scrypt, HMAC, AES-256-GCM) : e-mail + mot de passe, double authentification TOTP obligatoire, inscriptions fermées | Compte administrateur unique, sessions en base ; un seul paquet ajouté (`uqr`, QR code, sans dépendance) |
| Validation | Zod, côté serveur systématiquement | Aucune donnée non vérifiée n'entre en base |
| E-mails | Nodemailer via le SMTP de Com'Hugo | Utilise l'adresse professionnelle existante |
| Dates | Stockage en `date` (sans heure) pour les échéances ; calculs en fuseau Europe/Paris | Évite les décalages d'un jour |
| PDF | Génération côté serveur (bibliothèque React-PDF) | Pas de navigateur lourd à installer sur la lune |
| Tests | Vitest (règles métier, dates, anti-doublon), Playwright (parcours) | Chaque phase est testée avant livraison |

## Organisation du code (prévue)

```
src/
  app/                 Pages et routes (interface + API)
    (auth)/            Connexion, double authentification
    (app)/             Espace connecté : tableau de bord, sites, prospection…
    api/               Points d'entrée techniques (santé, tâches planifiées)
  modules/             Un dossier par module métier, indépendant des autres
    clients/  sites/  prestations/  formules/  echeances/  rappels/
    emails/   prospection/  technique/  seo/  rapports/  parametres/
  db/                  Schéma, migrations, connexion
  lib/                 Outils transverses (dates, sécurité, chiffrement, journal)
  jobs/                Tâches planifiées exécutées par le cron
  ui/                  Composants d'interface et charte graphique
tests/                 Tests automatisés
docs/                  Documentation
```

Chaque module expose ses fonctions par un seul fichier d'entrée : un module peut évoluer sans casser les autres.

## Tâches planifiées

- Le cron de cPanel lance `jobs/run` **toutes les 15 minutes**.
- Chaque tâche sait si elle doit tourner (ex. rapport quotidien : « il est 9 h passées à Paris et le rapport du jour n'existe pas »).
- Un verrou en base (`job_runs`) empêche deux exécutions simultanées ou deux rapports le même jour.
- Les audits SEO sont traités par petits lots à chaque passage, pour respecter les ressources de la lune et la charge des sites audités.

## Dépendances externes

| Service | Usage | Obligatoire |
|---|---|---|
| o2switch Cloud | Hébergement, base, cron, e-mail | Oui |
| GitHub | Code source, compilation, déploiement | Oui |
| SMTP de Com'Hugo | Envoi des e-mails | Oui (phase 3) |
| Google PageSpeed Insights API | Mesures de performance | Facultatif (phase 6), gratuit |
| Google Search Console API | Données SEO réelles | Facultatif, ultérieur |
