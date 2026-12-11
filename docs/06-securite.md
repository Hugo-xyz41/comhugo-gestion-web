# Sécurité et confidentialité

## Accès

- Un compte administrateur unique ; **inscription publique désactivée**.
- Mot de passe robuste + **double authentification TOTP obligatoire** (application type Google Authenticator, 1Password, Bitwarden) + codes de secours.
- Sessions en base, cookie `HttpOnly`, `Secure`, `SameSite=Lax`, expiration après inactivité.
- Limitation des tentatives de connexion.
- Toutes les pages et API vérifient la session côté serveur ; seules `/connexion` et `/api/sante` sont publiques.

## Attaques courantes

| Risque | Protection |
|---|---|
| Injection SQL | Requêtes paramétrées (Drizzle ORM), aucune concaténation de SQL |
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
