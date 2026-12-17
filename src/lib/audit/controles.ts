import type { PageCollectee } from "./collecte";
import type { Correctif, Optimisation } from "./contenu";

/**
 * Contrôles automatiques de l'audit approfondi : faits mesurés dans le code des pages, sans IA.
 * Chaque constat cite les pages concernées ; ce qui ne peut pas être affirmé depuis le code devient « À vérifier ».
 */

export type Contexte = {
  pages: PageCollectee[];
  /** Poids des images vérifiées (octets), par adresse. */
  poidsImages: Map<string, number>;
  httpVersHttps: boolean | null;
  sitemap: boolean;
  robotsBloqueTout: boolean;
  /** Pages internes en erreur (404, 500…) et liens externes cassés. */
  pagesEnErreur: { adresse: string; statut: number | null }[];
  externesCasses: { adresse: string; sources: string[] }[];
};

export type ResultatControles = { items: Correctif[]; seo: Optimisation[]; good: { title: string; detail: string }[] };

export const chemin = (u: string) => {
  try {
    const url = new URL(u);
    return decodeURIComponent(url.pathname + url.search);
  } catch {
    return u;
  }
};
const ko = (o: number) => `${Math.round(o / 1000)} ko`;
const fichier = (u: string) => decodeURIComponent(u.split("/").pop()?.split("?")[0] ?? u);
/** Nom lisible d'une page : « Accueil » pour la racine du site. */
export const nomPage = (u: string) => (chemin(u) === "/" ? "Accueil" : chemin(u));
const liste = (pages: string[], max = 6) => [...new Set(pages)].slice(0, max).map(nomPage).join(", ") + (pages.length > max ? ` et ${pages.length - max} autre(s)` : "");

/** Fournisseurs d'adresses e-mail courants : « ex.comgmail.com » trahit une adresse mal saisie. */
const FOURNISSEURS = ["gmail.com", "hotmail.fr", "hotmail.com", "orange.fr", "wanadoo.fr", "free.fr", "outlook.fr", "outlook.com", "yahoo.fr", "yahoo.com", "laposte.net", "sfr.fr", "icloud.com"];

export function controlerSite(c: Contexte): ResultatControles {
  const items: Correctif[] = [];
  const seo: Optimisation[] = [];
  const good: { title: string; detail: string }[] = [];
  const pages = c.pages;
  let n = 0;
  const idItem = () => `a${++n}`;
  const idSeo = () => `as${++n}`;

  // ── RGPD : traceurs chargés sans blocage ──
  const libres = new Map<string, string[]>();
  for (const p of pages) for (const t of p.traceurs) if (!t.bloque) libres.set(t.nom, [...(libres.get(t.nom) ?? []), p.url]);
  const consentement = pages.find((p) => p.consentement)?.consentement ?? null;
  if (libres.size) {
    const noms = [...libres.keys()];
    items.push({
      id: idItem(), type: consentement ? "check" : "fix", prio: "urgent", cat: "RGPD", source: "auto",
      title: consentement ? `${noms.join(", ")} : chargé sans attendre le consentement ?` : `${noms.join(", ")} sans bannière de consentement`,
      where: consentement ? `${consentement} (intégrations / statistiques), et l'endroit où l'outil est installé (thème, Google Tag Manager, extension)` : "Installer un outil de consentement (Complianz, CookieYes…)",
      why: consentement
        ? `Dans le code des pages (${liste(libres.get(noms[0])!)}), le script n'est pas bloqué par **${consentement}** : il s'exécute probablement avant le clic sur « Accepter ». La CNIL exige le consentement avant tout cookie de mesure.`
        : `Aucun outil de consentement n'a été trouvé, alors que ${noms.join(", ")} est chargé sur ${liste(libres.get(noms[0])!)}. La CNIL exige le consentement avant tout cookie de mesure.`,
      blocks: [{ k: "steps", steps: [
        "Ouvrir le site en **navigation privée**, sans cliquer sur la bannière.",
        "Outils du navigateur › Stockage › Cookies : si des cookies `_ga`, `_fbp`, `_hj`… sont déjà là, le script part trop tôt.",
        consentement ? `Retirer le code installé à la main et laisser **${consentement}** charger l'outil (ou activer le Consent Mode v2).` : "Installer un outil de consentement et y déclarer l'outil de mesure, puis retirer le code ajouté à la main.",
        "Retester en navigation privée : aucun cookie de mesure avant « Accepter ».",
      ] }],
    });
  }

  // ── E-mails mal saisis ──
  const vus = new Set<string>();
  for (const p of pages)
    for (const e of p.emails) {
      const domaine = e.split("@")[1] ?? "";
      const fournisseur = FOURNISSEURS.find((f) => domaine !== f && domaine.endsWith(f) && !domaine.endsWith(`.${f}`));
      if (!fournisseur || vus.has(e)) continue;
      vus.add(e);
      const pagesAvec = pages.filter((x) => x.emails.includes(e)).map((x) => x.url);
      items.push({
        id: idItem(), type: "fix", prio: "urgent", cat: "Contact", source: "auto",
        title: `Adresse e-mail inutilisable : ${e}`, where: liste(pagesAvec),
        why: "Le nom de domaine de l'adresse est collé à un autre : les visiteurs ne peuvent pas écrire à cette adresse.",
        blocks: [{ k: "swap", before: e, after: `${e.split("@")[0]}@${fournisseur}` }],
      });
    }

  // ── Mentions obsolètes ──
  const googlePlus = pages.filter((p) => p.liens.some((l) => /plus\.google\.com/i.test(l.href)) || /google\s?\+|google plus/i.test(p.texte));
  if (googlePlus.length)
    items.push({
      id: idItem(), type: "fix", prio: "bonus", cat: "Contenu", source: "auto",
      title: "Mention de Google+ (service fermé en 2019)", where: liste(googlePlus.map((p) => p.url)),
      why: "Lien ou texte qui renvoie vers un service qui n'existe plus : à supprimer.", blocks: [],
    });

  // ── Mentions légales ──
  const legale = pages.find((p) => /mentions?[-_ ]l[ée]gales?|legal/i.test(p.url) || /mentions l[ée]gales/i.test(p.titre ?? ""));
  if (!legale) {
    const lien = pages.some((p) => p.liens.some((l) => /mentions?[-_ ]l[ée]gales?/i.test(l.href) || /mentions l[ée]gales/i.test(l.texte)));
    items.push({
      id: idItem(), type: lien ? "check" : "fix", prio: "important", cat: "Légal", source: "auto",
      title: lien ? "Page des mentions légales non lue" : "Pas de page « Mentions légales » trouvée",
      where: "Pied de page du site", why: lien ? "Un lien existe mais la page n'a pas pu être lue : à vérifier." : "Obligatoire pour tout site professionnel (éditeur, hébergeur, SIRET).", blocks: [],
    });
  } else {
    const manque: string[] = [];
    if (!/siret|siren|rcs|\b\d{3}\s?\d{3}\s?\d{3}\s?\d{5}\b/i.test(legale.texte)) manque.push("le **SIRET / RCS** de l'entreprise");
    if (!/h[ée]berg/i.test(legale.texte)) manque.push("le nom et l'adresse de l'**hébergeur**");
    if (!/directeur|responsable de (la )?publication/i.test(legale.texte)) manque.push("le **directeur de la publication**");
    if (!/m[ée]diat(eur|ion)/i.test(legale.texte)) manque.push("le **médiateur de la consommation** (obligatoire si l'entreprise vend à des particuliers)");
    if (manque.length)
      items.push({
        id: idItem(), type: "fix", prio: "important", cat: "Légal", source: "auto",
        title: "Mentions légales incomplètes", where: nomPage(legale.url),
        why: "Mentions obligatoires introuvables dans le texte de la page.", blocks: [{ k: "steps", steps: manque.map((m) => `Ajouter ${m}.`) }],
      });
  }

  // ── Pages en erreur et liens cassés ──
  if (c.pagesEnErreur.length)
    items.push({
      id: idItem(), type: "fix", prio: "urgent", cat: "Liens", source: "auto",
      title: `${c.pagesEnErreur.length} page${c.pagesEnErreur.length > 1 ? "s" : ""} du site en erreur`,
      where: "Liens internes qui y mènent (menus, boutons, textes)",
      why: c.pagesEnErreur.slice(0, 8).map((p) => `\`${nomPage(p.adresse)}\` (${p.statut ?? "pas de réponse"})`).join(", "),
      blocks: [],
    });
  if (c.externesCasses.length)
    items.push({
      id: idItem(), type: "fix", prio: "important", cat: "Liens", source: "auto",
      title: `${c.externesCasses.length} lien${c.externesCasses.length > 1 ? "s" : ""} vers d'autres sites ne répond${c.externesCasses.length > 1 ? "ent" : ""} plus`,
      where: liste(c.externesCasses.flatMap((x) => x.sources)),
      why: c.externesCasses.slice(0, 8).map((x) => `\`${x.adresse}\``).join(", "), blocks: [],
    });

  // ── Titres Hn ──
  const desordre = pages.filter((p) => {
    const h1 = p.titres.findIndex((t) => t.niveau === 1);
    return h1 > 0 && p.titres.slice(0, h1).some((t) => t.niveau === 2);
  });
  const sansH1 = pages.filter((p) => !p.titres.some((t) => t.niveau === 1));
  const plusieursH1 = pages.filter((p) => p.titres.filter((t) => t.niveau === 1).length > 1);
  if (desordre.length || sansH1.length || plusieursH1.length)
    seo.push({
      id: idSeo(), impact: 2, effort: 1, title: "Hiérarchie des titres (H1, H2…)", source: "auto", titres: false, donnees: false, blocks: [],
      why: [
        sansH1.length ? `Sans titre H1 : ${liste(sansH1.map((p) => p.url))}.` : "",
        plusieursH1.length ? `Plusieurs H1 : ${liste(plusieursH1.map((p) => p.url))}.` : "",
        desordre.length ? `Un H2 apparaît avant le H1 : ${liste(desordre.map((p) => p.url))}.` : "",
      ].filter(Boolean).join(" "),
      how: "Un seul H1 par page, en haut, qui dit de quoi parle la page ; puis des H2 pour les grandes parties. Un texte seulement décoratif devient un paragraphe stylé.",
    });
  else if (pages.length) good.push({ title: "Un seul H1 par page", detail: "Chaque page lue a un titre principal, et un seul." });

  // ── Images ──
  const lourdes = [...c.poidsImages].filter(([, o]) => o > 300_000).sort((a, b) => b[1] - a[1]);
  if (lourdes.length)
    seo.push({
      id: idSeo(), impact: 3, effort: 2, title: `${lourdes.length} image${lourdes.length > 1 ? "s" : ""} trop lourde${lourdes.length > 1 ? "s" : ""}`, source: "auto", titres: false, donnees: false,
      why: `Plus de 300 ko chacune : ${lourdes.slice(0, 8).map(([u, o]) => `**${fichier(u)}** (${ko(o)})`).join(", ")}. Ce sont elles qui ralentissent le plus l'affichage sur mobile.`,
      how: "Exporter en **WebP** : image pleine largeur en 1920 px à moins de 200 ko, vignettes en 900 px à moins de 100 ko. Remplacer le fichier avec l'extension **Enable Media Replace** pour garder la même adresse.",
      blocks: [],
    });
  const sansAlt = pages.flatMap((p) => p.images.filter((i) => i.alt === null || i.alt === "").map((i) => ({ page: p.url, src: i.src })));
  const sansAltUniques = [...new Map(sansAlt.map((x) => [x.src, x])).values()];
  if (sansAltUniques.length)
    seo.push({
      id: idSeo(), impact: 2, effort: 1, title: `${sansAltUniques.length} image${sansAltUniques.length > 1 ? "s" : ""} sans texte alternatif`, source: "auto", titres: false, donnees: false,
      why: `Par exemple : ${sansAltUniques.slice(0, 6).map((x) => `**${fichier(x.src)}** (${nomPage(x.page)})`).join(", ")}. Google Images est une vraie source de visites, et le texte alternatif sert aussi aux personnes malvoyantes.`,
      how: "Médias › chaque image › **Texte alternatif** : décrire l'image en citant le lieu ou le métier (par exemple « Terrasse du restaurant à Montrichard »). Laisser vide seulement pour une image purement décorative.",
      blocks: [],
    });
  const toutes = pages.flatMap((p) => p.images);
  if (toutes.length >= 5) {
    const differees = toutes.filter((i) => i.differee).length;
    if (differees / toutes.length >= 0.6) good.push({ title: "Images chargées à la demande", detail: `${differees} images sur ${toutes.length} ne se chargent qu'à l'approche de l'écran.` });
  }

  // ── Ressources externes (vitesse et RGPD) ──
  const externes = [...new Set(pages.flatMap((p) => p.ressourcesExternes))];
  if (externes.length)
    seo.push({
      id: idSeo(), impact: 2, effort: 1, title: "Polices et icônes chargées depuis des serveurs externes", source: "auto", titres: false, donnees: false,
      why: `${externes.join(", ")}. Cela ralentit la page et transmet l'adresse IP des visiteurs à un tiers (problème RGPD pour les polices Google).`,
      how: "Héberger les polices sur le site (option du thème, ou extension **OMGF**), et retirer Font Awesome si plus rien ne l'utilise.",
      blocks: [],
    });

  // ── Données structurées ──
  const types = new Set(pages.flatMap((p) => p.donneesStructurees));
  const local = [...types].some((t) => /LocalBusiness|Restaurant|Store|Hotel|Dentist|Physician|Attorney|AutoRepair|BeautySalon|HomeAndConstructionBusiness|ProfessionalService|FoodEstablishment|LodgingBusiness|MedicalBusiness|SportsActivityLocation|Bakery|CafeOrCoffeeShop/.test(t));
  seo.push({
    id: idSeo(), impact: local ? 1 : 3, effort: 1, source: "auto", titres: false, donnees: true, blocks: [],
    title: local ? "Données structurées : à compléter" : "Déclarer l'entreprise en données structurées",
    why: types.size
      ? `Types déclarés aujourd'hui : ${[...types].slice(0, 8).join(", ")}.${local ? "" : " Aucun bloc « établissement local » avec adresse, téléphone et horaires."} Ces informations aident Google, les GPS et les assistants IA à présenter l'entreprise correctement.`
      : "Aucune donnée structurée trouvée. Un bloc « établissement » donne à Google, aux GPS et aux assistants IA l'adresse, les horaires, le téléphone et les liens utiles.",
    how: "Ajouter un module **Code** (ou un bloc HTML) en bas de la page concernée et y coller le bloc ci-dessous, puis le tester sur **search.google.com/test/rich-results**. Vérifier chaque valeur avant de publier.",
  });

  // ── Image de partage ──
  const og = pages.filter((p) => p.ogImage).map((p) => p.ogImage);
  if (pages.length >= 3 && og.length === pages.length && new Set(og).size === 1)
    seo.push({
      id: idSeo(), impact: 1, effort: 1, title: "Une seule image de partage pour tout le site", source: "auto", titres: false, donnees: false, blocks: [],
      why: "Toutes les pages partagent la même image Open Graph : sur Facebook ou WhatsApp, chaque page s'affiche avec la même vignette.",
      how: "Dans l'extension SEO (Yoast, Rank Math…), onglet **Réseaux sociaux** de chaque page importante : une image en 1200 × 630 px.",
    });
  else if (!og.length && pages.length)
    seo.push({
      id: idSeo(), impact: 1, effort: 1, title: "Pas d'image de partage (Open Graph)", source: "auto", titres: false, donnees: false, blocks: [],
      why: "Aucune page ne déclare d'image de partage : Facebook ou WhatsApp choisissent une image au hasard, ou aucune.",
      how: "Dans l'extension SEO, définir une image de partage par défaut (1200 × 630 px), puis une par page importante.",
    });

  // ── PDF aux noms datés ──
  const pdfsDates = [...new Set(pages.flatMap((p) => p.pdfs))].filter((u) => /20\d{2}|\d{2}[-_]\d{2}[-_]\d{2,4}|janvier|fevrier|février|mars|avril|mai|juin|juillet|aout|août|septembre|octobre|novembre|decembre|décembre/i.test(fichier(u)));
  if (pdfsDates.length)
    seo.push({
      id: idSeo(), impact: 1, effort: 1, title: "Des adresses stables pour les PDF", source: "auto", titres: false, donnees: false, blocks: [],
      why: `Le nom des PDF contient une date (${pdfsDates.slice(0, 4).map((u) => `**${fichier(u)}**`).join(", ")}) : à chaque nouvelle version, les anciens liens partagés mènent à une erreur 404.`,
      how: "Garder un nom fixe (par exemple carte-restaurant.pdf) et remplacer le fichier avec **Enable Media Replace** à chaque mise à jour.",
    });

  // ── Ce qui va bien ──
  if (!c.pagesEnErreur.length && !c.externesCasses.length && pages.length) good.push({ title: "Aucun lien cassé", detail: `Les ${pages.length} pages lues et les liens vérifiés répondent.` });
  if (c.httpVersHttps) good.push({ title: "HTTPS", detail: "La version http:// renvoie bien vers https://." });
  if (c.sitemap && !c.robotsBloqueTout) good.push({ title: "Plan du site et robots.txt", detail: "Le plan du site est trouvé et rien n'est bloqué aux moteurs." });
  if (pages.length && pages.every((p) => p.langue?.toLowerCase().startsWith("fr"))) good.push({ title: "Langue déclarée", detail: "Toutes les pages sont déclarées en français." });
  if (consentement && !libres.size) good.push({ title: "Consentement aux cookies", detail: `${consentement} est en place et aucun outil de mesure ne se charge sans lui dans le code.` });
  if (local) good.push({ title: "Établissement déclaré", detail: "Les données structurées décrivent déjà un établissement local." });

  return { items, seo, good };
}
