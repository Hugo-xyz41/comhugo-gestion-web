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

## Attaques courantes

| Risque | Protection |
|---|---|
| Injection SQL | Requêtes paramétrées (mysql2, `execute` avec `?`), aucune concaténation de valeurs dans le SQL |
| XSS | Échappement par défaut de React ; HTML des modèles d'e-mails nettoyé avant aperçu, affiché dans un cadre isolé (`iframe sandbox`) |
| CSRF | Actions serveur Next.js (vérification d'origine) + cookies `SameSite` |
| Accès aux fichiers | Pièces jointes hors du dossier public, servies uniquement après contrôle de session |
| En-têtes | CSP, HSTS, `X-Frame-Options`, `Referrer-Policy` |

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
