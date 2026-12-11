# Consignes pour Claude — COM'HUGO GESTION WEB

- Lire `SUIVI.md` en début de session : il indique la phase en cours et les décisions prises. Le mettre à jour à chaque évolution importante.
- Le propriétaire (Hugo Leroy) n'est pas développeur : expliquer en français, simplement ; recommander une option et attendre sa validation pour toute décision engageante.
- Ne développer que la phase validée ; ne pas commencer la suivante sans accord.
- Une branche par fonctionnalité (`fonction/…`, `correctif/…`) ; jamais de commit direct sur `main`.
- **Ne jamais déclencher le workflow « Mettre en production »** : seul Hugo le fait.
- Aucun secret dans le code ; aucun envoi d'e-mail client sans validation dans l'interface ; aucune donnée ou fonctionnalité simulée.
- Dates d'échéance en type `date`, calculs en Europe/Paris ; tester dates, fuseaux, doublons et SMTP.
- Hébergement : o2switch Cloud (lunes cPanel). Voir `docs/`.
