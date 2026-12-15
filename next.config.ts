import type { NextConfig } from "next";

const enTetesSecurite = [
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
  { key: "X-Robots-Tag", value: "noindex, nofollow" },
];

/**
 * Politique de contenu (CSP) : seuls les scripts de l'application s'exécutent, aucun site ne peut l'afficher dans un cadre,
 * aucun plugin, aucune balise <base> détournée. Les aperçus d'e-mails (cadres isolés) gardent leurs polices Google et leurs images https.
 * Next.js insère de petits scripts dans la page : 'unsafe-inline' reste donc nécessaire pour les scripts (sans nonce).
 */
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${process.env.NODE_ENV === "development" ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' data: https://fonts.gstatic.com",
  "img-src 'self' data: blob: https:",
  "connect-src 'self' data: blob:",
  "frame-src 'self' blob: data:",
  "worker-src 'self' blob:",
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "object-src 'none'",
  "upgrade-insecure-requests",
].join("; ");

const config: NextConfig = {
  output: "standalone",
  poweredByHeader: false,
  // Génération des rapports PDF (étape 6) : bibliothèque chargée telle quelle par Node, sans passer par l'empaquetage.
  serverExternalPackages: ["@react-pdf/renderer"],
  // Les polices standard du PDF sont chargées à la demande : on les embarque explicitement dans la version compilée.
  outputFileTracingIncludes: { "/**/*": ["./node_modules/pdfkit/js/standard-fonts/**/*"] },
  // Les lunes o2switch limitent le nombre de processus et de fils d'exécution :
  // la compilation doit se faire sur un seul processeur.
  // Devis signés en PDF (10 Mo au maximum, contrôlé ensuite côté serveur).
  experimental: { cpus: 1, workerThreads: false, serverActions: { bodySizeLimit: "11mb" } },
  async headers() {
    return [
      { source: "/:path*", headers: enTetesSecurite },
      // Pages de l'application (les fichiers PDF et logos servis à part gardent leur propre politique « sandbox »).
      { source: "/", headers: [{ key: "Content-Security-Policy", value: csp }] },
      { source: "/:chemin((?!fichiers/|logos/|rapports/.+/pdf|seo/.+/pdf|sites/.+/rapport-maintenance).*)", headers: [{ key: "Content-Security-Policy", value: csp }] },
    ];
  },
};

export default config;
