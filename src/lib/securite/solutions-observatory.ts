import { reconnaitreConstructeur } from "@/lib/seo/astuces";
import type { PointObservatory } from "./observatory";

/**
 * Pistes de correction WordPress pour chaque point signalé par Mozilla Observatory, adaptées aux extensions actives relevées dans
 * « Santé du site ». Une seule méthode est proposée à la fois (extension d'en-têtes déjà active, sinon .htaccess) : un même en-tête
 * envoyé deux fois est mal lu par les navigateurs. Les noms de menus peuvent varier selon la version installée.
 */

export type ContexteSolutions = {
  points: PointObservatory[];
  extensions: { nom: string; identifiant: string | null; active: boolean }[];
  cms: string | null;
  theme: string | null;
  constructeur: string | null;
  /** Logiciel du serveur web relevé par « Santé du site » (LiteSpeed, Apache, nginx…). */
  serveur: string | null;
};

export type Solutions = {
  /** Faux : les extensions ne sont pas connues (« Santé du site » pas encore collé). */
  extensionsConnues: boolean;
  /** Comment appliquer les corrections sur ce site. */
  methode: string[];
  /** Lignes à coller dans .htaccess ; null si rien ne s'y règle, si une extension s'en charge ou si le serveur ne lit pas ce fichier. */
  bloc: string | null;
  parPoint: Record<string, string[]>;
  /** À faire une fois la correction en place. */
  ensuite: string[];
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

export function solutionsObservatory(c: ContexteSolutions): Solutions | null {
  const wordpress = c.extensions.length > 0 || /wordpress/i.test(c.cms ?? "");
  // Sans fiche technique, on suppose WordPress ; un autre CMS déclaré n'a pas ces menus.
  if (!c.points.length || (!wordpress && c.cms)) return null;
  const actives = c.extensions.filter((e) => e.active);
  const a = (cle: keyof typeof EXTENSIONS) => actives.some((e) => e.identifiant === EXTENSIONS[cle][0] || EXTENSIONS[cle][1].test(e.nom));
  const constructeur = reconnaitreConstructeur(c.constructeur) ?? reconnaitreConstructeur(c.theme);
  const nginx = /nginx/i.test(c.serveur ?? "");
  const outil = a("enTetesAuto") ? "Headers Security Advanced & HSTS WP" : a("enTetes") ? "HTTP Headers" : null;

  // Une politique CSP déjà en place, même souple, n'est jamais remplacée : elle peut avoir été réglée exprès.
  const aCorriger = c.points.filter((p) => EN_TETES[p.cle] && !certificatEnCause(p) && !/^csp-implemented/.test(p.resultat ?? ""));
  const redirection = c.points.some((p) => p.cle === "redirection" && !certificatEnCause(p));
  const valeur = (cle: string) => `« ${EN_TETES[cle][0]} » : ${EN_TETES[cle][1]}`;

  const methode: string[] = [];
  if (aCorriger.length) {
    if (outil)
      methode.push(`L'extension ${outil} est déjà active : faites les réglages dedans (menu Réglages), avec les valeurs indiquées sous chaque point. N'ajoutez pas les mêmes en-têtes dans .htaccess.`);
    else if (nginx)
      methode.push("Le serveur (nginx) ne lit pas le fichier .htaccess : demandez à l'hébergeur d'ajouter les en-têtes indiqués sous chaque point, ou installez l'extension gratuite « HTTP Headers » (son mode PHP convient).");
    else {
      methode.push("Le plus sûr et sans extension : collez le bloc ci-dessous tout en haut du fichier .htaccess du site (cPanel › Gestionnaire de fichiers › dossier du site, fichiers masqués affichés), avant « # BEGIN WordPress ».");
      if (a("redirection")) methode.push("Sans toucher au fichier : l'extension Redirection, déjà active, sait aussi ajouter des en-têtes (Outils › Redirection › onglet Site › En-têtes HTTP). Choisissez l'une ou l'autre méthode, pas les deux.");
      if (a("reallySimple")) methode.push("Really Simple Security est active : ses en-têtes de sécurité sont réservés à la version Pro. Avec la version gratuite, utilisez le bloc ; avec la Pro, activez-les dans ses réglages et n'utilisez pas le bloc.");
    }
    if (a("wordfence")) methode.push("Wordfence protège des attaques mais n'ajoute pas ces en-têtes : gardez-le, il ne fait pas double emploi.");
  } else if (redirection && !nginx) methode.push("La redirection se règle dans cPanel ou avec le bloc ci-dessous, tout en haut du fichier .htaccess, avant « # BEGIN WordPress ».");

  const lignesBloc: string[] = [];
  if (!nginx) {
    if (redirection) lignesBloc.push("<IfModule mod_rewrite.c>", ...REDIRECTION_HTTPS, "</IfModule>");
    if (!outil && aCorriger.length)
      lignesBloc.push("<IfModule mod_headers.c>", ...aCorriger.map((p) => `Header always set ${EN_TETES[p.cle][0]} "${EN_TETES[p.cle][1]}"`), "</IfModule>");
  }
  const bloc = lignesBloc.length ? ["# DEBUT securite Com'Hugo", ...lignesBloc, "# FIN securite Com'Hugo"].join("\n") : null;

  const parPoint: Record<string, string[]> = {};
  for (const p of c.points) {
    const r = p.resultat ?? "";
    const pistes: string[] = [];
    if (certificatEnCause(p)) {
      pistes.push("Le certificat SSL est absent ou non valable : c'est la première chose à réparer (cPanel › SSL/TLS ou Let's Encrypt), avant tout autre réglage. Ensuite, Réglages › Général de WordPress : les deux adresses en https://.");
      parPoint[p.cle] = pistes;
      continue;
    }
    switch (p.cle) {
      case "content-security-policy":
        if (/^csp-implemented/.test(r))
          pistes.push("Une politique existe déjà, mais Mozilla la juge trop souple (scripts écrits dans la page autorisés). WordPress en a besoin : vous pouvez laisser ce point.");
        else if (r === "csp-header-invalid") pistes.push(`La politique en place contient une erreur : la remplacer par ${valeur(p.cle)}.`);
        else pistes.push(`Politique de base, sans risque pour l'affichage : ${valeur(p.cle)}. Elle ne rapporte que quelques points, mais empêche l'affichage du site dans un cadre et force les contenus en https.`);
        pistes.push(`Ne cherchez pas une politique stricte (script-src sans « unsafe-inline ») : elle casserait ${constructeur ?? "les constructeurs de pages"}, les statistiques et les formulaires. Une note B est déjà un bon résultat pour un site WordPress.`);
        break;
      case "strict-transport-security":
        pistes.push(`${/less-than-six/.test(r) ? "La durée en place est trop courte. Mettre" : "Ajouter"} ${valeur(p.cle)} (un an).`);
        pistes.push("À activer seulement si tout le site fonctionne en https : le navigateur refusera ensuite la version http pendant un an. N'ajoutez pas « includeSubDomains » sans avoir vérifié tous les sous-domaines.");
        if (a("reallySimple") && !outil) pistes.push("Dans Really Simple Security, le réglage HSTS fait partie de la version Pro.");
        break;
      case "x-frame-options":
        pistes.push(`Ajouter ${valeur(p.cle)}.`);
        pistes.push(`Ne pas mettre « DENY » : ${constructeur ? `l'éditeur visuel de ${constructeur} et ` : ""}l'aperçu de WordPress affichent le site dans un cadre et ne fonctionneraient plus.`);
        break;
      case "x-content-type-options":
        pistes.push(`Ajouter ${valeur(p.cle)}. Aucun effet sur l'affichage : c'est la correction la plus simple.`);
        break;
      case "referrer-policy":
        pistes.push(`${/unsafe|invalid/.test(r) ? "Remplacer la valeur en place par" : "Ajouter"} ${valeur(p.cle)}. Les statistiques de visite continuent de fonctionner.`);
        break;
      case "redirection":
        pistes.push("Sur o2switch : cPanel › Domaines › activer « Forcer la redirection HTTPS » pour le domaine. C'est suffisant ; le bloc .htaccess fait la même chose, n'utilisez pas les deux.");
        if (a("reallySimple")) pistes.push("Really Simple Security est active : vous pouvez aussi y activer la redirection 301 vers https (version gratuite).");
        else if (a("redirection")) pistes.push("Ou dans l'extension Redirection : Outils › Redirection › onglet Site › forcer le passage de HTTP à HTTPS.");
        if (/off-host|initial/.test(r)) pistes.push("Ici, l'ordre des redirections est en cause : http://domaine doit d'abord aller vers https://domaine, puis seulement vers l'adresse avec ou sans www.");
        pistes.push("Si le site passe par Cloudflare, régler d'abord son mode SSL sur « Complet (strict) », sinon la redirection peut tourner en boucle.");
        break;
      case "cookies":
        pistes.push("Ouvrir « Détail chez Mozilla », onglet Cookies : le nom du cookie indique l'extension qui le dépose (langues, consentement, statistiques, formulaire…). La mettre à jour, puis chercher une option « cookie sécurisé » dans ses réglages.");
        pistes.push("Si le cookie s'appelle PHPSESSID, ajouter dans wp-config.php, avant « C'est tout, ne touchez pas à ce qui suit » : @ini_set('session.cookie_secure', '1'); @ini_set('session.cookie_httponly', '1'); @ini_set('session.cookie_samesite', 'Lax');");
        if (a("woocommerce")) pistes.push("WooCommerce est actif : après la modification, tester un ajout au panier et une commande.");
        break;
      case "subresource-integrity":
        if (/not-loaded-securely/.test(r)) pistes.push("Un script est chargé en http:// ou sans protocole : retrouver son adresse dans le code de la page, puis la passer en https:// dans l'extension ou le module Code qui l'ajoute.");
        else pistes.push("Point secondaire : les scripts de Google, Facebook ou d'un outil de consentement changent souvent et ne peuvent pas recevoir cette protection. Vous pouvez le laisser.");
        pistes.push("Supprimer les scripts externes devenus inutiles (anciens outils de statistiques, widgets)" + (constructeur ? `, notamment dans ${constructeur === "Divi" ? "Divi › Options du thème › Intégration" : "Elementor › Code personnalisé"}.` : "."));
        break;
      case "cross-origin-resource-sharing":
        pistes.push("Chercher « Access-Control-Allow-Origin » dans .htaccess et dans les extensions d'en-têtes ou de sécurité, puis retirer la ligne si aucun autre site ne doit lire les contenus. Une règle limitée aux polices de caractères peut rester.");
        break;
      case "cross-origin-resource-policy":
      case "cross-origin-opener-policy":
      case "cross-origin-embedder-policy":
        pistes.push("Ce point est signalé parce qu'un réglage existe déjà avec une valeur faible ou erronée : le plus simple est de retirer cet en-tête (.htaccess ou extension d'en-têtes). Son absence n'enlève aucun point.");
        if (p.cle === "cross-origin-embedder-policy") pistes.push("Ne pas l'activer en mode strict : les vidéos YouTube et les cartes Google Maps ne s'afficheraient plus.");
        break;
    }
    if (pistes.length) parPoint[p.cle] = pistes;
  }

  const caches = ([["litespeed", "LiteSpeed Cache"], ["wpRocket", "WP Rocket"], ["w3tc", "W3 Total Cache"], ["superCache", "WP Super Cache"], ["fastestCache", "WP Fastest Cache"]] as const)
    .filter(([cle]) => a(cle)).map(([, nom]) => nom);
  const ensuite = [
    ...(bloc ? ["Avant de modifier .htaccess, téléchargez-en une copie. Si le site affiche une erreur 500, retirez le bloc : tout revient comme avant."] : []),
    caches.length ? `Vider le cache (${caches.join(", ")}).` : "Vider le cache du site s'il y en a un.",
    `Vérifier l'accueil, un formulaire et ${constructeur ? `l'éditeur ${constructeur}` : "l'éditeur de pages"}, puis cliquer sur « Analyser maintenant ».`,
  ];
  return { extensionsConnues: c.extensions.length > 0, methode, bloc, parPoint, ensuite };
}
