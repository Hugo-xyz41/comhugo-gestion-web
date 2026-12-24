# Suivi du projet — COM'HUGO GESTION WEB

Dernière mise à jour : 14 décembre 2026 — toutes les phases du cahier des charges sont en production

## Phases

| Étape | Contenu | État |
|---|---|---|
| 0. Fondations | Architecture, dépôt, documentation, environnements, déploiement continu, squelette applicatif | ✅ Validée par Hugo le 12/12/2026 |
| 1 | Authentification, base de données, clients, sites, prestations, catalogue des formules de maintenance | ✅ Terminée — `v0.2.0` en production le 12/12/2026 |
| 2 | Échéances, calendrier, rappels J-60/J-45/J-30/J-15/J-7/J-1, anti-doublon, page « Règles » | ✅ Terminée — `v0.4.0` en production le 13/12/2026 |
| 3 | Modèles d'e-mails HTML, SMTP, file de validation, historique des envois, page « E-mails », e-mail libre, « Renvoyer », e-mails sur la fiche client | ✅ Terminée — `v0.4.0` en production le 13/12/2026 |
| 4 | Prospection, relances, oppositions et RGPD ; modèles d'e-mails HTML ; e-mails en texte simple signés ; rappel proposant les formules | ✅ Terminée — `v0.4.0` en production le 13/12/2026 |
| 5 | Fiches techniques, extensions WordPress, alertes d'obsolescence ; vue en fiches, logos, code couleur des échéances | ✅ Terminée — `v0.5.0` en production le 13/12/2026 |
| 6 | Audits SEO, PageSpeed Insights, rapports PDF | ✅ Terminée — `v0.6.0` en production le 14/12/2026 |
| 7 | Tableau de bord complet, rapport quotidien 9 h, imports Trello CSV/XLSX, exports | ✅ Terminée — `v0.7.2` en production le 14/12/2026 (7a tableau de bord et rapport 9 h, surveillance des sites, 7b export clients et contacts ; import Trello écarté par Hugo) |

## Étape 0 — détail

- [x] Analyse du cahier des charges (17 points)
- [x] Choix de l'hébergement : o2switch Cloud (validé par Hugo le 11/12/2026)
- [x] Documentation technique initiale (`docs/`)
- [x] Vérifications automatiques GitHub Actions (types, tests, compilation)
- [x] ~~Installation d'outils sur le Mac~~ : abandonnée à la demande de Hugo (aucune installation n'a été effectuée)
- [x] Dépôt privé GitHub `Hugo-xyz41/comhugo-gestion-web` + clé d'accès limitée à ce dépôt
- [x] Lune de préproduction `sc3lmay3747` (serveur `travers.o2switch.net`, adresse `sc3lmay3747.universe.wf`)
- [x] Lune de production `sc4lmay3747` (même serveur), accès SSH activé
- [x] Accès SSH à la préproduction (IP de Hugo autorisée, port 22, clé `comhugo_o2switch`) et inventaire du serveur (11/12/2026)
- [x] Base MariaDB `sc3lmay3747_gestion` + configuration secrète générée sur le serveur (`shared/.env`, droits 600)
- [x] Squelette Next.js + charte graphique + page de santé `/api/sante` (3 tests)
- [x] Application Node.js déclarée dans cPanel ; préproduction en ligne : https://sc3lmay3747.universe.wf (santé : ok, base : ok)
- [x] Clé GitHub en lecture seule créée sur la préproduction
- [x] Clé déclarée dans GitHub (lecture seule) ; circuit complet validé le 11/12/2026 : récupération GitHub → tests → compilation → activation → contrôle de version → retour arrière
- [ ] Certificat SSL de la préproduction : l'adresse `*.universe.wf` reste en certificat auto-signé (accepté pour la préproduction, usage personnel)
- [x] ~~Sous-domaine `gestionsiteweb.comhugo.xyz`~~ : abandonné — o2switch refuse un sous-domaine d'un domaine appartenant à un autre compte (« comhugo.xyz appartient déjà à un autre utilisateur »)
- [x] Domaine dédié **`gestor.wf`** acheté par Hugo (Scaleway, 11/12/2026), serveurs DNS `ns1/ns2.o2switch.net`, déclaré sur la lune de production
- [x] Production : base `sc4lmay3747_gestion`, configuration secrète, clé GitHub en lecture seule (port 443), scripts installés
- [x] Certificat SSL Let's Encrypt valide pour `gestor.wf`
- [x] Clé GitHub de la production déclarée par Hugo (lecture seule), accès vérifié
- [x] Application Node.js déclarée sur `gestor.wf` ; page « Aucune version n'est encore publiée » tant que Hugo n'a rien publié
- [x] Cron production : `surveiller-publications.sh` toutes les 5 min (essai manuel : ok)
- [x] Sauvegarde nocturne 3 h 15 sur les deux lunes (`sauvegarder.sh`, essai ok) + sauvegarde avant chaque mise en ligne
- [x] Script de copie hors serveur vers NextCloud installé sur les deux lunes
- [x] Copie hors serveur active en production (NextCloud `s04.swdrive.fr`, dossier `comhugo-sauvegardes/sc4lmay3747/`) : premier envoi vérifié le 12/12/2026 (tailles identiques). Préproduction volontairement sans copie (données de test).
- [x] Mode maintenance (`maintenance.sh`) testé en préproduction ; aucune mise en ligne automatique pendant une maintenance
- [x] Restauration (`restaurer.sh`) testée en préproduction le 11/12/2026 : base et pièces jointes revenues exactement à l'état sauvegardé (le premier essai a révélé qu'une table créée après la sauvegarde subsistait : corrigé, la base est désormais vidée avant restauration)
- [x] Vérification de santé : certificat contrôlé, sauf pour l'adresse technique `*.universe.wf` de la préproduction
- [x] Fondations validées par Hugo, fusionnées dans `main` et publiées en `v0.1.0` le 12/12/2026 : mise en ligne automatique sur https://gestor.wf à 00 h 17, santé « ok » (configuration, base), sauvegarde avant mise en ligne faite

## Étape 1 — détail

### 1a · Connexion et double authentification — ✅ validée par Hugo le 12/12/2026
- [x] Tables `users`, `recovery_codes`, `sessions`, `setup_tokens`, `login_attempts`, `activity_log` (migration `001_authentification`)
- [x] Migrations appliquées automatiquement par `deployer.sh` après la sauvegarde (testé en préproduction le 12/12/2026)
- [x] Création du compte par lien à usage unique (`bin/creer-lien-admin.sh`), réinitialisation (`--reinitialiser`)
- [x] Connexion e-mail + mot de passe puis code TOTP ou code de secours ; anti-rejeu ; limitation des tentatives
- [x] Page Sécurité : changement de mot de passe, nouveaux codes de secours, fermeture des autres sessions
- [x] 41 tests réussis le 12/12/2026, dont 12 sur une vraie base MariaDB (base de test séparée `sc3lmay3747_test`)
- [x] Mise en ligne en préproduction (version `e933af3`) : pages, redirections et en-têtes vérifiés
- [x] Test par Hugo le 12/12/2026 : création du compte par lien unique, QR code, connexion en deux étapes réussies (journal : `compte_cree`, `connexion` par code)
- [x] Validation de 1a par Hugo (12/12/2026)
- [x] Adresse IP enregistrée = celle du visiteur (et non celle du serveur o2switch) : la limite par IP est efficace (12/12/2026)
- [x] **Avant toute publication de `v0.2.0`** : installer le nouveau `deployer.sh` (avec migrations) sur la lune de production, avec l'accord de Hugo

### 1b · Clients, contacts, sites — ✅ validée par Hugo le 12/12/2026, avec le complément « type de site » (branche `fonction/etape-1b-clients`)
- [x] Tables `clients`, `contacts`, `sites` (migration `002_clients_contacts_sites`, appliquée en préproduction le 12/12/2026)
- [x] Fiches : création, modification, archivage / restauration (rien n'est supprimé), historique par client
- [x] Contrôles en français ; doublons refusés : nom de client (accents, majuscules, « & » ignorés), e-mail au sein d'un client, adresse de site (avec ou sans https / www)
- [x] Listes Clients (recherche nom, contact, e-mail, site ; filtre statut ; archivés) et Sites ; chiffres sur l'accueil
- [x] Dates de création/reprise en type `date`, affichées sans décalage de fuseau ; horodatages affichés à l'heure de Paris
- [x] 58 tests réussis le 12/12/2026 (dont 9 sur base réelle pour les fiches)
- [x] 4 fiches « TEST · … » créées en préproduction (`bin/donnees-test.sh`)
- [x] Test et validation par Hugo (12/12/2026) : « tout le reste est ok »
- [x] Complément demandé : type de site Vitrine (bleu léger) / E-commerce (violet léger) / Autre (gris), migration `003_type_site`, filtre, légende, répartition sur l'accueil (en préproduction le 12/12/2026)
- [ ] Coup d'œil de Hugo sur le code couleur
### 1c · Prestations, périodes, devis, formules, calendrier — ✅ validée par Hugo le 12/12/2026 (branche `fonction/etape-1c-prestations`)
- [x] Migration `004_prestations` (formules, prestations, périodes, devis, pièces jointes), appliquée en préproduction le 12/12/2026
- [x] 6 formules créées **vides** (noms du cahier des charges) ; page « Formules » pour que Hugo saisisse description, tarif, prestations incluses, conditions
- [x] Prestations par site (plusieurs par site, chacune indépendante) ; doublon refusé (même type et même intitulé sur un site) ; formule limitée au type du site
- [x] Périodes annuelles : échéance technique et date limite de signature **distinctes** ; par défaut échéance = un an, date limite = 30 jours avant (choix de Hugo) ; TVA 20 % modifiable ; TTC calculé
- [x] Étapes : contrat en cours, à préparer, devis envoyé, devis signé, confirmé, résilié ; « Expiré » calculé ; alertes « date limite de signature dépassée » / « échéance dépassée »
- [x] Renouvellement annuel : période suivante dupliquée et modifiable, précédente marquée confirmée, double création impossible
- [x] Devis : signature saisie à la main, PDF signé stocké hors du dossier public, téléchargement réservé à la session
- [x] **Calendrier** (onglet « Calendrier ») : vues mois, trimestre, année + liste chronologique avec montants TTC à renouveler ; placé sur la **date d'échéance**
- [x] Code couleur : type de site (bleu / violet / gris) + **repère vert** hébergement ou domaine (calendrier, listes, fiches)
- [x] Page « Prestations » (filtres type, état), compteurs sur l'accueil, historique par contrat
- [x] 82 tests réussis le 12/12/2026 (dont dates Paris/UTC, heure d'été, 29 février, TVA, doublons, renouvellements, PDF)
- [x] 5 prestations TEST en préproduction (dates calculées à partir du jour)
- [x] Test et validation par Hugo (12/12/2026)
- [x] Fiches TEST effacées de la préproduction (12/12/2026)
- [x] 12/12/2026 : nouveau `deployer.sh` installé en production avec l'accord de Hugo (ancien conservé : `bin/deployer.sh.ancien`) ; 1a + 1b + 1c fusionnées dans `main` (PR #2)
- [x] `v0.2.0` publiée par Hugo le 12/12/2026, en ligne à 13 h 27 (sauvegarde, migrations 001 à 004) ; compte de production créé par Hugo, double authentification active, 10 codes de secours. Restait avant `v0.2.0` (fait) : installer le nouveau `deployer.sh` en production (accord de Hugo), fusionner 1b et 1c

## Étape 2 — détail (branche `fonction/etape-2-rappels`)

- [x] Migration `006_rappels` : `app_settings`, `reminders` (clé unique période + date limite + délai), `job_runs`, `service_periods.deadline_set_on`
- [x] Calcul à partir de la **date limite de signature du devis**, délais J-60, 45, 30, 15, 7, 1 (réglables)
- [x] Choix de Hugo : rattrapage **seul le plus récent**, arrêt **dès le devis signé**, calcul **à 7 h** (Paris) — tous réglables
- [x] Recalcul immédiat après modification d'une période, d'une étape, d'un devis, du statut ou de l'archivage d'une prestation
- [x] Tâche planifiée : `bin/taches.sh` toutes les 15 min → `POST /api/taches` (secret `CRON_SECRET`), une fois par jour, verrou anti double exécution, journal des exécutions ; bouton « Lancer le calcul maintenant »
- [x] Page **« Rappels »** (à traiter / historique, « Traité » ou « Ignorer » avec note), rappels sur la fiche prestation, compteur sur l'accueil
- [x] Page **« Règles »** (demande de Hugo) : récapitulatif de toutes les règles, réglages modifiables (rappels, date limite proposée, TVA proposée), dernières exécutions et modifications
- [x] **Aucun e-mail** : la préparation des messages arrive à l'étape 3
- [x] 101 tests réussis le 12/12/2026 (doublons, rattrapage, date modifiée, arrêt, heure d'été/hiver, verrou, réglages)
- [x] Préproduction (12/12/2026) : migration 006 appliquée, cron `taches.sh` toutes les 15 min, fiches TEST (2 rappels : J-60 et J-15), `/api/taches` refuse sans secret (401)
- [x] Essai et validation par Hugo (13/12/2026)
- [x] Fusion dans `main` et publication de `v0.4.0` par Hugo (13/12/2026)
- [x] Production : cron `taches.sh` ajouté le 13/12/2026 avec l'accord de Hugo (toutes les 15 min, calcul une fois par jour à 7 h) ; premier calcul de contrôle réussi

## Étape 3 — détail (branche `fonction/etape-3-emails`, partie de `fonction/etape-2-rappels`)

Choix de Hugo (13/12/2026) : page « E-mails » limitée aux e-mails **envoyés par l'application** ; **copie cachée** de chaque envoi à Hugo ; rédaction en **texte simple mis en page** ; « Renvoyer » = **copie identique** (adresse modifiable).

- [x] Migration `007_emails` : `smtp_settings` (mot de passe chiffré), `email_templates` (modèle « Rappel de renouvellement », texte proposé à relire par Hugo), `outbound_emails` (historique complet)
- [x] Page **« E-mails »** : tous les e-mails envoyés avec date et destinataire, filtres (envoyés, brouillons, à vérifier / erreurs), recherche
- [x] **« Écrire un e-mail »** depuis la page E-mails ou la fiche client (contacts proposés, modèles), aperçu, puis **envoi en deux temps** (« Envoyer… » → « Oui, envoyer maintenant »)
- [x] **« Renvoyer »** : copie identique à la même adresse ou à une autre, reliée à l'original
- [x] Fiche client : carte **« E-mails »** (uniquement les e-mails de ce client) + historique
- [x] Rappels : bouton **« Préparer l'e-mail »** (brouillon rempli : prénom, échéance, date limite, montants) ; rappel traité à l'envoi
- [x] Réglages d'envoi (SMTP `mail.comhugo.xyz:465`, TLS 1.3 minimum, mot de passe saisi par Hugo, chiffré), signature, **e-mail d'essai**
- [x] Modèles modifiables, variables contrôlées
- [x] Sécurité : préproduction → adresse de test uniquement ; développement → jamais ; anti double envoi ; « à vérifier » sans nouvelle tentative ; texte échappé, aperçu dans un cadre isolé ; objet et adresses sur une ligne (pas d'injection d'en-têtes)
- [x] 132 tests réussis le 13/12/2026 (dont 31 sur les e-mails, serveur SMTP simulé) ; compilation réussie ; bibliothèque Nodemailer 10.6.6 (aucune dépendance)
- [x] Préproduction (13/12/2026, 12 h 08) : migration 007 appliquée, `EMAIL_REDIRECTION=contact@comhugo.xyz`, fiches TEST rechargées (2 rappels à traiter : J-60 maintenance, J-15 hébergement), santé ok
- [x] Essais et validation par Hugo (13/12/2026)
- [x] Demande de Hugo : **Règles, Sécurité et Se déconnecter** déplacés dans une barre secondaire en haut de page ; le menu principal ne garde que l'outil de gestion
- [x] Fusion dans `main` et publication de `v0.4.0` par Hugo, puis cron `taches.sh` en production (13/12/2026)

## Étape 4 — détail (branche `fonction/etape-4-prospection`, partie de `fonction/etape-3-emails`)

Choix de Hugo (13/12/2026) : onglet **Prospection** dédié ; relances **J+7, J+15 puis J+30** (réglables) ; opposition par **réponse « STOP »** (pas de page publique) ; prospects sans contact depuis **3 ans signalés**, jamais supprimés automatiquement.

- [x] Migration `008_prospection` : `prospects`, `prospect_followups`, `suppression_list`, lien e-mails ↔ prospects, 2 modèles proposés (premier contact, relance)
- [x] Fiches prospect avec provenance, date de collecte et base légale obligatoires ; doublons refusés (prospect ou client : nom, e-mail, site ; adresse en opposition)
- [x] Relances proposées après le premier contact (rempli au premier e-mail envoyé, ou saisi) ; « Préparer la relance » (brouillon, un seul à la fois) ou « Passer » ; arrêt dès que le prospect répond
- [x] Phrase « répondez STOP » ajoutée d'office à chaque e-mail de prospection ; bouton « Il refuse d'être contacté » → liste d'opposition (adresse ou domaine), brouillons annulés
- [x] Liste d'opposition vérifiée avant **chaque** envoi (tous types d'e-mails) ; page « Liste d'opposition » (ajout, retrait journalisé)
- [x] « Transformer en client » : client, contact et site créés en une fois (tout ou rien), e-mails rattachés à la fiche client
- [x] Conservation : signalement à 3 ans sans contact ; « Supprimer le prospect » efface fiche, relances, e-mails et historique (l'opposition reste)
- [x] Règles : relances réglables + règles fixes « Prospection et RGPD » ; compteurs sur l'accueil
- [x] 146 tests réussis le 13/12/2026 (dont 14 sur la prospection) ; compilation réussie
- [x] Préproduction (13/12/2026, 13 h 18) : migration 008 appliquée, fiches TEST rechargées (3 prospects : à contacter, relance n° 1 à faire, 4 ans sans contact ; 2 rappels), santé ok
- [x] Essais par Hugo
- [x] Validée et publiée par Hugo en `v0.4.0` le 13/12/2026

## Ajout — modèles d'e-mails HTML (branche `fonction/modeles-html`, partie de l'étape 4)

Demande de Hugo (13/12/2026) : utiliser ses propres e-mails mis en page en HTML au moment des rappels ; d'autres modèles suivront. Choix : seul « dans 30 jours » change automatiquement (selon l'échéance) ; modèle proposé selon le type de prestation ; publié avec l'étape 4.

- [x] Migration `009_modeles_html` : modèles « texte » ou « HTML », reliés à un type de prestation ; modèle « Fin de contrat de maintenance (HTML) » de Hugo installé (copie : `modeles/maintenance-fin-de-contrat.html`), variable `{{delai_echeance}}`
- [x] E-mails › Modèles : « Nouveau modèle HTML » (code collé, scripts retirés, aperçu) ; « Proposé pour les rappels de… »
- [x] Rappels : liste de choix du modèle à côté de « Préparer l'e-mail » (modèle proposé présélectionné) ; un autre modèle choisi remplace le brouillon
- [x] « dans N jours » recalculé à l'affichage du brouillon et juste avant l'envoi ; version texte générée automatiquement ; bandeau de préproduction en haut
- [x] Brouillon HTML : objet et destinataire modifiables, corps fixe ; renvoi = copie identique
- [x] 159 tests réussis le 13/12/2026 (dont 13 sur les modèles HTML) ; compilation réussie
- [x] Validé par Hugo, publié en `v0.4.0` le 13/12/2026

## Correctif — e-mails en texte simple + signature HTML (branche `correctif/emails-texte-signature`, partie de l'étape 4)

Demande de Hugo (13/12/2026) : tous les e-mails, sauf ses modèles HTML, en texte simple sans mise en page (comme écrits à la main), signés de sa signature HTML, modifiable dans les paramètres.

- [x] Plus de gabarit Com'Hugo (bandeau, fond, cadre) : texte avec la police de la messagerie du destinataire, puis la signature
- [x] Signature HTML de Hugo optimisée (fragment, largeur souple 560 px max avec bloc fixe pour Outlook, entités, lien du site corrigé) ; version texte après « -- »
- [x] Page **E-mails › Signature** (aussi dans le menu du haut « Signature e-mail ») : aperçu, code modifiable (page complète acceptée, scripts retirés), « Rétablir la signature d'origine » ; la signature n'est plus dans les réglages d'envoi
- [x] Brouillons texte remis à jour à l'affichage et avant l'envoi (nouvelle signature appliquée) ; renvois et modèles HTML inchangés
- [x] 163 tests réussis le 13/12/2026 ; compilation réussie
- [x] Validé par Hugo, publié en `v0.4.0` le 13/12/2026
- Point signalé à Hugo : logo animé de la signature lourd (487 Ko)

## Correctif — e-mail de rappel : proposer le renouvellement et les formules (même branche)

Demande de Hugo (13/12/2026) : ses devis et factures sont faits dans **Henrri** (facturation électronique). L'application n'envoie aucun devis : l'e-mail de rappel annonce l'échéance, rappelle l'importance d'un site à jour et propose le renouvellement ; le client répond avec son choix, Hugo fait le devis dans Henrri puis le note dans l'application (envoyé, signé).

- [x] Migration `010_offre_renouvellement` : résumé court de chaque formule pour l'e-mail (rédigé à partir du contenu « vitrine » saisi par Hugo, modifiable dans Formules) ; nouveau texte du modèle de rappel (s'il n'a pas été modifié)
- [x] Variable `{{offre_renouvellement}}`, **sans aucun prix** (choix de Hugo : prix uniquement sur le devis) : maintenance → formules n°1/n°2/n°3 de la même taille de site (formule actuelle signalée) + « OPTION : 🌐 Gestion du nom de domaine et de l'hébergement » ; hébergement (+ domaine) → l'hébergement ; formule groupée → contrat actuel + formules de maintenance
- [x] Formules e-commerce : pas encore de contenu → seul le nom apparaît
- [x] 170 tests réussis le 13/12/2026 ; compilation réussie
- [x] Validé par Hugo le 13/12/2026 (prix retirés à sa demande)

## Production — `v0.4.0` (13/12/2026)

- [x] Publiée par Hugo ; mise en ligne automatique réussie (sauvegarde, migrations 006 à 010, santé ok)
- [x] Mot de passe SMTP saisi par Hugo dans l'application ; e-mail d'essai envoyé avec succès
- [x] Cron `taches.sh` ajouté (liste complète réécrite, deux tâches existantes conservées, copie : `~/comhugo-gestion/crontab-avant-taches.txt`)
- [ ] Saisie des vraies données par Hugo ; relecture des résumés des formules
- [x] Textes des formules e-commerce fournis par Hugo le 13/12/2026 : migration `011_formules_ecommerce` (branche `correctif/formules-ecommerce`), résumés pour l'e-mail rédigés à partir de ces textes — à publier en `v0.4.1`
- Point signalé : logo animé de la signature lourd (487 Ko)

## Étape 5 — fiches techniques (13/12/2026, en production depuis `v0.5.0`)

Choix de Hugo : remplissage en **collant les infos « Santé du site »** de WordPress (saisie manuelle toujours possible) ; **contrôles automatiques chaque nuit** (sources publiques uniquement) ; fiche à revérifier au bout de **3 mois** (réglable).

- [x] Fiche site `/sites/[id]` : alertes, informations techniques (environnement, sécurité), référence du gestionnaire de mots de passe — **un texte qui ressemble à un mot de passe est refusé**
- [x] Extensions WordPress : nom, version, active/inactive, dernière vérification, commentaires, identifiant wordpress.org (corrigeable)
- [x] « Coller les infos Santé du site » : aperçu des changements (informations, extensions ajoutées / mises à jour / retirées), puis « Appliquer » ; les champs saisis à la main sont conservés
- [x] Contrôles de nuit (après les rappels, une fois par jour) : dernière version de WordPress et des extensions gratuites (api.wordpress.org), extensions retirées de l'annuaire, fin de support PHP (endoflife.date), expiration du certificat SSL relevée sur le site ; bouton « Contrôler maintenant » ; au plus 300 extensions interrogées par nuit ; une source injoignable ne change rien
- [x] Alertes internes (aucun e-mail) : urgent / à prévoir / à compléter, sur la fiche, page « Technique » (interventions), 3 compteurs sur l'accueil, règles et délai réglable dans « Règles »
- [x] Tests automatiques : lecture Santé du site, versions, alertes, base réelle avec sources simulées (182/182)
- [x] Essai et validation par Hugo (13/12/2026 : « tout est ok »)
- [x] Contrôles de nuit : en production, lancés par la tâche planifiée existante (`taches.sh`, toutes les 15 min) dès le prochain calcul du matin ; « Contrôler maintenant » marche toujours

## Vue en fiches, logos, pictogrammes (13/12/2026, en production depuis `v0.5.0`)

Demande de Hugo après validation de l'étape 5. Choix : colonnes **par mois** d'échéance ; logo **ajusté entier sur fond blanc** ; **icônes dessinées** (jeu libre Lucide).

- [x] Vue en fiches `/calendrier/fiches` (onglet « Fiches » du calendrier, bouton sur la page Sites) : 12 colonnes Janvier → Décembre selon l'échéance la plus proche, « Hors suivi », « Archivés » (option) ; fiche = logo, couleurs (type, hébergement, alerte urgente), client, période colorée (rouge dépassée, orange < 60 j, vert réglée), étape du devis, nombre de prestations, alertes techniques, tarif annuel HT ; ouverture sur le mois en cours
- [x] Logo par site : préparé dans le navigateur (carré blanc 256 × 256 PNG, image d'origine jamais envoyée), vérifié par le serveur, stocké en base (inclus dans les sauvegardes) ; affiché sur la fiche site, la liste des sites, la fiche client et les fiches ; sans logo : initiale aux couleurs du type
- [x] Pictogrammes : menu, boutons (choisis automatiquement d'après leur texte), titres de cartes, accueil
- [x] Contraste : fond plus marqué, filets et textes secondaires plus foncés, en-têtes de cartes teintés, menu actif en violet foncé
- [x] Tests : 187/187
- [x] Retour de Hugo (13/12/2026) : « le design est bien » ; demande d'échéances bien plus visibles, d'un code couleur hébergement / maintenance, d'une page Règles détaillant les e-mails et d'une page Rappels plus claire
- [x] Code couleur des échéances : **hébergement / domaine en vert**, **maintenance en bleu canard**, les deux pour la formule complète ; fond de la date : rouge (dépassée ou en alerte), orange (< 60 jours), coche (renouvellement réglé)
- [x] Sites : échéance de chaque prestation affichée en grand (date, délai restant), liste triée par échéance la plus proche (ou alphabétique), compteurs « dépassées » / « moins de 60 jours » / « sans prestation »
- [x] Vue en fiches : bandeau de couleur hébergement / maintenance, une pastille par échéance, fiches plus compactes (colonnes plus étroites) pour voir plus de sites
- [x] Règles : carte « E-mails : qui envoie quoi, et quand » (rappel : aucun e-mail automatique ; frise d'exemple avec les réglages actuels ; tableau des 6 sortes d'e-mails, destinataire et modèle utilisé)
- [x] Rappels : 3 étapes expliquées (automatique / c'est vous), regroupement « Urgent », « Dans le mois », « Plus tard », compte à rebours des jours pour faire signer, frise rappel → signature → échéance, logo du site
- [x] Tests : 190/190, déployé en préproduction (96e88c2)
- [x] Essai et validation par Hugo (13/12/2026 : « tout est ok »)
- [x] Publiée en `v0.5.0` par Hugo le 13/12/2026 (avec l'étape 5) : migrations 012 et 013 appliquées en production, version active et en bonne santé
- [x] Données d'essai de la préproduction effacées avec l'accord de Hugo (13/12/2026, sauvegarde `20261213-224009` faite juste avant) : 5 clients (dont « Hugo Leroy »), contacts, sites, prestations, rappels, devis, e-mails, prospects ; compte, réglages, modèles et formules conservés

## Étape 6 — audits SEO (14/12/2026, branche `fonction/etape-6-seo`, en préproduction pour essai)

Choix de Hugo : **50 pages** lues par site ; **clé Google PageSpeed** créée par Hugo (guidé), saisie dans l'application et chiffrée ; audits **à la main + campagne mensuelle** la nuit (réglable : mensuelle, trimestrielle, jamais) ; rapport PDF **pour Hugo uniquement** (document de travail détaillé).

- [x] Page « Audits SEO » (menu) : tous les sites actifs avec leurs notes (globale, technique, éditorial, performance) et l'évolution ; « Lancer l'audit » par site ; « Auditer tous les sites » ; état de la file ; clé Google (saisie, remplacement, retrait)
- [x] Fiche site : carte « Audit SEO » (notes, lien vers le dernier audit, lancer / relancer)
- [x] Robot d'audit poli : robots.txt respecté (pages interdites jamais lues, Crawl-delay), une requête par seconde au plus, un audit à la fois, 50 pages (accueil, liens, sitemap), adresses internes du serveur refusées, aucune protection contournée
- [x] 26 contrôles : technique (disponibilité, temps de réponse, HTTPS, robots.txt, sitemap, indexabilité, canonical, pages en erreur, liens cassés internes et 15 externes, redirections, structure des URL), éditorial (title, meta description, H1, hiérarchie, quantité de contenu, ALT, maillage et pages orphelines, contenus en double), performance (note Google mobile, Core Web Vitals des vrais visiteurs, temps de chargement, images, poids, ressources bloquantes, affichage mobile)
- [x] Chaque contrôle : critique / à améliorer / correct / **non vérifié** (jamais supposé) avec recommandation concrète et adresses concernées ; notes sur 100 (non vérifié exclu) ; liste « Corrections à effectuer » par priorité
- [x] Historique : chaque audit conservé (notes, constats, pages) ; flèches d'évolution et « avant : … » par contrôle
- [x] Rapport PDF aux couleurs de Com'Hugo (notes, corrections, mesures Google, détail par catégorie, annexe des pages) ; vérifié dans la version compilée
- [x] Règles : réglage de la campagne + règles fixes des audits ; aucun e-mail envoyé
- [x] Pistes de correction adaptées au constructeur du site (Divi ou Elementor, pris dans la fiche technique ou repéré dans le code de la page d'accueil), dans l'audit et le PDF (demande de Hugo, 14/12/2026)
- [x] Détail page par page de chaque contrôle (bouton « Voir le détail et les correctifs ») : ce qui a été trouvé (titres H1 relevés, texte du title, images sans ALT…) et un correctif proposé, tiré du contenu de la page (à relire) ; aussi dans le PDF ; lien vers la fiche technique si le constructeur n'est pas reconnu (demande de Hugo, 14/12/2026)
- [x] Logo Com'Hugo : en-tête de l'application, page de connexion, favicon et rapports PDF ; « Vos coordonnées » réglables dans Règles, reprises en pied de chaque page du PDF ; mise en page du PDF corrigée (chevauchements) (demande de Hugo, 14/12/2026)
- [x] Tests : 217/217 (robot sur site simulé, robots.txt, contrôles, notes, PageSpeed, PDF, file d'attente et campagne sur base réelle)
- [x] Essai par Hugo en préproduction : clé Google créée, audits de pc-se.fr, PDF, logo et coordonnées — validé par Hugo le 14/12/2026
- [x] Publiée en `v0.6.0` par Hugo le 14/12/2026 (PR #10) : sauvegarde puis migrations 014, 015 et 016 appliquées en production, version active et en bonne santé
- [x] Alerte GitHub « Google API Key » : fausse alerte (clés factices des tests, aucune vraie clé dans le dépôt) ; clés factices écrites en deux morceaux (PR #11), alerte fermée par Hugo
- [ ] En production, par Hugo : coller la clé Google dans « Audits SEO » et remplir « Vos coordonnées » dans Règles
- [ ] Plus tard (prévu au cahier des charges) : connexion à Google Search Console (impressions, clics, positions)

## Étape 7a — tableau de bord complet et rapport quotidien (14/12/2026, branche `fonction/etape-7a-tableau-de-bord`, en préproduction pour essai)

Découpage validé par Hugo le 14/12/2026 : 7a (tableau de bord, filtres, rapport quotidien) puis 7b (imports Trello en JSON, CSV et Excel avec correspondance des colonnes et détection des doublons ; exports CSV et Excel).

- [x] Rapport quotidien calculé chaque jour à partir de 9 h (heure de Paris, réglable), jamais avant le calcul des rappels ; un rapport par jour, figé, conservé (rubrique « Rapports », navigation entre les jours)
- [x] Classement : **urgent** (rappels du jour, e-mails en erreur ou à vérifier, contrats arrivés à échéance, date limite de signature dans 7 jours ou dépassée, devis signé à confirmer dans 15 jours, relances en retard d'une semaine, alertes techniques urgentes), **à prévoir** (devis à préparer, devis envoyés en attente de signature, brouillons, relances du jour), **aucune intervention** (contrats à jour, renouvellements confirmés, rappels déjà envoyés, prestations suspendues ou résiliées) ; chaque élément mène à sa fiche
- [x] Une prestation n'apparaît qu'une fois (si un rappel est à traiter, c'est le rappel qui est listé)
- [x] Résumé par e-mail **à Hugo seul** (adresse réglable, par défaut l'adresse de copie des réglages d'envoi), une seule fois par jour (réservation en base avant l'envoi), désactivable ; mêmes règles d'envoi que les autres e-mails (préproduction : adresse de test uniquement ; développement : rien) ; jamais compté parmi les e-mails aux clients ; bouton « M'envoyer ce résumé »
- [x] Rapport en PDF (logo, coordonnées en pied de page)
- [x] Tableau de bord : actions prioritaires (calculées en direct) avec filtres par date, client, type de prestation, niveau de maintenance, statut, échéance et priorité ; nouveaux chiffres : contrats actifs, hébergements, noms de domaine, contrats de maintenance, sites sans maintenance, e-mails envoyés ce mois-ci, audits SEO réalisés
- [x] Règles : carte « Rapport quotidien — réglable » (heure, résumé oui/non, adresse) ; règles fixes des e-mails mises à jour (seule exception automatique : le résumé à Hugo)
- [x] Tests : 234/234 (classement, filtres, résumé, PDF, heure d'été ; sur base réelle : heure, une seule fois par jour, un seul résumé, préproduction redirigée, développement bloqué, résumé désactivé, historique)
- [x] Essai par Hugo en préproduction : validé le 14/12/2026 (publication groupée avec la surveillance des sites)
- [x] Étape 7b : voir ci-dessous (périmètre réduit par Hugo)

## Surveillance des sites (14/12/2026, branche `fonction/surveillance-sites`, en préproduction pour essai)

Demandée par Hugo le 14/12/2026, avant la publication de 7a. Choix validés : vérification toutes les 15 minutes ; alerte par e-mail immédiate à Hugo seul ; pas de liste noire Google (Web Risk payant) pour l'instant.

- [x] Disponibilité de chaque site actif à chaque passage de la tâche planifiée (15 min) : une visite de la page d'accueil (redirections suivies, 15 s maximum, adresses internes refusées, adresses d'essai `.example` ignorées) ; en panne si injoignable, erreur 5xx, 404, message d'erreur de base de données ou PHP, écran blanc ; « lent » au-delà de 5 s ; un pare-feu qui refuse le robot (401/403/429) n'est pas une panne
- [x] Incident ouvert après 2 échecs de suite (pas de fausse alerte pour une coupure de quelques secondes) ; un seul incident ouvert par site et par type (contrôle fait par la base) ; **une seule alerte** par incident, puis un message « rétabli »
- [x] Analyse de sécurité chaque nuit (à partir de 3 h) : page d'accueil vue par un visiteur et par Google ; signes repérés : message de pirate, spam pharmaceutique ou de casino, texte japonais/chinois inattendu, script dissimulé ou de minage, cadre invisible, liens cachés, redirection vers un autre site, contenu montré seulement à Google, nouveau script externe par rapport à la référence ; bouton « J'ai vérifié : faux signal »
- [x] Marche à suivre pour chaque signe (demandée par Hugo le 14/12/2026) : étapes courtes, fichiers à examiner en priorité (avec le thème WordPress repéré dans la page), texte exact à rechercher (commande grep prête à copier, recherche phpMyAdmin), premiers gestes communs (sauvegarde, mots de passe, administrateurs inconnus, fichiers modifiés récemment, demande d'examen Google) ; sur la page Surveillance et dans l'e-mail d'alerte
- [x] Alertes : à l'adresse du rapport quotidien, jamais à un client ; mêmes règles d'envoi (préproduction : adresse de test ; développement : rien) ; désactivables dans Règles ; jamais comptées parmi les e-mails aux clients
- [x] Page « Surveillance » (état, temps de réponse, disponibilité 24 h / 30 j, constats, historique des incidents, vérification à la demande) ; chiffres sur l'Accueil ; incidents en cours en urgent dans le rapport de 9 h
- [x] Tests : 260/260 (règles de panne et de piratage, marches à suivre ; sur base réelle : 2 échecs avant incident, une seule alerte, retour en ligne, analyse de nuit une fois par jour, faux signal, préproduction redirigée, développement bloqué, alertes désactivées)
- [x] Essai par Hugo en préproduction : validé le 14/12/2026
- [x] Publication `v0.7.0` (avec 7a) par Hugo le 14/12/2026 (PR #12) ; migrations 017 et 018 appliquées
- [x] Correctif `correctif/surveillance-accents-verrous` (constaté en production le 14/12/2026) :
  - fausse alerte « publicité pharmaceutique » sur comhugo.xyz : « cialis » trouvé dans « Spécialisé » (la frontière de mot `\b` ignore les lettres accentuées) → mots entiers reconnus avec les lettres accentuées ;
  - préproduction et production partagent le même serveur MariaDB : les verrous (`GET_LOCK`) portaient le même nom, et la tâche de préproduction, lancée à la même seconde, faisait sauter le tour de la production (surveillance non lancée) → nom de la base ajouté à chaque verrou (rappels, rapport, contrôles techniques, audits SEO, surveillance) ;
  - tests : 262/262
- [x] Publication `v0.7.1` par Hugo le 14/12/2026 (PR #13) ; vérifié à 12 h 30 : surveillance de production et de préproduction lancées à la même seconde, toutes deux réussies (3 sites en ligne en production)
- [ ] Hugo : « Analyser la sécurité maintenant » sur comhugo.xyz pour clore la fausse alerte (sinon close par l'analyse de la nuit)

Limite assumée : l'analyse ne voit que la page d'accueil publique, pas les fichiers du serveur ; l'absence de signe n'est pas une garantie.

## Étape 7b — export clients et contacts (14/12/2026, branche `fonction/etape-7b-exports`, en préproduction pour essai)

Périmètre décidé par Hugo le 14/12/2026 : **pas d'import Trello** (il ressaisira lui-même ses données) ; export « Clients et contacts » seulement, en CSV et Excel.

- [x] Boutons « Exporter (Excel) » et « CSV » sur la page Clients ; l'export reprend les filtres affichés (recherche, statut, archivés), sans la limite de 500 de la liste
- [x] Une ligne par contact avec son client (client sans contact : une ligne) ; colonnes : client, statut, archivé, prénom, nom, fonction, e-mails, téléphone, adresse, code postal, ville, pays, contact archivé, contact principal des sites, sites du client, date de création
- [x] Excel (.xlsx) écrit sans bibliothèque externe (archive ZIP + XML) : cellules en texte (le 0 des téléphones est gardé, aucune formule possible), en-tête en gras, figé et filtrable ; CSV UTF-8 avec BOM, point-virgule, apostrophe devant = + - @ (pas d'injection de formule)
- [x] Réservé à une session connectée ; chaque export est inscrit au journal (données personnelles)
- [x] Tests : 272/272 (fichiers relus octet par octet, CRC ; sur base réelle : lignes, filtres, archives, journal, date de Paris)
- [x] Essai par Hugo en préproduction : validé le 14/12/2026
- [x] Publication `v0.7.2` par Hugo le 14/12/2026 (PR #14) ; vérifié : version active et en bonne santé, export refusé sans connexion (401)

## Mises à jour des sites (14/12/2026, `v0.8.0` en production)

Demandée par Hugo le 14/12/2026.

- [x] Carte « Mises à jour du site » sur la fiche du site : case « Site entièrement mis à jour » (obligatoire pour enregistrer), date (aujourd'hui par défaut, jamais dans le futur), note facultative (2 000 caractères)
- [x] Dernière mise à jour affichée (date et ancienneté, note) ; historique des 20 dernières ; chaque mise à jour inscrite au journal ; rien n'est supprimé (table `site_updates`, migration 019)
- [x] Tests : 276/276
- [x] Rendu plus visible et ludique (demande de Hugo, 14/12/2026) : carte en tête de fiche, pastille de couleur à côté du nom (vert ≤ 30 jours, orange ≤ 90, rouge au-delà ou jamais), jauge, grande case animée, date et note qui apparaissent une fois cochée, bandeau « Bravo ! » avec confettis (animations coupées si le Mac demande moins d'animations)
- [x] Publication `v0.8.0` par Hugo le 14/12/2026 (PR #16) ; vérifié : migrations 019 et 020 appliquées, sauvegarde avant déploiement, version active et en bonne santé à 21 h 39

## Google Search Console (14/12/2026, `v0.8.0` en production, liaison en attente)

Demandée par Hugo le 14/12/2026. Choix : connexion par **compte de service** (lecture seule), données **Recherches Google** et **Sitemaps** (pas l'indexation de l'accueil).
L'API ne donne ni les « Problèmes de sécurité » ni les « Actions manuelles » : non proposés.

- [x] Connexion : fichier de clé JSON collé sur la page Audits SEO, vérifié auprès de Google, chiffré (`app_settings` « searchconsole.compte »), jamais réaffiché ; jeton signé RS256 avec `node:crypto` (aucune bibliothèque ajoutée) ; retrait possible (clé et données effacées)
- [x] Choix automatique de la propriété de chaque site : préfixe d'URL de même origine (avec ou sans www) d'abord, sinon propriété « domaine »
- [x] Recherches : clics, impressions, taux de clic, position sur 28 jours (finissant 3 jours avant aujourd'hui), comparés aux 28 précédents ; 10 principales requêtes et pages
- [x] Sitemaps : dernière lecture par Google, erreurs, avertissements ; alerte s'il y a une erreur ou aucun sitemap (rejoint les alertes techniques du site et les interventions)
- [x] Actualisation chaque jour à partir de 6 h (tâche planifiée), ou à la demande (tous les sites ou un site) ; table `search_console_sites` (migration 020) ; aucun e-mail
- [x] Affichage : carte sur la fiche du site, liste des sites sur la page Audits SEO, section « Recherches Google » dans le PDF d'audit
- [x] Tests (Google simulé, clé RSA générée pour l'essai) : 290/290
- [x] Hugo : projet Google Cloud « comhugo-gestion », clé PageSpeed, compte de service créé et clé collée en préproduction (acceptée par Google)
- [ ] **En attente (bug Google)** : la Search Console refuse d'ajouter le compte de service (« adresse e-mail introuvable »), bug connu depuis avril 2026 pour les comptes de service récents. Hugo met cette étape de côté (14/12/2026). À réessayer plus tard ; si le blocage persiste, proposer la connexion par le compte Google de Hugo (OAuth, lecture seule).
- [ ] En production après publication : créer une nouvelle clé JSON du même compte de service et la coller sur gestor.wf

## Fiche du site et maintenance plus visibles (14/12/2026, branche `fonction/fiche-site-maintenance`, en préproduction pour essai)

Demandée par Hugo le 14/12/2026 (« début du contrat » et « début de la période » n'étaient pas clairs).

- [x] Fiche du site : carte « Maintenance et prestations » tout en haut ; pour chaque prestation, cases de couleur avec pictogramme : prix annuel (violet), début de l'année en cours (bleu), fin / échéance (vert, orange à moins de 60 jours, rouge si dépassée), client depuis (début du contrat) ; boutons « Renouveler » et « Gérer » ; « Ajouter une maintenance ou une prestation »
- [x] Pastille « 🛠 Échéance … » à côté du nom du site (prochaine échéance à suivre)
- [x] Formulaires de prestation et de période : prix, début et fin en haut dans des cases de couleur avec pictogrammes, TTC calculé en direct ; libellés clarifiés : « Début du contrat (première souscription) » = date fixe de la toute première souscription ; « Début de l'année en cours » / « Fin de l'année en cours » = la période payée, qui change à chaque renouvellement
- [x] Accès à la fiche : bouton « Fiche du site » dans la liste des sites et sur la fiche client ; le lien « Site » d'une prestation mène à la fiche du site
- [x] Navigation raccourcie (demande de Hugo) : la fiche du site devient le point central. Barre de raccourcis qui reste visible (Maintenance, Alertes, Mises à jour, Technique, Extensions, SEO, Search Console, Modifier le site) ; cartes réordonnées (maintenance, alertes et mises à jour d'abord, logo en dernier) ; depuis la fiche, boutons directs « Modifier prix et dates », « Ajouter le devis », « Renouveler », « Formule et contrat » et changement d'étape sur place ; après enregistrement, retour à la fiche du site (« ?depuis=site ») ; un site créé ou modifié s'ouvre sur sa fiche ; fil d'Ariane Clients › client › site › prestation
- [x] Visuels des formules fournis par Hugo (`public/formules/maintenance-essentielle|classique|premium.jpg`, 500×500) : engrenage = 1 Essentielle, pinceau = 2 Classique, fusée = 3 Premium ; affichés sur la fiche du site, la fiche client, la prestation, les formules et dans le formulaire (légende)
- [x] Bloc « Maintenance du site » d'une autre couleur (demande de Hugo) : fond violet très foncé et rouge Com'Hugo, tuiles blanches très contrastées, bouton « Renouveler » rouge ; même style sombre pour les prestations sur la fiche client ; raccourci « Maintenance » mis en avant
- [x] Contrastes renforcés dans toute l'application (textes secondaires plus foncés, filets plus visibles)
- [x] Tests : 290/290
- [ ] Essai par Hugo en préproduction, puis publication

## E-mails de fin de contrat automatiques (15/12/2026, branche `fonction/favicon-et-ergonomie`, en préproduction pour essai)

Décision de Hugo du 14/12/2026 : **nouvelle règle** — le modèle HTML de fin de maintenance part automatiquement au client, Hugo en copie, à J-90, J-60, J-45, J-30, J-15 et J-7 avant la fin du contrat ; pour le reste, relance manuelle en texte simple.

- [x] Interrupteur dans Règles (« E-mails de fin de contrat automatiques »), **désactivé par défaut** : c'est Hugo qui l'active ; paliers réglables (au moins 7 jours d'écart)
- [x] Tâche du matin (à partir de l'heure du calcul des rappels) : modèle HTML relié au type de prestation, contact principal du site, copie visible à Hugo (adresse du rapport / copie cachée / expéditeur) ; un seul e-mail par période et par palier (clé unique en base), jamais deux le même jour ; rattrapage d'un palier manqué 6 jours au plus ; arrêt au devis signé (règle d'arrêt), prestation arrêtée ou archivée ; opposition respectée ; préproduction → adresse de test sans copie ; développement → rien (palier libéré)
- [x] Bloc du modèle HTML : « Fin du contrat dans X jours » (recalculé le jour de l'envoi) ; paragraphe d'accueil plus amical avec prénom, site et date (seuls les textes d'origine sont remplacés)
- [x] Nouveau modèle texte « Relance : avez-vous reçu mon e-mail ? » proposé d'office sur les rappels quand l'envoi automatique est actif (et que la prestation a un modèle HTML)
- [x] Rappel de renouvellement réécrit, ton chaleureux (seulement s'il n'a pas été retouché par Hugo)
- [x] Rappels : badge « J-NN avant la fin du contrat », frise « Fin du contrat (J-NN) », e-mails automatiques déjà envoyés affichés
- [x] Règles : prochains envois (30 jours) et derniers envois automatiques ; tableau « qui envoie quoi » et règles fixes mis à jour ; CLAUDE.md mis à jour
- [x] Tests : 305/305 (migration 022)
- [x] Page « E-mails automatiques » (/emails/automatiques, lien depuis E-mails et Règles) : recherche instantanée par site, adresse ou client (sans recharger la page) ; par site et par contrat, frise J-90 → J-7 : envoyé (date, lien vers l'e-mail), prévu, non envoyé
- [x] Page 3, fiche client : bandeau sombre (sites suivis, contrats en cours et total TTC annuel, prochaine échéance colorée selon l'urgence, contact principal avec boutons Écrire / Appeler), sommaire collant, sites et maintenance en premier, contacts avec initiales et boutons e-mail / téléphone, historique replié au-delà de 8 lignes
- [x] Listes de choix des formules : 🛡️ Essentielle, 🖌️ Classique, 🚀 Premium (vitrine et e-commerce)
- [x] Page 4, calendrier : barre sombre (navigation, vues, nombre d'échéances, TTC, en alerte, moins de 60 jours), grille contrastée (aujourd'hui encadré), étiquettes colorées selon l'urgence avec picto de formule, liste avec bloc date ; clic → maintenance de la fiche du site
- [x] 5 clients d'exemple (une maintenance différente chacun) ajoutés à `donnees-test.sh` : préproduction uniquement (refus si APP_ENV ≠ preproduction ou si le serveur est celui de gestor.wf)
- [x] Bouton « Site entièrement mis à jour » en haut de la fiche d'un site (15/12/2026) : après confirmation, la mise à jour du jour est notée et l'e-mail HTML « Votre site web est en parfaite santé » part au contact du site, Hugo en copie ; une fois par jour au plus (migration 023, modèle `modeles/site-mis-a-jour.html`, remplaçable dans E-mails › Modèles)
- [x] E-mail HTML « maintenance expirée » à J+30 pour un contrat de maintenance non renouvelé (même interrupteur que J-90…J-7, option oui/non dans Règles, une seule fois, rattrapage 6 jours ; modèle `modeles/maintenance-expiree.html`)
- [x] v0.10.0 publiée par Hugo le 15/12/2026 (01 h 20).
- [x] v0.11.0 (pleine largeur : accueil, listes, prospection, SEO, règles, formules) publiée par Hugo le 15/12/2026 (09 h 40).
- [x] Pleine largeur, suite (branche fonction/pleine-largeur-2) : Surveillance (bandeau sombre de 6 compteurs, sites en cartes à liseré coloré, incidents en bandeau), Technique (compteurs, interventions en cartes, fiches à remplir en bandeau), Rapports (rapport du jour en bandeau sombre, anciens rapports en cartes), détail d'un rapport (chiffres et filtres en bandeau), détail d'un audit SEO (notes en bandeau, sections côte à côte), fiche prospect (deux colonnes)
- [x] v0.12.0 publiée par Hugo le 15/12/2026 (12 h 10).
- [x] Page « Modèles d'e-mails et signature » (E-mails › Modèles et signature, aussi dans le menu du haut) : les 3 e-mails HTML automatiques avec aperçu (fin de contrat J-90…J-7, maintenance expirée J+30, site entièrement mis à jour), les autres modèles en cartes, la signature (formulaire + aperçu). L'ancienne page Signature y renvoie.
- [x] Migration 024 : nouvelles versions des 3 HTML de Hugo (15/12/2026) ; dans celui de fin de contrat, « 30 jours » devient {{delai_echeance}} (bandeau et aperçu). Balise <link> de la police retirée (le @import du style suffit).
- [x] v0.13.0 publiée par Hugo le 15/12/2026 (14 h 15) ; migration 024 appliquée en production (journal de déploiement).
- [x] Liste des sites (branche `fonction/pastille-mise-a-jour`, 15/12/2026) : pastille « Mis à jour le JJ/MM/AAAA · il y a N jours » sur chaque site (🟢 30 jours ou moins, 🟠 31 à 90 jours, 🔴 plus de 90 jours ou « Aucune mise à jour notée » ; clic → historique de la fiche) ; compteurs cliquables par fraîcheur ; filtre « Dernière mise à jour » et tri « Mise à jour la plus ancienne ». Seuils partagés avec la fiche du site. Tests : 310/310
- [x] Fusionné par Hugo le 15/12/2026 (PR #22) ; version v0.14.0 pas encore créée sur GitHub (gestor.wf encore en v0.13.0)
- [x] Point sécurité (branche `correctif/securite`, 15/12/2026) : audit (mots de passe déjà en scrypt, SQL entièrement paramétré, toutes les actions et routes vérifient la session) ; trous trouvés et corrigés : http:// n'était PAS renvoyé vers https:// et la CSP annoncée n'existait pas. Ajouts : `bin/securiser-htaccess.sh` (https forcé, PHP et fichiers cachés refusés, copie et retour arrière automatique), droits des dossiers, CSP, rapport de sécurité `/securite/rapport` (journal du serveur relu toutes les 15 minutes, migration 025). Tests : 323/323. Voir docs/06-securite.md
- [x] Fusionné par Hugo (PR #23) ; v0.14.0 (pastille + sécurité) toujours pas créée au 15/12/2026 au soir : marche à suivre donnée à Hugo
- [x] Suivi des contrats (branche `fonction/suivi-contrats`, 15/12/2026), 4 demandes de Hugo + 1 :
  1. Rapport de maintenance PDF pour le client (fiche du site › « Rapport client ») : mois, trimestre ou année au choix ; mises à jour de la période et nombre sur 3 mois, disponibilité (pannes de la surveillance, mesurée depuis le 14/12/2026), signes de piratage, état technique, audit SEO (notes, évolution, pistes), Search Console, contrat ; chaque génération notée (migration 026) et « Dernier rapport généré le … » affiché. Rien n'est envoyé : Hugo télécharge et transmet.
  2. « Fil du renouvellement » sous les chiffres de chaque maintenance : e-mails automatiques envoyés (lien) et prévus (ou « ne partira pas : … »), autres e-mails du contrat, relances manuelles conseillées à cocher (même à l'avance ; décocher possible), devis envoyés/signés, changements d'étape, renouvellement ; années précédentes repliées.
  3. Étape du renouvellement : la liste déroulante devient 6 choix expliqués (à quoi sert l'étape, ce qu'elle change, si elle se met toute seule), selon la règle d'arrêt de Règles.
  4. Page « Prévisionnel » (menu) : 12 prochains mois / année en cours / suivante ; histogramme mensuel (acquis vs à renouveler, mois le plus chargé en rouge), CA attendu HT/TTC dont maintenances, part acquise, échéances passées non renouvelées, tableau détaillé.
  5. Fiche du site : « Site créé le / repris le … · depuis N ans » sous l'adresse (ou lien pour la renseigner).
  Tests : 337/337, typecheck et build OK.
- [x] v0.14.0 publiée par Hugo le 15/12/2026 (22 h 25) et vérifiée en production (version, https forcé, fichiers protégés, en-têtes de sécurité).
- [x] Raccourcis e-mails (branche `fonction/emails-raccourcis`, 15/12/2026), demandes de Hugo :
  1. Fiche du site, bloc maintenance : bouton « Envoyer un e-mail » à côté de Renouveler / Tout voir → page d'écriture ouverte pour ce client, l'e-mail rattaché au contrat (il apparaît dans le fil du renouvellement).
  2. Page d'écriture : aperçu flottant du client (suit le défilement) : chaque site avec adresse, création/reprise, dernière mise à jour, surveillance, et pour chaque contrat la date de fin, le délai, l'étape, la formule et le prix ; le contrat de l'e-mail entouré en rouge ; contacts (e-mail, téléphone).
  3. E-mails › Modèles : petit bouton « Envoyer » sous chaque modèle → choix du client (ou du prospect pour la prospection), puis du contrat pour un modèle HTML ; on arrive toujours sur l'aperçu, rien ne part sans confirmation.
  4. Modèles texte réécrits avec les textes de Hugo (migration 027) : rappel de renouvellement, relance « avez-vous reçu mon e-mail ? », prospection et sa relance ; nouveau modèle « Suite Antirouille — webmaster ». Nouvelle variable {{contrat}} (« de maintenance », « d'hébergement »…) ; « Bonjour, » devient « Bonjour {{prenom}}, » (redevient « Bonjour, » sans prénom). Les modèles texte sont désormais remplis avec le site et les dates du contrat.
  Tests : 342/342, typecheck et build OK ; en préproduction (8ffd45d, migration 027 appliquée).
- [x] « Vider les extensions » (même branche, 15/12/2026), après une erreur de Hugo (Santé du site d'un site collée sur la mauvaise fiche) : lien rouge sous la liste des extensions, confirmation obligatoire ; case cochée par défaut pour effacer aussi ce que le même collage a rempli (WordPress, thème, constructeur, PHP, base, serveur, date de vérification) ; hébergeur, sécurité, accès et notes gardés ; noté dans l'historique (« Extensions vidées », avec la liste). Le site WordPress n'est pas touché.
- [x] Garde-fou contre la même erreur : l'adresse lue dans le texte collé (home_url) est comparée à celle de la fiche (sans www ni https) ; si elles diffèrent, alerte rouge dans l'aperçu et rien n'est appliqué sans cocher « C'est bien le même site ». Contrôlé aussi côté serveur.
- [x] Ajout d'une prestation : exemple grisé du tarif annuel 480,00 → 360,00 (simple exemple, rien n'est pré-rempli).
  Tests : 343/343.
- [x] Tournée, recherche et failles (branche `fonction/tournee-recherche-failles`, partie de `fonction/emails-raccourcis`, 16/12/2026), demandes de Hugo :
  1. Page « Tournée » (menu) : sites sous contrat de maintenance, jamais mis à jour puis le plus ancien d'abord ; dernière mise à jour, extensions à mettre à jour (version installée → disponible, failles en rouge), alertes PHP / SSL / WordPress ; bouton « Fait » → confirmation (destinataire, copie) puis mise à jour notée et e-mail HTML « site entièrement mis à jour » au client (même règle que le bouton de la fiche ; Hugo en copie). Sans contact : « Noter sans e-mail ». Avancement du mois (X / N), faits du mois repliés à la fin.
  2. Recherche rapide (bouton « Rechercher » en haut, ou ⌘K / Ctrl+K) : clients (nom, contact, e-mail, téléphone), sites avec leurs contrats en cours et dates de fin, e-mails, prospects ; sans accents ni majuscules ; flèches + Entrée.
  3. Failles connues des extensions : source Wordfence Intelligence (flux v3, clé gratuite de Hugo, chiffrée en base, saisie dans Technique › « Failles connues »). Relevé au contrôle de nuit (flux lu au fil de l'eau, seules les extensions installées sont gardées, migration 028) ; alerte « Faille connue dans … » urgente si gravité ≥ 7 (sinon « à prévoir ») sur la fiche, la page Technique, la tournée et le rapport du matin ; Wordfence en panne : liste précédente gardée et erreur affichée.
  Tests : 352/352, typecheck et build OK. Non vérifié : le vrai flux Wordfence (il faut la clé de Hugo) ; contrôler la page Technique le lendemain de la saisie de la clé.
- [ ] Hugo : créer la clé Wordfence et la coller dans Technique
- [x] v0.15.0 publiée par Hugo le 16/12/2026 (00 h 24) et vérifiée en production.
- [x] E-mails : pictos et contrat ajouté tard (branche `fonction/emails-pictos`, 16/12/2026), demandes de Hugo :
  1. Liste des e-mails (page E-mails et fiches client) : robot = parti tout seul (fin de contrat J-90…J-7 et J+30, rapport du matin, alertes), stylo = parti après un clic de Hugo (dont « Site mis à jour ») ; étiquette colorée : « Expiration prochaine · J-15 » (orange), « Expiration arrivée · J+30 » (rouge), « Site mis à jour » (vert), « Rappel de renouvellement », prospection… ; légende au-dessus de la liste.
  2. Contrat ajouté tard : avant, un contrat ajouté entre deux paliers attendait le palier suivant (ex. fin au 01/01/2027 ajoutée le 16/12 : rien avant le J-15 du 17/12 ; ajoutée à J-20 : rien avant J-15). Désormais, un contrat ajouté depuis moins de 7 jours et jamais prévenu reçoit tout de suite le dernier palier dépassé (« expire dans N jours », le nombre de jours est calculé le jour de l'envoi), puis les paliers suivants normalement. Vérifié à chaque passage de la tâche (15 minutes) après l'envoi du matin, pas seulement le lendemain. Toujours seulement si l'envoi automatique est activé dans Règles. Les anciens contrats ne sont pas rattrapés (pas de rafale).
  Tests : 355/355, typecheck et build OK.
- [x] v0.16.0 publiée par Hugo le 16/12/2026 (01 h 38) et vérifiée en production.
- [x] E-mails internes mis en page (branche `fonction/emails-internes-mise-en-page`, 16/12/2026), demande de Hugo : « en texte brut et très durs à lire ». Seuls les e-mails automatiques adressés à Hugo sont concernés (rapport du matin, alertes hors ligne / rétabli / sécurité) ; les e-mails clients ne changent pas.
  - Gabarit commun `src/lib/emails/gabarit-interne.ts` (tableaux et styles en ligne pour Gmail, Apple Mail, Outlook ; tout texte de la base échappé) : bandeau coloré, tuiles de chiffres, une carte par rubrique avec pastille de délai (« aujourd'hui », « dans 10 j », « dépassé de 16 j ») et lien « Ouvrir › », étapes numérotées, bouton.
  - Rapport : bandeau noir « 🔥 12 actions urgentes » (vert « ☀️ Journée calme » s'il n'y a rien d'urgent). Alertes : rouge (hors ligne, sécurité), vert (rétabli).
  - La version texte (messageries sans HTML) reste identique. Tests : 356/356, typecheck et build OK.
- [x] v0.17.0 publiée par Hugo le 16/12/2026 (11 h 14) et vérifiée en production.
- [x] Rapport complet de l'audit SEO (branche `fonction/audit-approfondi`, 17/12/2026), demande de Hugo : « générer ce type de rapport complet » (modèle : son rapport La Fabrique), « pousser l'analyse et les recommandations plus loin ». Première version avec IA Claude payante **abandonnée à la demande de Hugo** (« je ne veux pas acheter de clef supplémentaire, tout gratuit… il faut tout regrouper en un seul audit »).
  - **Un seul audit, gratuit** : l'audit SEO existant (bouton « Lancer / Relancer l'audit », campagnes automatiques) produit en plus le rapport complet. Page de l'audit › bouton « Rapport complet à cocher » (`/seo/<id>/rapport`), téléchargement HTML (`?fichier=1`) ; lien aussi sur la carte « Audit SEO » de la fiche du site. Les audits faits avant cette version n'ont pas de rapport complet (message « relancez l'audit »).
  - Contenu (`src/lib/audit/`) : relevé des pages (`collecte.ts`) ; contrôles du contenu (`controles.ts` : traceurs avant consentement, e-mail mal saisi, mentions légales, images > 300 ko, polices externes, image de partage, PDF datés) ; cohérence (`coherence.ts` : numéros différents, bouton d'appel ou lien e-mail qui ne correspond pas au texte, numéro non cliquable, numéro / e-mail d'exemple, même rue avec numéros différents, itinéraires différents, réseaux sociaux vers l'accueil du réseau, liens vers un site de test, liens internes en http, texte d'exemple, copyright ancien, textes de liens vagues) ; orthographe (`orthographe.ts` : correcteur gratuit **LanguageTool** `api.languagetool.org`, sans compte ; seul le texte public est envoyé, chaque ligne une fois, envois de 12 000 caractères espacés de 12 s ; noms propres et mots fréquents du site ignorés ; s'il ne répond pas, l'audit aboutit et le rapport le dit) ; propositions (`propositions.ts` : titres / descriptions tirés du texte des pages, ville dans le titre de l'accueil, bloc JSON-LD LocalBusiness rempli uniquement avec les informations lues) ; contrôles SEO de l'audit convertis (`rapport.ts` : critique → urgent, à améliorer → optimisation, correct → ce qui va bien).
  - Rapport (`rapport-html.ts`, présentation du rapport La Fabrique) : cases cochées enregistrées en base (`seo_audits.report_done`, `/seo/<id>/rapport/coches`, même origine exigée) ; tout texte échappé.
  - Migration 029 (`seo_audits.report`, `report_done`). Aucune dépendance ajoutée. Durée d'un audit : 2 à 5 minutes.
  - Orthographe : seules les fautes crédibles sont gardées (accents, coquille d’1-2 lettres sur un mot long) ; termes métier, mots composés, morceaux d’adresse web et lignes de code écartés.
  - Tests : 367/367 (site, Google et correcteur simulés), typecheck et build OK. Essai réel sur comhugo.xyz depuis le serveur (18 pages, vrai correcteur) : 4 fautes réelles, e-mail cassé sur /politique-de-cookies-ue/, mesure Google avant consentement, pages en erreur, mentions légales incomplètes.
  - **Conservation un an** (décision de Hugo du 18/12/2026 : « l'historique des modifs dure 1 an max puis soit supprimé ») : à chaque passage des tâches (toutes les 15 min), le rapport complet et ses cases cochées sont effacés des audits terminés depuis plus de 12 mois (`purgerRapports`) ; la note et les constats SEO de l'audit restent. Les fichiers HTML déjà téléchargés restent sur l'ordinateur de Hugo.
- [x] Recherche instantanée (18/12/2026, même branche) : sur Clients, Sites, Prestations, Prospection et E-mails, la liste se met à jour pendant la frappe (après 0,3 s de pause) et dès qu'un filtre change, sans recharger la page (`src/components/recherche-dynamique.tsx`) ; l'adresse de la page garde les filtres ; sans JavaScript, le bouton « Filtrer » fonctionne comme avant.
- [x] Nettoyage du code (18/12/2026) : fonctions jamais utilisées retirées (`resumeEnvoi`, `compterAudits`), suppression des accents et noms de fichiers regroupés dans `src/lib/texte.ts` (7 copies), styles restés de la version IA retirés.
- [ ] Essai par Hugo en préproduction, puis fusion et publication (v0.18.0) par Hugo
- [x] Fiche du site : hébergement, e-mails au client (branche `fonction/hebergement-emails-site`, 19/12/2026), demandes de Hugo :
  - **E-mail « site mis à jour » à d'autres adresses** : dans la confirmation du gros bouton vert, cases « Envoyer aussi à » avec les autres adresses du même client (adresse secondaire du contact, autres contacts) ; elles sont mises en copie visible avec Hugo. Une adresse d'un autre client est refusée. La Tournée garde l'envoi au seul contact principal.
  - **Carte « Hébergement et nom de domaine »** (fiche du site, juste sous la maintenance, raccourci « Hébergement » dans la barre, pastille en haut de la fiche) : chez qui est le nom de domaine et l'hébergement (OVH, o2switch, IONOS (1&1), Hostinger, Amen ou autre), titulaire de chaque contrat (Hugo ou le client à son nom), et pour o2switch le serveur et la lune (les valeurs déjà saisies sont proposées). Hébergeur et registrar existaient dans la fiche technique : mêmes données, retirées du formulaire technique pour n'avoir qu'un endroit où les modifier ; le champ technique « Serveur » devient « Serveur web » (Apache, LiteSpeed…).
  - **Modèle texte « llms.txt et Schema.org — site mis à jour »** (texte de Hugo, tutoiement, développé en expliquant llms.txt et Schema.org ; signature ajoutée automatiquement).
  - **Onglet « Envoyer un e-mail au client »** dans la barre de la fiche du site : ouvre « Écrire un e-mail » pour ce client, avec ce site (destinataire : contact principal du site ; modèles texte remplis avec ce site ; modèles HTML : contrats de ce site proposés ; « Annuler » revient à la fiche du site).
  - Migration 030 (titulaires, serveur, lune ; copie visible jusqu'à 1 000 caractères ; modèle llms_schema).
- [x] Note de sécurité Mozilla Observatory (19/12/2026, même branche), demande de Hugo : « Ajoute Mozilla Observatory, avec possibilité de l'ajouter au rapport si je le souhaite ».
  - Service public gratuit de Mozilla (API v2 `observatory-api.mdn.mozilla.net`, sans compte ni clé) : note A+ à F, score, points non réussis (en-têtes de sécurité, HTTPS, cookies). Seul le nom du site est envoyé ; adresses d'essai jamais envoyées.
  - Analyse automatique de chaque site actif une fois par semaine (4 sites par passage des tâches), et bouton « Analyser maintenant » ; un échec garde la note précédente et affiche l'erreur.
  - Fiche du site : carte « Sécurité de la configuration » (raccourci « Sécurité ») avec la note, les points à corriger expliqués en français et le lien vers le détail chez Mozilla.
  - Rapport de maintenance : case « Ajouter la note de sécurité Mozilla Observatory » (décochée par défaut) ; section « Sécurité de la configuration » dans le PDF.
  - Migration 031 (`site_observatory`, dernière analyse par site).
- [x] v0.18.0 et v0.19.0 publiées par Hugo (v0.19.0 vérifiée en production)
- [x] Fausses alertes « hors ligne » (branche `correctif/alertes-hors-ligne`, 22/12/2026), demande de Hugo : trop d'e-mails « hors ligne » puis « de nouveau en ligne » 10 minutes après. Avant : 2 échecs à 15 minutes d'écart, 15 secondes d'attente.
  - Site qui répond : visité toutes les 30 minutes au lieu de 15 ; site en échec : revu toutes les 15 minutes. La page d'accueil a 30 secondes pour répondre.
  - Incident et alerte seulement après 4 échecs de suite sur environ 45 minutes (une vraie panne est donc signalée 45 minutes à 1 h 15 après son début) ; durée comptée depuis le premier échec. Le bouton « Vérifier » ne raccourcit pas ce délai.
  - Une coupure courte n'est plus un incident, donc plus comptée comme interruption dans le rapport client. Les anciens incidents restent dans l'historique.
  - Migration 032 (`site_monitoring.failing_since`).
- [x] Pistes WordPress sous chaque point Mozilla Observatory (branche `fonction/solutions-observatory`, posée sur `correctif/alertes-hors-ligne`, 22/12/2026), demande de Hugo.
  - `src/lib/securite/solutions-observatory.ts` : pistes selon les extensions actives de « Santé du site » (extensions d'en-têtes, Redirection, Really Simple Security, Wordfence, caches, WooCommerce), Divi / Elementor et le serveur ; bloc .htaccess prêt à copier avec seulement les lignes utiles. Rien n'est modifié sur les sites.
  - Le motif précis donné par Mozilla est gardé à chaque nouvelle analyse (pas de migration). Le rapport client ne change pas.
- [x] v0.20.0 publiée par Hugo et vérifiée en production (22/12/2026)
- [x] Guides de sécurité pas à pas (branche `fonction/guides-securite`, 22/12/2026), demande de Hugo : les pistes de la v0.20.0 étaient trop techniques.
  - Chaque point Mozilla Observatory : ce qu'il faut faire en une phrase, « Recommandé » ou « Facultatif », puis une marche à suivre numérotée à déplier (où cliquer, quoi coller, comment vérifier).
  - Encadré « Commencez ici » quand plusieurs points se corrigent en une seule manipulation. Étapes adaptées : cPanel o2switch et lune de la fiche, autre hébergeur, extension d'en-têtes active, nginx (message à envoyer à l'hébergeur).
- [x] v0.21.0 publiée par Hugo et vérifiée en production (23/12/2026)
- [x] Réseaux WordPress multisite (branche `fonction/multisite`, 23/12/2026), demande de Hugo.
  - `sites.network_id` (migration 033) désigne le site principal. Rattachement depuis la fiche du site (« Ajouter un autre site du réseau ») ou « Modifier le site » ; même client obligatoire.
  - Commun, porté par le site principal : contrat de maintenance et échéance (un seul par réseau), mises à jour (un seul e-mail au client), fiche technique, extensions et hébergement (complétés par la fiche propre au site si elle est remplie).
  - Propre à chaque site : Mozilla Observatory, audit SEO, Search Console, certificat SSL, surveillance. Tableau comparatif sur la fiche de chaque site du réseau.
  - Sous-dossiers (exemple.fr/paris) : l'audit SEO et les chiffres Google de chaque site ne comptent que ses pages (`src/lib/sites/perimetre.ts`).
  - Panne commune : une seule alerte pour tout le réseau. Le site principal ne s'archive pas tant que des sites y sont rattachés.
  - En préproduction depuis le 23/12/2026 (migration 033 appliquée, 406 tests réussis).
- [x] v0.22.0 publiée par Hugo et vérifiée en production (23/12/2026)
- [x] Rapports automatiques Burst Statistics (branche `fonction/rapports-burst`, 24/12/2026), demande de Hugo : en haut de la fiche de chaque site, fréquence (hebdomadaires, mensuels, aucun) et client en copie ou non. Information notée à la main, enregistrée au clic, propre à chaque site même en multisite ; rien n'est lu ni modifié dans WordPress (migration 034).
- [x] Dernière archive du site (branche `fonction/archives-site`, posée sur `fonction/rapports-burst`, 24/12/2026), demande de Hugo : en haut de la fiche, deux cases avec date, sur le serveur (WP Tiger) et sur son ordinateur. Dates notées à la main, communes à tout un multisite (migration 035). Distinct de « Dernière sauvegarde vérifiée » de la fiche technique, qui garde son alerte.
- [ ] Essai par Hugo en préproduction, puis fusion et publication des deux (v0.23.0)
- [x] Pleine largeur (branche `fonction/pleine-largeur`) : contenu sur tout l'écran avec marges qui grandissent avec l'écran, titres de page en bandeau d'un bord à l'autre (formes décoratives), bandeaux `Bandeau` (sombre, teinté, clair), cartes plus aérées ; accueil (bandeau sombre + maintenances sur fond teinté), Clients (cartes en grille), Prestations (bloc date coloré selon l'urgence, emblème de formule, 2 colonnes), E-mails (filtres et recherche en bandeau), Rappels (« Comment ça marche » en bandeau sombre) ; formulaires centrés
- [x] Prospection : entonnoir cliquable par étape (bandeau teinté) avec recherche, relances à faire en bandeau sombre, prospects en cartes ; SEO : bandeau sombre de chiffres (note moyenne, sites audités, répartition, file, connexions Google), sites en cartes avec note en anneau, connexions Google côte à côte
- [x] Règles : bandeau sombre « En un coup d'œil » (6 réglages clés cliquables), barre de raccourcis collante, cartes deux par deux sur grand écran ; Formules : bandeau bleu (vitrines) et violet (boutiques), cartes de tarif par niveau (en-tête coloré, emblème, prix, prestations incluses cochées)
- [ ] Essai par Hugo en préproduction (les envois y partent à l'adresse de test), puis activation en production par Hugo

## Favicon automatique et ergonomie page par page (14/12/2026, branche `fonction/favicon-et-ergonomie`, en préproduction pour essai)

Demandé par Hugo le 14/12/2026 : vignette du site récupérée automatiquement depuis son favicon (modifiable) ; reprise du contraste et de l'ergonomie page par page.

- [x] Favicon : le serveur lit la page d'accueil (icônes déclarées, la plus grande d'abord : SVG, apple-touch-icon, 192 px…, puis /favicon.ico), télécharge l'image par le lecteur sécurisé de la surveillance (adresses internes refusées, 500 Ko au plus, type vérifié sur les octets : PNG, JPEG, GIF, WebP, ICO, SVG) ; le navigateur l'ajuste en carré de 256 px et l'enregistre comme un logo choisi à la main (même contrôle serveur)
- [x] Automatique pour les sites sans logo (liste des sites et fiche du site), un essai par mois au plus par site (`sites.favicon_checked_at`, migration 021) ; bouton « Récupérer le favicon du site » / « Remplacer par le favicon » ; « Changer le logo » toujours possible ; clic sur la vignette en tête de fiche → carte « Vignette du site »
- [x] Essai réel : favicons de comhugo.xyz, les3paniers.com et les3chemins.com trouvés
- [x] Page 1, liste des sites : vignettes plus grandes, noms plus visibles, cartes plus contrastées, visuel de la formule à côté de chaque échéance, clic sur une échéance → maintenance de la fiche du site
- [x] Tests : 296/296
- [x] Page 2, accueil : en-tête sombre (actions urgentes, à prévoir, maintenances en cours), bloc « Prochaines maintenances à renouveler » (6 premières, visuel de la formule, couleur selon l'urgence, clic → maintenance de la fiche du site), cases chiffrées plus contrastées (rouge plein si alerte, coche verte « Rien à signaler » à zéro)
- [ ] Essai par Hugo en préproduction ; pages suivantes à reprendre une par une

## Décisions techniques

| Date | Décision | Raison |
|---|---|---|
| 11/12/2026 | Hébergement sur l'offre **o2switch Cloud** (2 lunes : production, préproduction) au lieu de Vercel + Supabase | Déjà payé, hébergeur français, tout centralisé, aucun coût supplémentaire |
| 11/12/2026 | **Next.js (TypeScript)** en mode « standalone » exécuté par l'outil Node.js de cPanel | Interface et serveur dans un seul projet, très documenté, réversible |
| 11/12/2026 | **Mise en ligne tirée par le serveur** : la lune récupère le code sur GitHub (clé en lecture seule), le teste et le compile ; GitHub Actions ne fait que vérifier | o2switch limite le SSH à 5 IP, incompatible avec les IP changeantes de GitHub (validé par Hugo) |
| 11/12/2026 | Production déclenchée **uniquement** par la publication d'une version `vX.Y.Z` par Hugo sur GitHub | Exigence : aucune mise en production sans accord explicite |
| 11/12/2026 | Modèle **prestation + périodes annuelles** (`services` / `service_periods`) | Historique par contrat, duplication annuelle, deux dates distinctes (signature / échéance) |
| 11/12/2026 | Tâches planifiées : cron cPanel toutes les 15 min + verrou en base ; heure de référence **Europe/Paris** calculée dans le code | Fiable lors des changements d'heure, sans double exécution |
| 11/12/2026 | Aucun mot de passe WordPress/FTP/hébergement stocké : seulement une référence vers le gestionnaire de mots de passe | Exigence de sécurité |
| 11/12/2026 | Adresse de production : domaine dédié **gestor.wf** | Un sous-domaine de comhugo.xyz est impossible (domaine rattaché à un autre compte o2switch) |
| 11/12/2026 | **Aucune installation sur le Mac de Hugo** : compilation et tests sur GitHub Actions, essais en préproduction ; seuls `git` et `ssh` (fournis par macOS) sont utilisés | Demande de Hugo (sécurité) |
| 11/12/2026 | Base de données **MariaDB 11.4** (et non PostgreSQL) | Le PostgreSQL proposé par o2switch est en version 9.6, plus maintenue depuis 2021 ; MariaDB 11.4 est une version maintenue à long terme |
| 12/12/2026 | Étape 1 livrée en 3 parties testables en préproduction : **1a** connexion + double authentification, **1b** clients/contacts/sites, **1c** prestations/périodes/devis/formules | Validation progressive par Hugo |
| 12/12/2026 | Premier compte administrateur créé par un **lien à usage unique (30 min)** généré sur le serveur ; Hugo choisit lui-même son mot de passe | Claude ne voit jamais le mot de passe (choix de Hugo) |
| 12/12/2026 | **TVA 20 %** par défaut, taux modifiable par période ; montants en centimes | Hugo est assujetti à la TVA |
| 12/12/2026 | Données de test marquées « TEST » autorisées **en préproduction uniquement**, effacées après les essais ; production vide | Choix de Hugo |
| 12/12/2026 | Contenu des 6 formules de maintenance **saisi par Hugo** dans l'application | Aucune donnée inventée |
| 12/12/2026 | Catalogue de **12 formules** (4 tailles × 3 niveaux) au lieu de 6, tarifs et textes de Hugo ; textes « vitrine » communs aux deux tailles ; textes e-commerce à fournir | Grille tarifaire de Hugo ; validé en préproduction le 12/12/2026, à publier en `v0.3.0` |
| 12/12/2026 | Prix **par client** sur chaque prestation (maintenance et hébergement), l'écart au catalogue est affiché (remise / majoration) | Remises spéciales de certains clients |
| 12/12/2026 | Date limite de signature proposée **30 jours avant l'échéance** (modifiable à chaque période) | Choix de Hugo |
| 12/12/2026 | Rappels : rattrapage « seul le plus récent », arrêt « dès le devis signé », calcul à 7 h ; un seul rappel à traiter par prestation | Choix de Hugo (étape 2) |
| 12/12/2026 | Page « Règles » : récapitulatif des règles ; réglables = rappels, date limite proposée, TVA proposée ; le reste est fixe (sécurité, anti-doublon) | Demande de Hugo |
| 13/12/2026 | Prospection : onglet dédié ; relances J+7/J+15/J+30 seulement proposées ; opposition par réponse « STOP » enregistrée par Hugo ; signalement à 3 ans sans suppression automatique | Choix de Hugo (étape 4) |
| 13/12/2026 | Modèles HTML : envoyés tels quels (pas de gabarit ni de signature ajoutés), valeurs des variables échappées, scripts/cadres/formulaires/attributs « on… » retirés à l'enregistrement, commentaires retirés à l'envoi (sauf « [if mso] ») | Respecter la mise en page de Hugo sans risque d'injection |
| 13/12/2026 | Liste d'opposition vérifiée avant **tous** les envois (pas seulement la prospection) | Exigence du cahier des charges ; une adresse opposée ne peut recevoir aucun message |
| 13/12/2026 | E-mails : uniquement ceux envoyés par l'application ; copie cachée à Hugo ; texte simple mis en page ; « Renvoyer » = copie identique | Choix de Hugo (étape 3) |
| 13/12/2026 | Devis et factures **uniquement dans Henrri** ; l'e-mail de rappel propose le renouvellement et les formules, le client répond avec son choix | Facturation électronique de Hugo ; aucun devis généré par l'application |
| 13/12/2026 | E-mails texte **sans aucune mise en page** + signature HTML de Hugo (réglage `emails.signature_html`, signature d'origine dans le code) ; les modèles HTML gardent leur propre signature | Demande de Hugo : paraître écrits à la main (image de marque) |
| 13/12/2026 | Envoi par **Nodemailer** (aucune dépendance) via la boîte `contact@comhugo.xyz` ; mot de passe saisi par Hugo dans l'application, chiffré | Bibliothèque de référence ; aucun secret dans le code |
| 13/12/2026 | Préproduction : adresse de test `EMAIL_REDIRECTION` = boîte de Hugo `contact@comhugo.xyz` | Aucun client ne peut recevoir un essai |
| 12/12/2026 | Pièces jointes : PDF uniquement, 10 Mo maximum | Devis signés et contrats ; limite le risque de fichiers malveillants |
| 12/12/2026 | Calendrier des renouvellements avancé de l'étape 2 à la partie **1c** ; placé sur la **date d'échéance** | Demande de Hugo (visibilité des mois à venir) ; il n'affiche que de vraies prestations, donc après leur création |
| 12/12/2026 | Type de site : Vitrine, E-commerce, Autre ; les sites saisis avant restent « à préciser » | Choix de Hugo ; aucune donnée inventée |
| 12/12/2026 | Authentification écrite avec la cryptographie intégrée à Node.js plutôt qu'avec Better Auth ; mysql2 + SQL versionné plutôt que Drizzle | Moins de dépendances externes (sécurité), parcours sur mesure (lien unique, compte unique), entièrement testé sur base réelle |

## Problèmes connus / points à vérifier

- 13/12/2026 : `npm audit` signale des failles dans des outils de **développement et de compilation** (vitest, postcss interne à Next.js) ; corrections = mises à jour majeures (vitest 5, Next.js 16), à planifier dans une branche dédiée. L'application en ligne n'exécute pas ces outils.

- 12/12/2026 : en ajoutant la ligne `taches.sh` au cron de la **préproduction**, la ligne de sauvegarde de 3 h 15 a été effacée par la commande utilisée ; remise en place 2 minutes plus tard, aucune sauvegarde manquée. Pour la production : écrire le cron complet depuis un fichier, après avoir relu l'existant, et vérifier.

- Inventaire préproduction (11/12/2026) : CloudLinux 8, fuseau du serveur Europe/Paris, Node.js 6 à 24 (22.24.0 retenu), MariaDB 11.4, PostgreSQL 9.6 (obsolète, écarté), git, curl, crontab, `cloudlinux-selector` disponibles.
- Rattachement d'un sous-domaine personnalisé à une lune : à valider avant la production.
- Compilation sur la lune : limite de fils d'exécution → compilation sur 1 processeur (`experimental.cpus: 1`, `UV_THREADPOOL_SIZE=2`). Fonctionne (essai du 11/12/2026).
- L'adresse `*.universe.wf` présente un certificat provisoire (auto-signé) : le navigateur affiche un avertissement. Demande AutoSSL lancée ; sinon, utiliser un sous-domaine personnel.
- Redémarrage : `touch app/tmp/restart.txt` (Passenger).
- Le port 22 sortant est fermé chez o2switch : le serveur joint GitHub par `ssh.github.com`, port 443 (`~/.ssh/config` de la lune).
- CloudLinux mémorise le chemin réel du dossier d'application : dossier fixe `app/` + `lanceur.js` qui suit le lien `courante` (corrigé le 11/12/2026, après un faux « ok » de la vérification de santé).
- Les contrôles GitHub Actions (onglet *Actions*) n'ont pas encore été consultés : Claude n'y a pas accès sans outil supplémentaire sur le Mac.
- Sans GitHub Pro (≈ 4 $/mois), la protection de la branche `main` d'un dépôt privé ne peut pas être imposée techniquement : la règle « pas de modification directe de `main` » est respectée par procédure. Facultatif.
