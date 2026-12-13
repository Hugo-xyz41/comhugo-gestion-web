# Modèle de données

Proposition validée à l'étape 0. Les colonnes exactes seront fixées dans les migrations de chaque phase ; ce document sera mis à jour en même temps.

Conventions : identifiants UUID, dates d'échéance en type `date` (sans heure), horodatages en UTC (la base étant à l'heure de Paris, le code utilise `UTC_TIMESTAMP()` et jamais `NOW()` ni de valeur par défaut), montants en centimes (entiers), suppression « douce » (`archived_at`) pour les fiches métier.

## Relations principales

```
clients 1─n contacts
clients 1─n sites ─n─1 contacts (contact principal)
sites   1─n services ─n─1 maintenance_plans
services 1─n service_periods 1─n quotes
service_periods 1─n reminders 1─n outbound_emails (brouillon, envois, renvois)
clients 1─n outbound_emails ─n─1 email_templates ; outbound_emails 1─n outbound_emails (renvois)
sites   1─1 tech_profiles 1─n site_plugins
sites   1─n seo_audits 1─n seo_audit_pages, seo_issues
prospects 1─n prospect_followups, outbound_emails
suppression_list (adresses / domaines à ne plus contacter, vérifiée avant TOUT envoi)
attachments → n'importe quelle fiche (devis signés, contrats PDF)
activity_log → journal des opérations sensibles
```

## Tables par module

| Phase | Table | Rôle |
|---|---|---|
| 1a | `users` | Compte administrateur : e-mail, empreinte du mot de passe, secret TOTP **chiffré**, dernier code utilisé |
| 1a | `recovery_codes` | Codes de secours (empreintes HMAC, date d'utilisation) |
| 1a | `sessions` | Sessions (empreinte du jeton, étape, expiration, dernière activité) |
| 1a | `setup_tokens` | Liens à usage unique de création / réinitialisation du compte |
| 1a | `login_attempts` | Tentatives de connexion (limitation, purge après 30 jours) |
| 1a | `schema_migrations` | Migrations appliquées (créée par `bin/migrer.sh`) |
| 1b | `clients` | Nom (et clé simplifiée `name_key` contre les doublons), statut (actif, prospect, inactif, ancien client), notes, archivage |
| 1b | `contacts` | Prénom, nom, fonction, e-mails principal/secondaire, téléphone, adresse, code postal, ville, pays, notes, archivage |
| 1b | `sites` | Nom, adresse (et clé `url_key` **unique** : un site = une fiche), contact principal, date (`DATE`) et type (création/reprise), notes, archivage |
| 1c | `maintenance_plans` | Catalogue des **12 formules** (migration 005) : 4 tailles (`size` : vitrine standard ≤ 15 pages, vitrine importante, petite boutique, grosse boutique) × 3 niveaux (Essentielle, Classique, Premium). Tarifs et textes fournis par Hugo, modifiables dans l'application. Le tarif n'est qu'une **proposition** : chaque période de prestation garde son propre prix (remises par client) |
| 1c | `services` | Prestation d'un site : type (hébergement ; hébergement + domaine ; hébergement + domaine + maintenance ; maintenance ; autre), intitulé, formule, détail de l'offre, début du contrat, statut (active, suspendue, résiliée), commentaires, archivage |
| 1c | `service_periods` | Période annuelle : début, **échéance technique** (`ends_on`), **date limite de signature du devis** (`quote_deadline`, 30 jours avant par défaut), HT en centimes, TVA en points de base (2000 = 20 %), TTC, étape (en cours, à préparer, devis envoyé, devis signé, confirmé, résilié) ; « expiré » est **calculé** (échéance passée sans confirmation). Unicité (prestation, début) et contrôle anti-chevauchement |
| 1c | `quotes` | Devis d'une période : numéro (unique), montant HT, envoyé le, signé le (saisie manuelle), PDF signé ; l'étape de la période suit sans jamais reculer |
| 1c | `attachments` | PDF (10 Mo max., signature `%PDF-` vérifiée) stockés sous un nom aléatoire dans `shared/fichiers` (droits 600, compris dans les sauvegardes), empreinte SHA-256, servis par `/fichiers/[id]` après contrôle de session |
| 2 | `app_settings` | Réglages modifiables par Hugo (page « Règles ») : délais des rappels, rattrapage, arrêt, heure du calcul, délai de la date limite proposée, TVA proposée. Absent = valeur par défaut ; chaque changement est journalisé |
| 2 | `service_periods.deadline_set_on` | Jour (Paris) où la date limite de signature actuelle a été fixée — sert au réglage « aucun rattrapage » |
| 2 | `reminders` | Rappel calculé — **clé unique (période, date limite de signature, délai)** ; statut : à traiter, traité, ignoré, remplacé (un plus récent existe), obsolète (date limite modifiée), sans objet (devis signé, prestation arrêtée) ; note et date de traitement |
| 2 | `job_runs` | Exécutions des tâches planifiées (jour de Paris, automatique ou manuel, réussi / échec, bilan) ; le verrou `GET_LOCK` empêche deux calculs simultanés |
| 3 | `email_templates` | Modèles modifiables par Hugo (nom, objet, texte avec variables `{{echeance}}`…) ; `rappel_renouvellement` sert aux rappels |
| 3 | `outbound_emails` | Chaque e-mail, jamais supprimé : libre, rappel, renvoi, essai ; statut brouillon → envoi en cours → envoyé / erreur / **à vérifier** / annulé ; destinataire choisi, adresse réelle d'envoi (`delivered_to`, adresse de test en préproduction), copie cachée, message HTML et texte tels qu'envoyés, réponse du serveur, dates ; `resend_of` relie un renvoi à l'original |
| 3 | `smtp_settings` | Une ligne : serveur, port, chiffrement (TLS 1.3 minimum), identifiant, mot de passe **chiffré AES-256-GCM**, expéditeur, réponses à, copie cachée, signature |
| 3 | `app_settings` (créée en 2) | + coordonnées Com'Hugo, adresse des rapports, limites d'envoi |
| 4 | `prospects` | Entreprise, contact, e-mail, téléphone, site, activité, technologie, ville, statut (à contacter, contacté, intéressé, devis envoyé, gagné, pas intéressé, opposition), **provenance, date de collecte, base légale** (obligatoires), premier et dernier contact, fiche client créée ; e-mail et site uniques |
| 4 | `prospect_followups` | Relances faites (n° 1, 2, 3…), envoyées ou « passées » — **clé unique (prospect, n°)** ; la prochaine relance est calculée : premier contact + délai réglable (J+7, J+15, J+30) |
| 4 | `suppression_list` | Adresses et domaines à ne plus contacter (réponse STOP, demande, ajout manuel), **vérifiée avant chaque envoi** ; conservée après suppression du prospect |
| 4 | `outbound_emails` (+) | `prospect_id`, `followup_rank`, types « prospection » et « relance » (phrase STOP ajoutée d'office) |
| 5 | `tech_profiles` | CMS, versions, thème, constructeur, PHP, base, hébergeur, registrar, sécurité, sauvegardes, **référence** au gestionnaire de mots de passe |
| 5 | `site_plugins` | Extensions : nom, version, actif, dernière vérification |
| 6 | `seo_audits`, `seo_audit_pages`, `seo_issues` | Audits, notes, problèmes (critique / à améliorer / correct / **non vérifié**) |
| 7 | `daily_reports` | Rapport quotidien (un par jour) et historique |
| 7 | `import_jobs` | Imports CSV/XLSX, correspondance des colonnes, doublons détectés |
| Toutes (créée en 1a) | `activity_log` | Qui, quoi, quand, sur quelle fiche |

## Règles anti-doublon (rappel des exigences)

- Contrainte d'unicité en base sur `reminders (period_id, quote_deadline, offset_days)` (étape 2, testée) ; insertion par `INSERT IGNORE`.
- Si la date limite de signature change : les rappels **en attente** de l'ancienne date passent à « obsolète » immédiatement et de nouveaux sont calculés ; les rappels **traités** (et plus tard envoyés) restent dans l'historique.
- Un rappel traité, ignoré ou remplacé n'est jamais recréé ; un seul rappel « à traiter » par période (le plus récent).
- Un e-mail passe à « envoi en cours » avant l'appel SMTP, par une mise à jour conditionnelle (`WHERE status IN ('brouillon','erreur')`) : deux clics simultanés ne peuvent pas l'envoyer deux fois (testé).
- Échec avant la transmission (connexion, identifiants, adresse refusée) : « erreur », Hugo peut réessayer. Échec pendant ou après la transmission, ou envoi interrompu depuis plus de 10 minutes : « à vérifier », **aucune nouvelle tentative automatique** ; Hugo indique s'il l'a reçu en copie cachée.
- Un seul brouillon ouvert par rappel ; le rappel passe « traité » quand son e-mail est parti.
- « Renvoyer » crée un nouvel e-mail (copie identique du HTML), relié à l'original.
