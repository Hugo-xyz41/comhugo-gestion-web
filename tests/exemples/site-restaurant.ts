/** Faux site de restaurant (fautes, coordonnées incohérentes, traceur, image lourde) pour tester l'audit approfondi sans réseau. */
import type { OutilsAudit, Reponse } from "@/lib/seo/robot";

export const ORIGINE_RESTO = "https://trattoria-test.example";

const page = (titre: string, corps: string, tete = "") => `<!doctype html>
<html lang="fr-FR"><head><title>${titre}</title>
<meta property="og:image" content="${ORIGINE_RESTO}/partage.jpg">
<link rel="stylesheet" href="https://fonts.googleapis.com/css?family=Lato">
<script async src="https://www.googletagmanager.com/gtag/js?id=G-TEST123"></script>
<script>gtag('config', 'G-TEST123');</script>
<script src="${ORIGINE_RESTO}/wp-content/plugins/complianz-gdpr/cookieblocker.js"></script>
${tete}
</head><body class="et_pb_pagebuilder_layout">${corps}
<footer><p>La Trattoria · 5 rue du Pont 41400 Montrichard · 02 54 00 00 01</p><a href="/mentions-legales/">Mentions légales</a></footer></body></html>`;

export const PAGES_RESTO: Record<string, { statut: number; type?: string; corps?: string; octets?: number }> = {
  [`${ORIGINE_RESTO}/robots.txt`]: { statut: 200, type: "text/plain", corps: "User-agent: *\nAllow: /\n" },
  [`${ORIGINE_RESTO}/`]: {
    statut: 200,
    corps: page(
      "La Trattoria - Restaurant Italien et Pizzeria à Montrichard | Terrasse, Cuisine Maison et Produits Frais",
      `<h2>Bienvenue</h2><h1>Restaurant italien à Montrichard</h1>
       <p>Découvrez nos menus su place et à emporter. Service irreprochable et cuisine fait maison.</p>
       <img src="/grande-photo.jpg" alt=""><img src="/logo.png" alt="Logo La Trattoria" loading="lazy">
       <a href="/menus/">Voir les menus</a> <a href="mailto:trattoria@ex.comgmail.com">Écrire</a>
       <a href="https://maps.app.goo.gl/autre-etablissement">Itinéraire</a> <a href="/carte-12-11-2026.pdf">Carte PDF</a>`,
      `<script type="application/ld+json">{"@context":"https://schema.org","@type":"Organization","name":"La Trattoria"}</script>`,
    ),
  },
  [`${ORIGINE_RESTO}/menus/`]: {
    statut: 200,
    corps: page("Menus - La Trattoria", `<h1>Nos menus</h1><p>Pizzas, pâtes fraîches. Adresse : 3 rue du Pont 41400 Montrichard.</p><a href="/">Accueil</a>`),
  },
  [`${ORIGINE_RESTO}/mentions-legales/`]: {
    statut: 200,
    corps: page("Mentions légales", `<h1>Mentions légales</h1><p>Site édité par la SARL La Trattoria. Hébergé par o2switch. Directeur de la publication : le gérant.</p>`),
  },
  [`${ORIGINE_RESTO}/grande-photo.jpg`]: { statut: 200, type: "image/jpeg", octets: 791_000 },
  [`${ORIGINE_RESTO}/logo.png`]: { statut: 200, type: "image/png", octets: 12_000 },
};

export function robotRestaurant(pages = PAGES_RESTO): OutilsAudit {
  return {
    async lire(adresse, opt = {}): Promise<Reponse> {
      const p = pages[adresse] ?? { statut: 404, type: "text/html", corps: "<html><body>Introuvable</body></html>" };
      const corps = opt.corps && !opt.tete && p.statut < 300 ? (p.corps ?? "") : null;
      return { ok: true, adresse, statut: p.statut, redirection: null, type: p.type ?? "text/html; charset=utf-8", corps, octets: p.octets ?? corps?.length ?? 0, duree: 100, robotsTag: null };
    },
    async attendre() {},
  };
}

/** Réponse type de l'IA : une vraie faute, une faute inventée (doit être écartée), des titres, un bloc de données structurées. */
export const REPONSE_IA = {
  resume: "Site agréable mais **3 urgences** : adresse incohérente, e-mail cassé, mesure d'audience avant consentement.",
  items: [
    {
      type: "fix", prio: "important", cat: "Textes", title: "Accueil : fautes dans l'introduction", where: "Accueil › module Texte « Bienvenue »", why: "Deux coquilles.",
      blocks: [
        { k: "swap", before: "menus su place", after: "menus sur place", label: null, text: null, code: null, steps: null },
        { k: "swap", before: "texte qui n'existe pas", after: "correction inventée", label: null, text: null, code: null, steps: null },
      ],
    },
    {
      type: "fix", prio: "urgent", cat: "Textes", title: "Faute inventée", where: "Nulle part", why: "Ne doit pas apparaître.",
      blocks: [{ k: "swap", before: "phrase imaginaire", after: "autre", label: null, text: null, code: null, steps: null }],
    },
    {
      type: "check", prio: "urgent", cat: "Adresses", title: "Deux adresses différentes : 3 ou 5 rue du Pont ?", where: "Page Menus et pied de page", why: "Le pied de page dit 5, la page Menus dit 3.",
      blocks: [{ k: "swap", before: "3 rue du Pont", after: "5 rue du Pont", label: null, text: null, code: null, steps: null }],
    },
  ],
  seo: [
    {
      impact: 3, effort: 2, title: "Enrichir la page Menus", why: "Seulement quelques mots.", how: "Ajouter une introduction et les plats phares.",
      blocks: [{ k: "text", before: null, after: null, label: "Introduction proposée", text: "Découvrez la carte de La Trattoria…", code: null, steps: null }],
    },
  ],
  titles: [
    { page: "/", new: "Restaurant italien & pizzeria à Montrichard | La Trattoria", newd: "Restaurant italien à Montrichard : pizzas, pâtes fraîches et cuisine maison, sur place ou à emporter. Terrasse ombragée." },
    { page: "/inconnue/", new: "Page qui n'existe pas", newd: "" },
  ],
  donnees: [
    { label: "La Trattoria", page: "/", code: '{"@context":"https://schema.org","@type":"Restaurant","name":"La Trattoria","telephone":"+33 2 54 00 00 01"}', note: "Adresse à confirmer (3 ou 5 rue du Pont)." },
    { label: "Cassé", page: "/", code: "{pas du json", note: "" },
  ],
  good: [{ title: "Ton chaleureux", detail: "Les textes donnent envie." }],
};
