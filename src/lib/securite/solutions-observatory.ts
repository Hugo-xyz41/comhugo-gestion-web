import { estO2switch } from "@/lib/metier/libelles";
import { reconnaitreConstructeur } from "@/lib/seo/astuces";
import { hoteDe, type PointObservatory } from "./observatory";

/**
 * Marches à suivre pas à pas pour chaque point signalé par Mozilla Observatory, écrites pour quelqu'un qui n'est pas développeur :
 * où cliquer, quoi coller, comment vérifier. Adaptées aux extensions actives relevées dans « Santé du site », à l'hébergeur et au serveur.
 * Une seule méthode à la fois (extension d'en-têtes déjà active, sinon .htaccess) : un même en-tête envoyé deux fois est mal lu
 * par les navigateurs. Les noms de menus peuvent varier selon la version installée.
 */

export type ContexteSolutions = {
  url: string;
  points: PointObservatory[];
  extensions: { nom: string; identifiant: string | null; active: boolean }[];
  cms: string | null;
  theme: string | null;
  constructeur: string | null;
  /** Logiciel du serveur web relevé par « Santé du site » (LiteSpeed, Apache, nginx…). */
  serveur: string | null;
  hebergeur: string | null;
  /** Lune o2switch du site, si elle est notée sur la fiche. */
  lune: string | null;
};

export type Etape = { texte: string; code?: string };
export type Guide = {
  /** Faut-il le faire ? */
  avis: "recommande" | "facultatif";
  /** Ce qu'il faut faire, en une ou deux phrases simples. */
  bref: string;
  etapes: Etape[];
  attention: string[];
};
export type Solutions = {
  /** Faux : les extensions ne sont pas connues (« Santé du site » pas encore collé). */
  extensionsConnues: boolean;
  /** Toutes les corrections qui se règlent au même endroit, en une seule fois ; null s'il y en a moins de deux. */
  tout: (Omit<Guide, "avis"> & { cles: string[] }) | null;
  parPoint: Record<string, Guide>;
};

/** Extensions utiles ici : reconnues par leur identifiant wordpress.org, sinon par leur nom. */
const EXTENSIONS = {
  enTetesAuto: ["headers-security-advanced-hsts-wp", /^headers security advanced/i],
  enTetes: ["http-headers", /^http headers$/i],
  redirection: ["redirection", /^redirection$/i],
  reallySimple: ["really-simple-ssl", /^really simple (ssl|security)/i],
  wordfence: ["wordfence", /^wordfence/i],
  litespeed: ["litespeed-cache", /^litespeed cache/i],
  wpRocket: ["wp-rocket", /^wp rocket/i],
  w3tc: ["w3-total-cache", /^w3 total cache/i],
  superCache: ["wp-super-cache", /^wp super cache/i],
  fastestCache: ["wp-fastest-cache", /^wp fastest cache/i],
  woocommerce: ["woocommerce", /^woocommerce$/i],
} as const satisfies Record<string, readonly [string, RegExp]>;

const CSP = "upgrade-insecure-requests; frame-ancestors 'self'; base-uri 'self'";

/** En-têtes conseillés : sans risque pour l'affichage d'un site WordPress courant. */
const EN_TETES: Record<string, [string, string]> = {
  "strict-transport-security": ["Strict-Transport-Security", "max-age=31536000"],
  "x-content-type-options": ["X-Content-Type-Options", "nosniff"],
  "x-frame-options": ["X-Frame-Options", "SAMEORIGIN"],
  "referrer-policy": ["Referrer-Policy", "strict-origin-when-cross-origin"],
  "content-security-policy": ["Content-Security-Policy", CSP],
};

const REDIRECTION_HTTPS = ["RewriteEngine On", "RewriteCond %{HTTPS} !=on", "RewriteRule ^ https://%{HTTP_HOST}%{REQUEST_URI} [R=301,L]"];

/** Certificat en cause : ni HSTS ni redirection ne servent à rien tant qu'il n'est pas réparé. */
const certificatEnCause = (p: PointObservatory) => /invalid-cert|no-https/.test(p.resultat ?? "");

const entete = (cle: string) => `Header always set ${EN_TETES[cle][0]} "${EN_TETES[cle][1]}"`;

/** Bloc .htaccess complet pour ces points, encadré pour être retrouvé et retiré facilement. */
function blocHtaccess(cles: string[]): string {
  const enTetes = cles.filter((c) => EN_TETES[c]);
  return [
    "# DEBUT securite Com'Hugo",
    ...(cles.includes("redirection") ? ["<IfModule mod_rewrite.c>", ...REDIRECTION_HTTPS, "</IfModule>"] : []),
    ...(enTetes.length ? ["<IfModule mod_headers.c>", ...enTetes.map(entete), "</IfModule>"] : []),
    "# FIN securite Com'Hugo",
  ].join("\n");
}

const SESSION_PHP = ["@ini_set('session.cookie_secure', '1');", "@ini_set('session.cookie_httponly', '1');", "@ini_set('session.cookie_samesite', 'Lax');"].join("\n");

export function solutionsObservatory(c: ContexteSolutions): Solutions | null {
  const wordpress = c.extensions.length > 0 || /wordpress/i.test(c.cms ?? "");
  // Sans fiche technique, on suppose WordPress ; un autre CMS déclaré n'a pas ces menus.
  if (!c.points.length || (!wordpress && c.cms)) return null;
  const actives = c.extensions.filter((e) => e.active);
  const a = (cle: keyof typeof EXTENSIONS) => actives.some((e) => e.identifiant === EXTENSIONS[cle][0] || EXTENSIONS[cle][1].test(e.nom));
  const constructeur = reconnaitreConstructeur(c.constructeur) ?? reconnaitreConstructeur(c.theme);
  const nginx = /nginx/i.test(c.serveur ?? "");
  const o2 = estO2switch(c.hebergeur);
  const hote = hoteDe(c.url) ?? "votre-site.fr";
  const caches = ([["litespeed", "LiteSpeed Cache"], ["wpRocket", "WP Rocket"], ["w3tc", "W3 Total Cache"], ["superCache", "WP Super Cache"], ["fastestCache", "WP Fastest Cache"]] as const)
    .filter(([cle]) => a(cle)).map(([, nom]) => nom);

  // ── Étapes communes ──
  const ouvrirFichiers: Etape = o2
    ? { texte: `Connectez-vous au cPanel o2switch${c.lune ? ` (lune ${c.lune})` : " du site"}, puis ouvrez « Gestionnaire de fichiers ».` }
    : { texte: `Connectez-vous à l'espace client de l'hébergeur${c.hebergeur ? ` (${c.hebergeur})` : ""}, puis ouvrez son gestionnaire de fichiers (dans cPanel : « Gestionnaire de fichiers »). Un logiciel FTP convient aussi.` };
  const ouvrirDossier: Etape = { texte: "Ouvrez le dossier du site : celui qui contient les dossiers wp-admin, wp-content et wp-includes (souvent « public_html » ou un dossier au nom du domaine)." };
  const vider: Etape = { texte: caches.length ? `Dans WordPress, videz le cache de ${caches.join(" et de ")}.` : "Si le site utilise un cache (extension ou hébergeur), videz-le." };
  const controler: Etape = { texte: `Ouvrez ${hote} dans une fenêtre de navigation privée : regardez l'accueil, envoyez un formulaire de test et ouvrez une page dans ${constructeur ? `l'éditeur ${constructeur}` : "l'éditeur"}.` };
  const analyser: Etape = { texte: "Revenez ici et cliquez sur « Analyser maintenant » : le point doit avoir disparu de la liste." };
  const finir = [vider, controler, analyser];

  const parHtaccess = (cles: string[]): Etape[] => [
    ouvrirFichiers,
    { texte: "Affichez les fichiers cachés : bouton « Paramètres » en haut à droite › cochez « Afficher les fichiers cachés » › « Save ». Sans cela, le fichier .htaccess reste invisible." },
    ouvrirDossier,
    { texte: "Faites une copie de secours : cliquez une fois sur le fichier .htaccess, puis sur « Télécharger ». Gardez ce fichier sur votre ordinateur." },
    { texte: "Clic droit sur .htaccess › « Edit » (Modifier), et confirmez si une fenêtre s'ouvre." },
    { texte: "Placez le curseur au tout début du fichier, avant la ligne « # BEGIN WordPress ». Collez ces lignes telles quelles, puis laissez une ligne vide en dessous. Si un bloc « securite Com'Hugo » s'y trouve déjà, laissez-le et collez le nouveau juste après.", code: blocHtaccess(cles) },
    { texte: "Cliquez sur « Enregistrer les modifications » en haut à droite, puis rechargez le site. S'il affiche une erreur 500, effacez les lignes collées et enregistrez : tout redevient comme avant." },
    ...finir,
  ];
  const parHttpHeaders = (cles: string[]): Etape[] => [
    { texte: "Dans l'administration WordPress du site, ouvrez Réglages › HTTP Headers (extension déjà active)." },
    ...cles.map((cle) => ({ texte: `Ouvrez la rubrique « Security », cherchez la ligne « ${EN_TETES[cle][0]} » et cliquez sur « Edit ». Choisissez « On », indiquez la valeur ci-dessous, puis enregistrez.`, code: EN_TETES[cle][1] })),
    ...finir,
  ];
  const parAutomatique = (cles: string[]): Etape[] => [
    { texte: "Commencez par le cache : cette extension ajoute normalement les en-têtes toute seule, un ancien cache peut donc les masquer." },
    vider,
    { texte: "Cliquez ici sur « Analyser maintenant ». Si le point a disparu, c'est terminé." },
    ...cles.map((cle) => ({ texte: `Sinon, dans WordPress, ouvrez Réglages › Headers Security Advanced & HSTS WP, cherchez « ${EN_TETES[cle][0]} », indiquez la valeur ci-dessous et enregistrez.`, code: EN_TETES[cle][1] })),
    ...finir,
  ];
  const parHebergeur = (cles: string[]): Etape[] => [
    { texte: "Ce serveur (nginx) ne lit pas le fichier .htaccess : c'est l'hébergeur qui doit faire le réglage. Ouvrez une demande d'assistance dans votre espace client." },
    {
      texte: "Copiez ce message et envoyez-le.",
      code: [`Bonjour,`, ``, `Pouvez-vous configurer ceci pour le site ${hote}, s'il vous plaît ?`, ...cles.map((cle) => (cle === "redirection" ? `- redirection 301 de http://${hote} vers https://${hote}` : `- en-tête HTTP ${EN_TETES[cle][0]} : ${EN_TETES[cle][1]}`)), ``, `Merci.`].join("\n"),
    },
    { texte: "Quand l'hébergeur a répondu, videz le cache du site s'il y en a un." },
    controler,
    analyser,
  ];
  const outil = a("enTetesAuto") ? "auto" : a("enTetes") ? "reglable" : null;
  const parEnTete = outil === "auto" ? parAutomatique : outil === "reglable" ? parHttpHeaders : nginx ? parHebergeur : parHtaccess;

  // ── Tout en une fois ──
  // Une politique CSP déjà en place, même souple, n'est jamais remplacée : elle peut avoir été réglée exprès.
  const reglables = c.points.filter((p) => !certificatEnCause(p) && !/^csp-implemented/.test(p.resultat ?? ""));
  const cles = reglables.filter((p) => EN_TETES[p.cle] || (p.cle === "redirection" && !outil && !(o2 && !nginx))).map((p) => p.cle);
  const attentionHsts = "Avant de commencer, vérifiez que le site s'ouvre bien en https avec le cadenas : après ce réglage, les navigateurs refuseront la version http pendant un an.";
  const tout: Solutions["tout"] = cles.length >= 2 ? {
    cles,
    bref: `${cles.length} des points ci-dessous se corrigent au même endroit, en une seule manipulation. Suivez ces étapes une fois : vous n'aurez pas à les refaire point par point.`,
    etapes: parEnTete(cles),
    attention: [
      ...(cles.includes("strict-transport-security") ? [attentionHsts] : []),
      ...(!outil && a("reallySimple") ? ["Really Simple Security est active. Si vous avez la version Pro et que ses en-têtes de sécurité sont activés, réglez-les dans cette extension au lieu de suivre ces étapes. Avec la version gratuite, suivez-les normalement."] : []),
      ...(!outil && a("redirection") ? ["Si l'extension Redirection ajoute déjà des en-têtes (Outils › Redirection › Site), retirez-les pour ne pas les envoyer en double."] : []),
      ...(a("wordfence") ? ["Gardez Wordfence : il bloque les attaques mais n'ajoute pas ces réglages, il n'y a pas de double emploi."] : []),
    ],
  } : null;

  // ── Point par point ──
  const guide = (p: PointObservatory): Guide | null => {
    const r = p.resultat ?? "";
    if (certificatEnCause(p))
      return {
        avis: "recommande",
        bref: "Le certificat SSL (le cadenas) est absent ou non valable. C'est la première chose à réparer, avant tous les autres points.",
        etapes: [
          { texte: o2 ? `Connectez-vous au cPanel o2switch${c.lune ? ` (lune ${c.lune})` : ""} et ouvrez l'outil « Let's Encrypt SSL » (rubrique Sécurité).` : "Dans l'espace client de l'hébergeur, ouvrez la rubrique des certificats SSL (dans cPanel : rubrique Sécurité)." },
          { texte: `Demandez un certificat gratuit Let's Encrypt pour ${hote}, avec et sans www.` },
          { texte: `Attendez quelques minutes, puis ouvrez https://${hote} : le cadenas doit apparaître sans avertissement.` },
          { texte: "Dans WordPress, ouvrez Réglages › Général : les deux adresses (WordPress et site) doivent commencer par https://. Enregistrez." },
          analyser,
        ],
        attention: ["Si le certificat ne se crée pas, le nom de domaine ne pointe sans doute pas vers cet hébergement : vérifiez-le chez le fournisseur du domaine."],
      };
    switch (p.cle) {
      case "content-security-policy":
        if (/^csp-implemented/.test(r))
          return {
            avis: "facultatif",
            bref: "Vous n'avez rien à faire. Une règle est déjà en place ; Mozilla la trouve trop souple, mais WordPress a besoin de cette souplesse pour fonctionner.",
            etapes: [],
            attention: [`La durcir casserait ${constructeur ?? "le constructeur de pages"}, les statistiques et les formulaires. Une note B est déjà un bon résultat pour un site WordPress.`],
          };
        return {
          avis: "facultatif",
          bref: "Ajoutez une ligne de réglage au site. Elle force les images et scripts à passer en https et empêche un autre site d'afficher le vôtre dans un cadre. Elle ne fait gagner que quelques points.",
          etapes: parEnTete([p.cle]),
          attention: ["Copiez la ligne sans rien y ajouter. Les exemples plus stricts trouvés sur Internet bloquent souvent les statistiques, les formulaires et l'éditeur de pages.", "Si une page du site est affichée exprès dans un autre site (module de réservation, par exemple), elle ne s'y affichera plus."],
        };
      case "strict-transport-security":
        return {
          avis: "recommande",
          bref: `${/less-than-six/.test(r) ? "Allongez la durée d'un réglage déjà en place" : "Ajoutez une ligne de réglage au site"} : les navigateurs utiliseront alors toujours la version sécurisée (https), pendant un an.`,
          etapes: [
            { texte: `Vérifiez d'abord que https fonctionne partout : tapez http://${hote} dans votre navigateur. L'adresse doit passer toute seule en https://, avec le cadenas. Sinon, corrigez d'abord la redirection vers HTTPS.` },
            ...parEnTete([p.cle]),
          ],
          attention: ["Ce réglage ne s'annule pas tout de suite : si le certificat SSL tombe en panne, les visiteurs ne pourront plus ouvrir le site tant qu'il n'est pas réparé.", "N'ajoutez pas « includeSubDomains », que l'on voit souvent dans les exemples : cela toucherait aussi vos sous-domaines."],
        };
      case "x-frame-options":
        return {
          avis: "recommande",
          bref: "Ajoutez une ligne de réglage au site. Elle empêche un site malveillant d'afficher le vôtre dans un cadre invisible pour piéger les clics.",
          etapes: parEnTete([p.cle]),
          attention: [`Gardez bien « SAMEORIGIN ». Avec « DENY », ${constructeur ? `l'éditeur visuel de ${constructeur}` : "l'aperçu de WordPress"} ne s'afficherait plus.`],
        };
      case "x-content-type-options":
        return { avis: "recommande", bref: "Ajoutez une ligne de réglage au site. C'est la correction la plus simple : elle ne change rien à l'affichage.", etapes: parEnTete([p.cle]), attention: [] };
      case "referrer-policy":
        return { avis: "recommande", bref: "Ajoutez une ligne de réglage au site. Quand un visiteur clique vers un autre site, celui-ci ne recevra que votre nom de domaine, pas l'adresse complète de la page.", etapes: parEnTete([p.cle]), attention: ["Vos statistiques de visite continuent de fonctionner."] };
      case "redirection": {
        const etapes: Etape[] = o2
          ? [
              { texte: `Connectez-vous au cPanel o2switch${c.lune ? ` (lune ${c.lune})` : ""}, puis ouvrez « Domaines ».` },
              { texte: `Sur la ligne ${hote}, activez l'interrupteur « Forcer la redirection HTTPS ». Faites de même pour la version avec ou sans www si elle a sa propre ligne.` },
              { texte: `Tapez http://${hote} dans une fenêtre de navigation privée : l'adresse doit passer toute seule en https://.` },
              ...finir,
            ]
          : a("reallySimple")
            ? [
                { texte: "Dans l'administration WordPress du site, ouvrez les réglages de Really Simple Security (extension déjà active)." },
                { texte: "Dans la partie SSL, choisissez la redirection 301 vers https et enregistrez." },
                { texte: `Tapez http://${hote} dans une fenêtre de navigation privée : l'adresse doit passer toute seule en https://.` },
                ...finir,
              ]
            : nginx ? parHebergeur([p.cle]) : parHtaccess([p.cle]);
        return {
          avis: "recommande",
          bref: /off-host|initial/.test(r)
            ? `La redirection existe, mais dans le mauvais ordre : http://${hote} doit d'abord aller vers https://${hote}, puis seulement vers l'adresse avec ou sans www.`
            : "Faites passer automatiquement en https:// les visiteurs qui arrivent en http://.",
          etapes,
          attention: ["Si le site passe par Cloudflare, réglez d'abord son mode SSL sur « Complet (strict) ». Sinon la redirection peut tourner en boucle."],
        };
      }
      case "cookies":
        return {
          avis: "recommande",
          bref: "Un cookie du site n'est pas protégé. Il faut trouver quelle extension le dépose, puis corriger son réglage.",
          etapes: [
            { texte: "Cliquez sur « Détail chez Mozilla » en haut de cette carte, puis sur l'onglet « Cookies ». Notez le nom du cookie signalé." },
            { texte: "Si ce nom est PHPSESSID, passez à l'étape suivante. Sinon, cherchez-le sur Internet suivi de « WordPress » pour trouver l'extension, mettez-la à jour, cherchez une option « cookie sécurisé » dans ses réglages, puis passez directement à l'étape du cache." },
            ouvrirFichiers,
            ouvrirDossier,
            { texte: "Cliquez sur le fichier wp-config.php, puis sur « Télécharger » pour en garder une copie. Ensuite, clic droit › « Edit » (Modifier)." },
            { texte: "Cherchez la ligne « C'est tout, ne touchez pas à ce qui suit ! » (ou « That's all, stop editing! »). Collez ces lignes juste au-dessus, puis enregistrez.", code: SESSION_PHP },
            ...finir,
          ],
          attention: [
            "wp-config.php contient les accès à la base de données : supprimez la copie de votre ordinateur une fois le site vérifié, et ne l'envoyez à personne.",
            ...(a("woocommerce") ? ["WooCommerce est actif : testez un ajout au panier et une commande."] : []),
          ],
        };
      case "subresource-integrity":
        if (/not-loaded-securely/.test(r))
          return {
            avis: "recommande",
            bref: "Un script venant d'un autre site est chargé sans https. Il faut corriger son adresse.",
            etapes: [
              { texte: `Ouvrez ${hote}, puis affichez le code de la page : Cmd + Option + U sur Mac (Ctrl + U sur Windows).` },
              { texte: "Cherchez dans ce code (Cmd + F) les deux textes ci-dessous. L'adresse qui suit indique le service concerné.", code: 'src="http://\nsrc="//' },
              { texte: `Retrouvez où ce script a été ajouté : ${constructeur === "Divi" ? "Divi › Options du thème › Intégration, ou un module Code" : constructeur === "Elementor" ? "Elementor › Code personnalisé, ou un widget HTML" : "une extension d'insertion de code, ou un bloc HTML"}.` },
              { texte: "Remplacez le début de l'adresse par https://, ou supprimez le script s'il ne sert plus. Enregistrez." },
              ...finir,
            ],
            attention: [],
          };
        return { avis: "facultatif", bref: "Vous pouvez laisser ce point. Les scripts de Google, de Facebook ou du bandeau de cookies changent souvent et ne peuvent pas recevoir cette protection.", etapes: [], attention: ["Seul geste utile : supprimer les scripts de services que le site n'utilise plus."] };
      case "cross-origin-resource-sharing":
        return retirerEnTete("Access-Control-Allow-Origin", "Un réglage autorise n'importe quel autre site à lire les contenus de celui-ci. Il faut le retirer.", "recommande", ["Si la ligne se trouve dans un passage qui ne concerne que les polices (woff, woff2, ttf), laissez-la : elle est normale."]);
      case "cross-origin-resource-policy":
        return retirerEnTete("Cross-Origin-Resource-Policy", "Un réglage existe avec une valeur faible ou erronée. Le plus simple est de le retirer : son absence n'enlève aucun point.", "facultatif", []);
      case "cross-origin-opener-policy":
        return retirerEnTete("Cross-Origin-Opener-Policy", "Un réglage existe avec une valeur faible ou erronée. Le plus simple est de le retirer : son absence n'enlève aucun point.", "facultatif", []);
      case "cross-origin-embedder-policy":
        return retirerEnTete("Cross-Origin-Embedder-Policy", "Un réglage existe avec une valeur faible ou erronée. Le plus simple est de le retirer : son absence n'enlève aucun point.", "facultatif", ["Ne le remplacez pas par une valeur stricte : les vidéos YouTube et les cartes Google Maps ne s'afficheraient plus."]);
      default:
        return null;
    }
  };
  function retirerEnTete(nom: string, bref: string, avis: Guide["avis"], attention: string[]): Guide {
    return {
      avis,
      bref,
      etapes: [
        ...(outil ? [{ texte: `Dans WordPress, ouvrez les réglages de l'extension ${outil === "auto" ? "Headers Security Advanced & HSTS WP" : "HTTP Headers"} (menu Réglages) et désactivez « ${nom} » s'il y est. S'il y était, passez directement au cache.` }] : []),
        ...(nginx
          ? [{ texte: "Ce serveur (nginx) ne lit pas .htaccess : envoyez cette demande à l'hébergeur.", code: `Bonjour,\n\nPouvez-vous retirer l'en-tête HTTP ${nom} du site ${hote}, s'il vous plaît ?\n\nMerci.` }]
          : [
              ouvrirFichiers,
              { texte: "Affichez les fichiers cachés : « Paramètres » en haut à droite › « Afficher les fichiers cachés » › « Save »." },
              ouvrirDossier,
              { texte: "Cliquez sur .htaccess, puis sur « Télécharger » pour en garder une copie. Ensuite, clic droit › « Edit » (Modifier)." },
              { texte: "Cherchez ce texte dans le fichier (Cmd + F ou Ctrl + F) et supprimez la ligne entière qui le contient, puis enregistrez. S'il n'y est pas, le réglage vient d'une extension de sécurité : cherchez-le dans ses options.", code: nom },
            ]),
        ...finir,
      ],
      attention,
    };
  }

  const parPoint: Record<string, Guide> = {};
  for (const p of c.points) {
    const g = guide(p);
    if (g) parPoint[p.cle] = g;
  }
  return { extensionsConnues: c.extensions.length > 0, tout, parPoint };
}
