# Sécurité et confidentialité

## Accès

Mis en place à l'étape 1a (code : `src/lib/auth/`, `src/lib/securite/`).

- Un compte administrateur unique ; **aucune inscription publique**. Le compte est créé (ou réinitialisé) par un **lien à usage unique valable 30 minutes**, généré sur le serveur : `~/comhugo-gestion/bin/creer-lien-admin.sh` (ou `--reinitialiser` si téléphone et codes de secours sont perdus). Seule l'empreinte du lien est stockée ; un nouveau lien annule le précédent.
- Mot de passe de 12 caractères minimum, conservé sous forme d'empreinte **scrypt** (N = 32768), jamais en clair.
- **Double authentification TOTP obligatoire** (RFC 6238, 6 chiffres, 30 s, ± 30 s de tolérance), compatible Google Authenticator, 1Password, Bitwarden. Un code accepté ne peut pas être réutilisé (anti-rejeu). Le secret est **chiffré** en base (AES-256-GCM, clé `APP_ENCRYPTION_KEY`).
- **10 codes de secours** à usage unique, affichés une seule fois, stockés sous forme d'empreinte HMAC liée à `AUTH_SECRET` ; régénérables depuis la page Sécurité (code de l'application exigé).
- Sessions en base : le cookie `__Host-comhugo_session` (`HttpOnly`, `Secure`, `SameSite=Lax`) ne contient qu'un jeton aléatoire de 256 bits dont la base garde l'empreinte. Étape « mot de passe validé » : 5 minutes pour saisir le code. Session complète : 12 heures au plus, fermée après 2 heures sans activité. Nouveau jeton après la double authentification.
- Limitation des tentatives : 5 échecs en 15 minutes par adresse IP, 10 par compte, tous types confondus (mot de passe, code, création du compte). Message identique que l'e-mail existe ou non, durée de calcul identique.
- Changer de mot de passe demande l'ancien **et** un code de l'application, et ferme les autres sessions.
- Toutes les pages de l'espace connecté et toutes les actions vérifient la session côté serveur ; seules `/connexion`, `/connexion/code`, `/premiere-connexion` et `/api/sante` sont publiques.
- Adresse IP : dernière valeur de `X-Forwarded-For` (ajoutée par le serveur d'o2switch), jamais la première, que le visiteur pourrait inventer.

## Serveur (o2switch)

Mis en place le 15/12/2026 (branche `correctif/securite`).

- **HTTPS forcé** : `bin/securiser-htaccess.sh` ajoute en tête du `.htaccess` du dossier public (celui qui déclare `PassengerAppRoot …/comhugo-gestion/app`) un bloc encadré `# DEBUT COMHUGO SECURITE` / `# FIN COMHUGO SECURITE` : redirection 301 de http:// vers https:// (sauf `/.well-known/`, nécessaire au renouvellement du certificat), refus 403 de toute adresse en `.php`, `.phtml`, `.phar`, `.cgi`, `.sql`, `.bak`… et de tout fichier caché (`.env`, `.git`…), pas de liste des dossiers. Le script est lancé par `bin/taches.sh` toutes les 15 minutes ; il ne réécrit le fichier que si le bloc manque ou a changé, garde une copie (`journaux/htaccess.avant-securite`) et la remet en place si l'application ne répond plus (il s'arrête alors jusqu'à suppression de `journaux/htaccess.echec`).
- **Droits des dossiers** : `bin`, `depot`, `journaux`, `construction`, `shared` en 700, `.env` et journaux en 600 (remis à chaque passage de `taches.sh`).
- **Aucun PHP** : l'application est en Node.js ; aucune page PHP n'existe et toute demande de fichier PHP est refusée avant même d'atteindre l'application.
- **Politique de contenu (CSP)** sur toutes les pages (`next.config.ts`) : scripts de l'application seulement, aucun plugin, aucune intégration dans un cadre d'un autre site, `base-uri 'self'`, `upgrade-insecure-requests`. Les PDF et logos servis à part gardent leur politique `sandbox`. Limite connue : `'unsafe-inline'` reste autorisé pour les scripts (Next.js insère de petits scripts sans nonce).

## Rapport de sécurité (Sécurité › Rapport de sécurité, `/securite/rapport`)

- Toutes les 15 minutes, `/api/taches` lit le journal Apache du domaine (`~/access-logs/<domaine>-ssl_log` et `<domaine>`, plus une fois par heure les archives mensuelles `~/logs/*.gz`) et garde **uniquement les requêtes suspectes** des 8 derniers jours dans `security_events` (90 jours), sans doublon (empreinte de la ligne) : injection SQL, injection de code, lecture de fichiers du serveur, recherche de fichiers sensibles, pages PHP, WordPress, outils d'attaque. Chaque lecture est notée dans `security_scans` (30 jours). Code : `src/lib/securite/journal-acces.ts`.
- La page montre aussi : connexions réussies (une **nouvelle adresse IP** est signalée en rouge), connexions refusées par adresse IP (et celles qui ont été bloquées 15 minutes), actions sensibles (mot de passe, codes de secours, SMTP, clés, export, suppression…), sessions ouvertes, et des contrôles en direct (redirection https, droits du `.env`, lecture du journal).
- Niveau : **rouge** si connexion depuis une nouvelle IP ou requête dangereuse non refusée ; **orange** si activité de robots ou connexions refusées ; **vert** sinon.

## Attaques courantes

| Risque | Protection |
|---|---|
| Injection SQL | Requêtes paramétrées (mysql2, `execute` avec `?`), aucune concaténation de valeurs dans le SQL |
| XSS | Échappement par défaut de React ; HTML des modèles d'e-mails nettoyé avant aperçu, affiché dans un cadre isolé (`iframe sandbox`) |
| CSRF | Actions serveur Next.js (vérification d'origine) + cookies `SameSite` |
| Accès aux fichiers | Pièces jointes hors du dossier public, servies uniquement après contrôle de session |
| En-têtes | CSP, HSTS (2 ans), `X-Frame-Options`, `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy` |
| Injection PHP | Aucun PHP exécuté : refus 403 des adresses en `.php` (`.htaccess`) |

## Secrets

- Jamais dans le code ni dans Git (`.env` exclu par `.gitignore`).
- `.env` sur la lune : hors dossier public, droits `600`.
- Mot de passe SMTP et clés API saisis dans l'application : **chiffrés en AES-256-GCM** avec `APP_ENCRYPTION_KEY` ; jamais réaffichés, jamais écrits dans les journaux.
- Aucun mot de passe WordPress, FTP ou hébergement : la fiche technique contient seulement une **référence** vers l'entrée du gestionnaire de mots de passe.
- Clés différentes pour chaque environnement.

## Journalisation

`activity_log` enregistre les opérations sensibles : connexions, envois d'e-mails, modifications de dates d'échéance, suppressions, imports, changements de paramètres. Les journaux ne contiennent jamais de secret.

## RGPD

- Données hébergées en France (o2switch).
- Prospection : provenance, date de collecte, base légale et opposition enregistrées ; liste d'opposition vérifiée avant tout envoi ; lien de désinscription dans chaque e-mail de prospection.
- Export et suppression des données d'une personne sur demande (phase 4).
