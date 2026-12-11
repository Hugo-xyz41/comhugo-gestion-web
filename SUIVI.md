# Suivi du projet — COM'HUGO GESTION WEB

Dernière mise à jour : 11 décembre 2026

## Phases

| Étape | Contenu | État |
|---|---|---|
| 0. Fondations | Architecture, dépôt, documentation, environnements, déploiement continu, squelette applicatif | 🟡 En cours |
| 1 | Authentification, base de données, clients, sites, prestations, catalogue des formules de maintenance | ⚪ À faire |
| 2 | Échéances, calendrier, rappels J-60/J-45/J-30/J-15/J-7/J-1, anti-doublon | ⚪ À faire |
| 3 | Modèles d'e-mails HTML, SMTP, file de validation, historique des envois | ⚪ À faire |
| 4 | Prospection, relances, oppositions et RGPD | ⚪ À faire |
| 5 | Fiches techniques, extensions WordPress, alertes d'obsolescence | ⚪ À faire |
| 6 | Audits SEO, PageSpeed Insights, rapports PDF | ⚪ À faire |
| 7 | Tableau de bord complet, rapport quotidien 9 h, imports Trello CSV/XLSX, exports | ⚪ À faire |

## Étape 0 — détail

- [x] Analyse du cahier des charges (17 points)
- [x] Choix de l'hébergement : o2switch Cloud (validé par Hugo le 11/12/2026)
- [x] Documentation technique initiale (`docs/`)
- [x] Fichiers de déploiement GitHub Actions (préproduction automatique, production manuelle)
- [x] ~~Installation d'outils sur le Mac~~ : abandonnée à la demande de Hugo (aucune installation n'a été effectuée)
- [x] Dépôt privé GitHub `Hugo-xyz41/comhugo-gestion-web` + clé d'accès limitée à ce dépôt
- [x] Lune de préproduction `sc3lmay3747` (serveur `travers.o2switch.net`, adresse `sc3lmay3747.universe.wf`)
- [ ] Lune de production
- [x] Accès SSH à la préproduction (IP de Hugo autorisée, port 22, clé `comhugo_o2switch`) et inventaire du serveur (11/12/2026)
- [ ] Squelette Next.js + charte graphique + page de santé `/api/sante`
- [ ] Premier déploiement en préproduction, puis en production (page d'accueil vide sécurisée)

## Décisions techniques

| Date | Décision | Raison |
|---|---|---|
| 11/12/2026 | Hébergement sur l'offre **o2switch Cloud** (2 lunes : production, préproduction) au lieu de Vercel + Supabase | Déjà payé, hébergeur français, tout centralisé, aucun coût supplémentaire |
| 11/12/2026 | **Next.js (TypeScript)** en mode « standalone » exécuté par l'outil Node.js de cPanel | Interface et serveur dans un seul projet, très documenté, réversible |
| 11/12/2026 | Construction de l'application par **GitHub Actions**, puis envoi par SSH | Ne pas consommer les ressources de la lune pendant la compilation |
| 11/12/2026 | Production déclenchée **uniquement manuellement** par Hugo | Exigence : aucune mise en production sans accord explicite |
| 11/12/2026 | Modèle **prestation + périodes annuelles** (`services` / `service_periods`) | Historique par contrat, duplication annuelle, deux dates distinctes (signature / échéance) |
| 11/12/2026 | Tâches planifiées : cron cPanel toutes les 15 min + verrou en base ; heure de référence **Europe/Paris** calculée dans le code | Fiable lors des changements d'heure, sans double exécution |
| 11/12/2026 | Aucun mot de passe WordPress/FTP/hébergement stocké : seulement une référence vers le gestionnaire de mots de passe | Exigence de sécurité |
| 11/12/2026 | **Aucune installation sur le Mac de Hugo** : compilation et tests sur GitHub Actions, essais en préproduction ; seuls `git` et `ssh` (fournis par macOS) sont utilisés | Demande de Hugo (sécurité) |
| 11/12/2026 | Base de données **MariaDB 11.4** (et non PostgreSQL) | Le PostgreSQL proposé par o2switch est en version 9.6, plus maintenue depuis 2021 ; MariaDB 11.4 est une version maintenue à long terme |

## Problèmes connus / points à vérifier

- Inventaire préproduction (11/12/2026) : CloudLinux 8, fuseau du serveur Europe/Paris, Node.js 6 à 24 (22.24.0 retenu), MariaDB 11.4, PostgreSQL 9.6 (obsolète, écarté), git, curl, crontab, `cloudlinux-selector` disponibles.
- Les adresses IP de GitHub Actions changent sans cesse, alors que o2switch n'autorise le SSH que pour 5 adresses : méthode de déploiement automatique à adapter (en cours d'étude).
- Rattachement d'un sous-domaine personnalisé à une lune : à valider avant la production.
- Commande exacte de redémarrage de l'application : à valider au premier déploiement.
- Sans GitHub Pro (≈ 4 $/mois), la protection de la branche `main` d'un dépôt privé ne peut pas être imposée techniquement : la règle « pas de modification directe de `main` » est respectée par procédure. Facultatif.
