/**
 * Lecture du fichier robots.txt d'un site : règles qui s'appliquent au robot d'audit, plans du site (sitemaps) déclarés.
 * Le robot d'audit respecte ces règles : une page interdite n'est jamais lue.
 */

export const NOM_ROBOT = "ComHugoAuditSEO";
export const AGENT_ROBOT = `Mozilla/5.0 (compatible; ${NOM_ROBOT}/1.0; audit SEO réalisé par Com'Hugo)`;

type Regle = { autorise: boolean; motif: string };

export type Robots = {
  /** Règles retenues pour le robot (groupe à son nom, sinon groupe « * »). */
  regles: Regle[];
  sitemaps: string[];
  /** Délai demandé entre deux requêtes (Crawl-delay), en secondes. */
  delai: number | null;
};

export function lireRobots(texte: string, origine: string): Robots {
  const groupes: { agents: string[]; regles: Regle[]; delai: number | null }[] = [];
  const sitemaps: string[] = [];
  let courant: (typeof groupes)[number] | null = null;
  let dernierEtaitAgent = false;
  for (const brute of texte.split(/\r?\n/)) {
    const ligne = brute.replace(/#.*$/, "").trim();
    const separateur = ligne.indexOf(":");
    if (separateur < 1) continue;
    const champ = ligne.slice(0, separateur).trim().toLowerCase();
    const valeur = ligne.slice(separateur + 1).trim();
    if (champ === "sitemap") {
      try {
        sitemaps.push(new URL(valeur, origine).href);
      } catch {
        /* adresse illisible : ignorée */
      }
      continue;
    }
    if (champ === "user-agent") {
      if (!courant || !dernierEtaitAgent) {
        courant = { agents: [], regles: [], delai: null };
        groupes.push(courant);
      }
      courant.agents.push(valeur.toLowerCase());
      dernierEtaitAgent = true;
      continue;
    }
    dernierEtaitAgent = false;
    if (!courant) continue;
    if (champ === "disallow" || champ === "allow") {
      if (champ === "disallow" && valeur === "") continue; // « Disallow: » vide = tout est permis
      courant.regles.push({ autorise: champ === "allow", motif: valeur });
    } else if (champ === "crawl-delay") {
      const n = Number(valeur);
      if (Number.isFinite(n) && n >= 0) courant.delai = n;
    }
  }
  const nom = NOM_ROBOT.toLowerCase();
  const groupe =
    groupes.find((g) => g.agents.some((a) => a !== "*" && nom.includes(a))) ?? groupes.find((g) => g.agents.includes("*")) ?? null;
  return { regles: groupe?.regles ?? [], sitemaps: [...new Set(sitemaps)], delai: groupe?.delai ?? null };
}

/** Motif robots.txt (avec * et $) → expression régulière sur le chemin + requête. */
function correspond(motif: string, chemin: string): number {
  const fin = motif.endsWith("$");
  const corps = (fin ? motif.slice(0, -1) : motif).split("*").map((m) => m.replace(/[.+?^${}()|[\]\\]/g, "\\$&")).join(".*");
  return new RegExp(`^${corps}${fin ? "$" : ""}`).test(chemin) ? motif.length : -1;
}

/** La règle la plus longue qui correspond l'emporte ; à égalité, « Allow » l'emporte. */
export function cheminAutorise(robots: Robots, chemin: string): boolean {
  let meilleure = -1;
  let autorise = true;
  for (const r of robots.regles) {
    const longueur = correspond(r.motif, chemin);
    if (longueur > meilleure || (longueur === meilleure && longueur >= 0 && r.autorise)) {
      meilleure = longueur;
      autorise = r.autorise;
    }
  }
  return autorise;
}
