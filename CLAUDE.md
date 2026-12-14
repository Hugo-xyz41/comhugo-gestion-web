# Consignes pour Claude — COM'HUGO GESTION WEB

- Lire `SUIVI.md` en début de session : il indique la phase en cours et les décisions prises. Le mettre à jour à chaque évolution importante.
- Le propriétaire (Hugo Leroy) n'est pas développeur : expliquer en français, simplement ; recommander une option et attendre sa validation pour toute décision engageante.
- Ne développer que la phase validée ; ne pas commencer la suivante sans accord.
- Une branche par fonctionnalité (`fonction/…`, `correctif/…`) ; jamais de commit direct sur `main`.
- **Ne jamais déclencher le workflow « Mettre en production »** : seul Hugo le fait.
- Aucun secret dans le code ; aucun envoi d'e-mail client sans validation dans l'interface, **sauf** les e-mails de fin de contrat automatiques (J-90… J-7, Hugo en copie), décidés par Hugo le 14/12/2026 et actifs seulement s'il les active dans Règles (plus, depuis le 15/12/2026, l'e-mail « maintenance expirée » à J+30 pour un contrat de maintenance non renouvelé, même interrupteur ; et l'e-mail « site entièrement mis à jour » envoyé quand Hugo confirme le bouton en haut de la fiche d'un site) ; aucune donnée ou fonctionnalité simulée.
- Dates d'échéance en type `date`, calculs en Europe/Paris ; tester dates, fuseaux, doublons et SMTP.
- **Ne rien installer sur le Mac de Hugo** (ni Homebrew, ni Node, ni Docker) : n'utiliser que `git` et `ssh` fournis par macOS ; compiler et tester via GitHub Actions et la préproduction.
- Hébergement : o2switch Cloud (lunes cPanel). Voir `docs/`.
