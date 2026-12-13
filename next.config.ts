import type { NextConfig } from "next";

const enTetesSecurite = [
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
  { key: "X-Robots-Tag", value: "noindex, nofollow" },
];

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
    return [{ source: "/:path*", headers: enTetesSecurite }];
  },
};

export default config;
