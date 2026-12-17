/** Faux site de restaurant (fautes, coordonnées incohérentes, traceur, image lourde) pour tester le rapport complet sans réseau. */
import type { OutilOrthographe } from "@/lib/audit/orthographe";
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
<footer><p>La Trattoria · 5 rue du Pont 41400 Montrichard · 02 54 00 00 01</p><p>© 2021 La Trattoria</p>
<a href="/mentions-legales/">Mentions légales</a> <a href="https://www.facebook.com/">Facebook</a> <a href="https://www.instagram.com/latrattoria41">Instagram</a></footer></body></html>`;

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
       <a href="https://maps.app.goo.gl/autre-etablissement">Itinéraire</a> <a href="/carte-12-11-2026.pdf">Carte PDF</a>
       <a href="tel:+33254000002">02 54 00 00 01</a> <a href="https://staging.trattoria-test.example/menus/">Nos menus</a>`,
      `<script type="application/ld+json">{"@context":"https://schema.org","@type":"Organization","name":"La Trattoria"}</script>`,
    ),
  },
  [`${ORIGINE_RESTO}/menus/`]: {
    statut: 200,
    corps: page("Menus - La Trattoria", `<h1>Nos menus</h1><p>Pizzas, pâtes fraîches. Adresse : 3 rue du Pont 41400 Montrichard.</p><p>Lorem ipsum dolor sit amet.</p><a href="/">Accueil</a> <a href="https://maps.google.com/?q=trattoria">Plan</a>`),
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

/** Correcteur simulé : signale les fautes connues du faux site, aux positions réelles dans le texte envoyé. */
export function correcteurSimule(envois: string[] = []): OutilOrthographe {
  const connues: { mot: string; propositions: string[]; type: string }[] = [
    { mot: "irreprochable", propositions: ["irréprochable"], type: "misspelling" },
    { mot: "fait maison", propositions: ["faite maison"], type: "grammar" },
    { mot: "Trattoria", propositions: ["Trattorias"], type: "misspelling" }, // nom propre : doit être ignoré
    { mot: "Découvrez", propositions: ["Découvrez"], type: "typographical" }, // typographie : ignorée
  ];
  return async (texte) => {
    envois.push(texte);
    return { ok: true, fautes: connues.flatMap((c) => (texte.includes(c.mot) ? [{ offset: texte.indexOf(c.mot), longueur: c.mot.length, propositions: c.propositions, message: "", type: c.type }] : [])) };
  };
}
