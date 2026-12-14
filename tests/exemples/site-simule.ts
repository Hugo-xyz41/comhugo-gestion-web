/** Faux site pour tester le robot d'audit SEO sans aucun appel réseau. */
import type { OutilsAudit, Reponse } from "@/lib/seo/robot";

export const ORIGINE = "https://boulangerie-martin.example";

const mots = (n: number, graine = "pain") => Array.from({ length: n }, (_, i) => `${graine}${i % 37}`).join(" ");

const page = (o: { titre?: string; description?: string; corps: string; robots?: string; canonical?: string | null; viewport?: boolean }) => `<!doctype html>
<html lang="fr"><head>
${o.titre !== undefined ? `<title>${o.titre}</title>` : ""}
${o.description ? `<meta name="description" content="${o.description}">` : ""}
${o.robots ? `<meta name="robots" content="${o.robots}">` : ""}
${o.viewport === false ? "" : `<meta name="viewport" content="width=device-width, initial-scale=1">`}
${o.canonical === null ? "" : `<link rel="canonical" href="${o.canonical ?? "./"}">`}
<script>var x = "ne compte pas comme du texte";</script>
</head><body>${o.corps}</body></html>`;

const TEXTE_PAINS = mots(120, "levain");

export const PAGES: Record<string, { statut: number; type?: string; corps?: string; redirection?: string }> = {
  [`${ORIGINE}/robots.txt`]: { statut: 200, type: "text/plain", corps: `User-agent: *\nDisallow: /panier/\n\nSitemap: ${ORIGINE}/sitemap.xml\n` },
  [`${ORIGINE}/sitemap.xml`]: {
    statut: 200,
    type: "application/xml",
    corps: `<?xml version="1.0"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${["/", "/pains/", "/contact/", "/orpheline/", "/panier/"]
      .map((c) => `<url><loc>${ORIGINE}${c}</loc></url>`).join("")}</urlset>`,
  },
  [`${ORIGINE}/`]: {
    statut: 200,
    corps: page({
      titre: "Boulangerie Martin - pains au levain et viennoiseries à Lyon",
      description: "Boulangerie artisanale à Lyon : pains au levain, viennoiseries pur beurre et gâteaux de fête, faits maison chaque matin.",
      canonical: `${ORIGINE}/`,
      corps: `<h1>Boulangerie Martin</h1><h2>Nos pains</h2><p>${mots(350)}</p>
        <img src="/vitrine.jpg"><img src="/logo.png" alt="Logo">
        <a href="/pains/">Pains</a> <a href="/contact/">Contact</a> <a href="/ancienne-page/">Ancienne</a> <a href="/cassee/">Cassée</a>
        <a href="/panier/">Panier</a> <a href="https://facebook.example/martin">Facebook</a> <a href="https://disparu.example/">Partenaire</a>
        <a href="mailto:contact@boulangerie-martin.example">Écrire</a>`,
    }),
  },
  [`${ORIGINE}/pains/`]: { statut: 200, corps: page({ titre: "Nos pains au levain - Boulangerie Martin", canonical: null, corps: `<h2>Pains</h2><h4>Levain</h4><p>${TEXTE_PAINS}</p><a href="/">Accueil</a>` }) },
  [`${ORIGINE}/orpheline/`]: { statut: 200, corps: page({ titre: "Page oubliée de la boulangerie Martin", corps: `<h2>Pains</h2><h4>Levain</h4><p>${TEXTE_PAINS}</p><a href="/">Accueil</a>` }) },
  [`${ORIGINE}/contact/`]: { statut: 200, corps: page({ titre: "Contact - Boulangerie Martin à Lyon", robots: "noindex, follow", corps: `<h1>Contact</h1><p>${mots(40)}</p><a href="/">Accueil</a>` }) },
  [`${ORIGINE}/ancienne-page/`]: { statut: 301, redirection: `${ORIGINE}/pains/` },
  [`${ORIGINE}/panier/`]: { statut: 200, corps: page({ titre: "Panier", corps: "<p>panier</p>" }) },
  ["http://boulangerie-martin.example/"]: { statut: 301, redirection: `${ORIGINE}/` },
  ["https://facebook.example/martin"]: { statut: 200 },
  ["https://disparu.example/"]: { statut: 404 },
};

/** Outils simulés : réponses du tableau ci-dessus (404 sinon), pauses et adresses lues enregistrées. */
export function outilsSimules(pages = PAGES, options: { injoignable?: boolean } = {}) {
  const lues: string[] = [];
  const pauses: number[] = [];
  const outils: OutilsAudit = {
    async lire(adresse, opt = {}): Promise<Reponse> {
      lues.push(adresse);
      if (options.injoignable) return { ok: false, adresse, erreur: "adresse introuvable", duree: 5 };
      const p = pages[adresse] ?? { statut: 404, type: "text/html", corps: "<html><body>Introuvable</body></html>" };
      const corps = opt.corps && !opt.tete && p.statut < 300 ? (p.corps ?? "") : null;
      return {
        ok: true, adresse, statut: p.statut, redirection: p.redirection ?? null, type: p.type ?? "text/html; charset=utf-8",
        corps, octets: corps?.length ?? 0, duree: adresse.endsWith("/pains/") ? 1200 : 150, robotsTag: null,
      };
    },
    async attendre(ms) {
      pauses.push(ms);
    },
  };
  return { outils, lues, pauses };
}

/** Réponse de PageSpeed Insights réduite aux champs utilisés (forme de l'API v5). */
export const REPONSE_PAGESPEED = {
  lighthouseResult: {
    categories: { performance: { score: 0.62 } },
    audits: {
      "largest-contentful-paint": { score: 0.4, numericValue: 3400 },
      "cumulative-layout-shift": { score: 1, numericValue: 0.02 },
      "total-blocking-time": { score: 0.7, numericValue: 310 },
      "first-contentful-paint": { score: 0.8, numericValue: 1900 },
      "speed-index": { score: 0.7, numericValue: 4100 },
      "render-blocking-resources": { score: 0.3, details: { overallSavingsMs: 850 } },
      "uses-optimized-images": { score: 0.5, details: { overallSavingsBytes: 420000 } },
      "total-byte-weight": { score: 0.6, numericValue: 2_800_000 },
      viewport: { score: 1 },
    },
  },
  loadingExperience: {
    origin_fallback: true,
    metrics: {
      LARGEST_CONTENTFUL_PAINT_MS: { percentile: 2900, category: "AVERAGE" },
      INTERACTION_TO_NEXT_PAINT: { percentile: 180, category: "FAST" },
      CUMULATIVE_LAYOUT_SHIFT_SCORE: { percentile: 5, category: "FAST" },
    },
  },
};
