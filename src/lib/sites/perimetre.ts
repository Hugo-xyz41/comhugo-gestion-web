/**
 * Dans un multisite en sous-dossiers (exemple.fr, exemple.fr/paris, exemple.fr/lyon), tous les sites partagent le même domaine :
 * il faut savoir à quel site appartient une adresse pour ne pas mélanger leurs audits SEO ni leurs chiffres Google.
 */

/** `membre` : site rattaché à un site principal (faux pour le site principal). */
export type PerimetreSite = { site: string; membre: boolean; autres: string[] };

/** Hôte sans « www. » et chemin sans « / » final ; null si l'adresse est illisible. */
function cle(adresse: string): string | null {
  try {
    const u = new URL(adresse);
    return `${u.host.toLowerCase().replace(/^www\./, "")}${u.pathname.replace(/\/+$/, "")}`;
  } catch {
    return null;
  }
}

const contient = (site: string, adresse: string) => adresse === site || adresse.startsWith(`${site}/`);

/** L'adresse appartient-elle à ce site, et non à un autre site du réseau ? Le site au chemin le plus long l'emporte. */
export function dansPerimetre(adresse: string, p: PerimetreSite): boolean {
  const a = cle(adresse);
  const site = cle(p.site);
  if (a === null || site === null || !contient(site, a)) return false;
  return !p.autres.some((x) => {
    const autre = cle(x);
    return autre !== null && autre.length > site.length && contient(autre, a);
  });
}

const echapper = (t: string) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const motif = (cles: string[]) => `^https?://(www\\.)?(${cles.map(echapper).join("|")})([/?#]|$)`;

export type FiltrePages = { dimension: "page"; operator: "includingRegex" | "excludingRegex"; expression: string };

/**
 * Filtres Search Console : une propriété peut couvrir tout le réseau (domaine entier). Un site rattaché ne garde que ses pages ;
 * le site principal garde tout sauf celles des autres sites.
 */
export function filtresPages(p: PerimetreSite | null): FiltrePages[] {
  const site = p && cle(p.site);
  if (!p || !site) return [];
  const autres = p.autres.map(cle).filter((x): x is string => x !== null);
  const exclus = p.membre ? autres.filter((x) => x !== site && contient(site, x)) : autres.filter((x) => !contient(x, site));
  return [
    ...(p.membre ? [{ dimension: "page" as const, operator: "includingRegex" as const, expression: motif([site]) }] : []),
    ...(exclus.length ? [{ dimension: "page" as const, operator: "excludingRegex" as const, expression: motif(exclus) }] : []),
  ];
}
