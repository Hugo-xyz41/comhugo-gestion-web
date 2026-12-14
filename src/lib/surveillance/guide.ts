import type { Constat } from "./analyse";

/**
 * Marche à suivre pour chaque signe de piratage : étapes courtes et fichiers à examiner en priorité.
 * Les chemins sont relatifs au dossier du site (public_html ou le dossier du domaine dans cPanel).
 * Le thème WordPress, quand il est visible dans la page, est nommé pour pointer les bons fichiers.
 */

export type Intervention = { etapes: string[]; fichiers: string[]; recherche: string | null };

/** Thème WordPress actif, lu dans les adresses de la page (« wp-content/themes/NOM/ »). */
export function themeWordpress(html: string): string | null {
  const noms = [...html.matchAll(/wp-content\/themes\/([a-z0-9._-]{1,80})\//gi)].map((m) => m[1]);
  if (!noms.length) return null;
  // Thème enfant : le moins fréquent des deux est en général l'enfant ; on garde le plus cité (le plus utile pour header/footer).
  const comptes = new Map<string, number>();
  for (const n of noms) comptes.set(n, (comptes.get(n) ?? 0) + 1);
  return [...comptes.entries()].sort((a, b) => b[1] - a[1])[0][0];
}

/** Premiers gestes, communs à tout signe de piratage possible. */
export const PREMIERS_GESTES = [
  "Ouvrez le site dans une fenêtre de navigation privée pour constater le problème vous-même.",
  "Avant de modifier quoi que ce soit : sauvegarde complète (fichiers et base) depuis cPanel › JetBackup, pour garder une trace et pouvoir revenir en arrière.",
  "Changez les mots de passe : administrateurs WordPress, FTP, cPanel, et celui de la base de données (puis reportez-le dans wp-config.php).",
  "WordPress › Utilisateurs › filtre « Administrateur » : supprimez tout administrateur que vous ne connaissez pas.",
  "Repérez les fichiers PHP modifiés ces 7 derniers jours — cPanel › Terminal : find ~/DOSSIER_DU_SITE -name \"*.php\" -mtime -7",
  "Après nettoyage : mettez à jour WordPress, le thème et les extensions, supprimez ceux qui ne servent pas, puis cliquez sur « Analyser la sécurité maintenant ». Si Google a signalé le site : Search Console › Problèmes de sécurité › Demander un examen.",
];

const PHP_THEME = (t: string, f: string) => `wp-content/themes/${t}/${f}`;

export function interventionPour(c: Pick<Constat, "code" | "indice">, theme: string | null): Intervention {
  const t = theme ?? "(votre thème)";
  const recherche = c.indice ?? null;
  const chercher = recherche
    ? [
        `Cherchez « ${recherche} » dans les fichiers — cPanel › Terminal : grep -rl "${recherche.replace(/"/g, "")}" ~/DOSSIER_DU_SITE`,
        `Et dans la base — phpMyAdmin › base du site › Rechercher, dans toutes les tables (surtout wp_options et wp_posts).`,
      ]
    : [];
  const code = c.code === "dissimulation" && recherche && /^[a-z0-9.-]+\.[a-z]{2,}$/i.test(recherche) ? "redirection_externe" : c.code;

  switch (code) {
    case "defiguration":
      return {
        recherche,
        etapes: [
          "La page d'accueil a été remplacée ou modifiée par le pirate.",
          "Regardez à la racine du site s'il existe un index.html ou index.php inconnu ou récent : un index.html passe souvent avant le WordPress.",
          ...chercher,
          "Remplacez index.php par celui d'origine (archive de la même version de WordPress), ou restaurez une sauvegarde antérieure à l'attaque.",
        ],
        fichiers: ["index.php et index.html (racine du site)", ".htaccess (racine)", PHP_THEME(t, "index.php"), PHP_THEME(t, "header.php")],
      };
    case "spam_pharma":
    case "spam_jeux":
    case "spam_divers":
      return {
        recherche,
        etapes: [
          "Du contenu publicitaire a été injecté dans la page (souvent caché aux visiteurs, mais lu par Google).",
          "Ouvrez la page d'accueil dans l'éditeur WordPress : si le texte y figure, il est dans la base (contenu de la page ou d'un widget) ; sinon, il est ajouté par un fichier PHP.",
          ...chercher,
          "Regardez wp-content/mu-plugins : ce dossier d'extensions « obligatoires », invisibles dans la liste habituelle, est souvent utilisé par les pirates.",
        ],
        fichiers: [PHP_THEME(t, "functions.php"), PHP_THEME(t, "header.php"), PHP_THEME(t, "footer.php"), "wp-content/mu-plugins/", "wp-content/plugins/ (dossier inconnu)", "Base : wp_posts, wp_options (widgets)"],
      };
    case "texte_asiatique":
      return {
        recherche,
        etapes: [
          "Piratage « japanese keyword hack » : des milliers de pages de spam en japonais ou chinois sont générées pour Google.",
          "Search Console › Paramètres › Utilisateurs et autorisations : supprimez tout propriétaire inconnu (le pirate s'y ajoute souvent).",
          "Cherchez à la racine du site des fichiers PHP aux noms aléatoires, et des règles inconnues dans .htaccess.",
          "Après nettoyage : envoyez à nouveau le sitemap dans Search Console ; les pages de spam disparaîtront de Google en quelques semaines (outil « Suppressions » pour accélérer).",
        ],
        fichiers: [".htaccess (racine)", "Racine du site : fichiers .php aux noms inconnus", "wp-content/mu-plugins/", PHP_THEME(t, "functions.php"), "wp-content/uploads/ (aucun fichier .php ne devrait s'y trouver)"],
      };
    case "script_malveillant":
    case "iframe_cachee":
      return {
        recherche,
        etapes: [
          code === "iframe_cachee" ? "Un cadre invisible charge un autre site à l'insu des visiteurs." : "Un code dissimulé s'exécute dans la page des visiteurs.",
          ...chercher,
          "Cherchez aussi les morceaux typiques : grep -rlE \"eval\\(|atob\\(|base64_decode\\(\" sur les fichiers modifiés récemment (attention, certains sont légitimes).",
          "Vérifiez les réglages d'extensions qui insèrent du code dans l'en-tête ou le pied de page (ex. « Insert Headers and Footers »).",
        ],
        fichiers: [PHP_THEME(t, "header.php"), PHP_THEME(t, "footer.php"), PHP_THEME(t, "functions.php"), "Fichiers .js du thème et des extensions modifiés récemment", "Base : wp_options (widgets, réglages d'en-tête), wp_posts"],
      };
    case "liens_caches":
      return {
        recherche,
        etapes: [
          "Des liens invisibles vers d'autres sites ont été ajoutés pour leur faire gagner du référencement.",
          ...chercher,
          "Un thème ou une extension « premium » téléchargé hors du site officiel (version « nulled ») en est souvent la cause : remplacez-le par l'original.",
        ],
        fichiers: [PHP_THEME(t, "footer.php"), PHP_THEME(t, "functions.php"), "Base : wp_options (widgets), wp_posts"],
      };
    case "redirection_externe":
      return {
        recherche,
        etapes: [
          c.code === "dissimulation" ? "Seul Google est renvoyé vers un autre site : la règle teste le robot de Google (« Googlebot »)." : "Les visiteurs sont renvoyés vers un autre site.",
          "WordPress › Réglages › Général : vérifiez que « Adresse web de WordPress » et « Adresse web du site » sont bien les vôtres.",
          "Ouvrez .htaccess à la racine : toute règle RewriteRule ou Redirect vers un domaine inconnu (ou testant HTTP_USER_AGENT, HTTP_REFERER) est suspecte.",
          "Ouvrez wp-config.php et index.php à la racine : rien ne doit précéder les premières lignes habituelles.",
          ...chercher,
        ],
        fichiers: [".htaccess (racine)", "wp-config.php", "index.php (racine)", PHP_THEME(t, "functions.php"), "wp-content/mu-plugins/", "Base : wp_options (siteurl, home)"],
      };
    case "dissimulation":
      return {
        recherche,
        etapes: [
          "Le contenu piraté n'est montré qu'à Google : vous ne le voyez pas en visitant le site.",
          "Search Console › Inspection de l'URL › Tester l'URL en direct › Afficher la page explorée : vous verrez ce que Google voit.",
          "Cherchez le code qui reconnaît Google : grep -rli \"googlebot\" ~/DOSSIER_DU_SITE (et règles HTTP_USER_AGENT dans .htaccess).",
          ...chercher,
        ],
        fichiers: [".htaccess (racine)", PHP_THEME(t, "functions.php"), "wp-content/mu-plugins/", "wp-config.php", "index.php (racine)"],
      };
    case "nouveau_script":
      return {
        recherche,
        etapes: [
          "La page charge un script d'un nouveau site. Si vous l'avez ajouté (statistiques, chat, cookies, nouvelle extension), cliquez sur « J'ai vérifié : faux signal ».",
          "Sinon, ouvrez l'adresse du script : un nom de domaine inconnu ou étrange est un mauvais signe.",
          ...chercher,
        ],
        fichiers: [PHP_THEME(t, "header.php"), PHP_THEME(t, "footer.php"), PHP_THEME(t, "functions.php"), "Extensions installées récemment", "Base : wp_options"],
      };
    default:
      return { recherche, etapes: chercher, fichiers: [] };
  }
}

/** Version texte (e-mail d'alerte). */
export function interventionTexte(c: Constat, theme: string | null): string {
  const i = interventionPour(c, theme);
  return [
    `• ${c.titre} — ${c.detail}`,
    ...i.etapes.map((e, n) => `   ${n + 1}. ${e}`),
    i.fichiers.length ? `   Fichiers à examiner : ${i.fichiers.join(" ; ")}.` : "",
  ].filter(Boolean).join("\n");
}
