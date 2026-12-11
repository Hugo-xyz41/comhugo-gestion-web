# Installation de l'environnement de développement (Mac)

Ces étapes sont réalisées par Claude ; Hugo approuve les installations.

1. **Homebrew** (déjà installé).
2. **Node.js 22** et **GitHub CLI** : `brew install node@22 gh`
3. **PostgreSQL local** : application [Postgres.app](https://postgresapp.com) (glisser dans Applications, cliquer « Initialize »).
4. **Connexion GitHub** : `gh auth login` — Hugo se connecte dans son navigateur.
5. Dans le dossier du projet :
   ```bash
   cp .env.example .env      # puis compléter les valeurs de développement
   npm install
   npm run db:migrate
   npm run dev               # http://localhost:3000
   ```
