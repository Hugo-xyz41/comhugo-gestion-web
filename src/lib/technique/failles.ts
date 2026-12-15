import { comparerVersions } from "./alertes";

/**
 * Failles connues des extensions WordPress (source : Wordfence Intelligence, flux v3 « production »).
 * Le flux est un très gros objet JSON { "<id>": { fiche de faille }, … } : il est lu au fil de l'eau, fiche par fiche,
 * et seules les fiches qui concernent une extension installée sur un site sont gardées (mémoire du serveur préservée).
 * Rien n'est deviné : une fiche illisible est ignorée ; une version illisible ne déclenche pas d'alerte.
 */

export const URL_FLUX_WORDFENCE = "https://www.wordfence.com/api/intelligence/v3/vulnerabilities/production";

export type Plage = { de: string; deInclus: boolean; a: string; aInclus: boolean };
export type FailleConnue = {
  id: string;
  slug: string;
  titre: string;
  gravite: number | null;
  niveau: string | null;
  cve: string | null;
  plages: Plage[];
  corrigeeEn: string[];
  lien: string | null;
  publieeLe: string | null;
};

const objet = (v: unknown): Record<string, unknown> | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null);
const texte = (v: unknown, max = 500) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null);

/** Une fiche du flux → les failles qu'elle décrit pour les extensions recherchées (une par extension concernée). */
export function lireFiche(cleId: string, brute: unknown, slugs: Set<string>): FailleConnue[] {
  const f = objet(brute);
  if (!f || f.informational === true) return [];
  const id = texte(f.id, 64) ?? texte(cleId, 64);
  const titre = texte(f.title);
  if (!id || !titre || !Array.isArray(f.software)) return [];
  const cvss = objet(f.cvss);
  const score = typeof cvss?.score === "number" ? cvss.score : typeof cvss?.score === "string" ? Number(cvss.score) : null;
  const references = Array.isArray(f.references) ? f.references.filter((r): r is string => typeof r === "string") : [];
  const lien = references.find((r) => r.startsWith("https://www.wordfence.com/")) ?? references.find((r) => r.startsWith("https://")) ?? null;
  const publiee = texte(f.published, 40)?.match(/^\d{4}-\d{2}-\d{2}/)?.[0] ?? null;
  const resultat: FailleConnue[] = [];
  for (const brut of f.software) {
    const s = objet(brut);
    const slug = texte(s?.slug, 200)?.toLowerCase();
    if (!s || !slug || s.type !== "plugin" || !slugs.has(slug)) continue;
    const plages: Plage[] = [];
    for (const p of Object.values(objet(s.affected_versions) ?? {})) {
      const o = objet(p);
      const de = texte(o?.from_version, 50);
      const a = texte(o?.to_version, 50);
      if (de && a) plages.push({ de, deInclus: o?.from_inclusive !== false, a, aInclus: o?.to_inclusive !== false });
    }
    if (!plages.length) continue;
    resultat.push({
      id,
      slug,
      titre,
      gravite: score !== null && Number.isFinite(score) ? Math.round(score * 10) / 10 : null,
      niveau: texte(cvss?.rating, 20),
      cve: texte(f.cve, 40),
      plages,
      corrigeeEn: Array.isArray(s.patched_versions) ? s.patched_versions.filter((v): v is string => typeof v === "string").slice(0, 10) : [],
      lien: lien?.slice(0, 500) ?? null,
      publieeLe: publiee,
    });
  }
  return resultat;
}

/** La version installée est-elle dans une plage touchée ? (« * » = sans limite ; version illisible = non). */
export function versionTouchee(version: string | null, plages: Plage[]): boolean {
  if (!version || comparerVersions(version, "0") === null) return false;
  return plages.some((p) => {
    const bas = p.de === "*" ? true : (() => {
      const c = comparerVersions(version, p.de);
      return c !== null && (c > 0 || (c === 0 && p.deInclus));
    })();
    const haut = p.a === "*" ? true : (() => {
      const c = comparerVersions(version, p.a);
      return c !== null && (c < 0 || (c === 0 && p.aInclus));
    })();
    return bas && haut;
  });
}

/**
 * Découpe un flux JSON objet { "clé": valeur, … } en couples (clé, texte de la valeur) au fil des morceaux reçus,
 * sans jamais garder le flux entier en mémoire. Renvoie un lecteur à alimenter, puis à terminer.
 */
export function decoupeurFlux(surFiche: (cle: string, texteValeur: string) => void) {
  let profondeur = 0;
  let dansChaine = false;
  let echappe = false;
  let cle = "";
  let lectureCle = false;
  let morceaux: string[] = [];
  let debut = -1;
  return {
    pousser(morceau: string) {
      debut = profondeur >= 2 ? 0 : -1;
      for (let i = 0; i < morceau.length; i++) {
        const c = morceau[i];
        if (dansChaine) {
          if (echappe) echappe = false;
          else if (c === "\\") echappe = true;
          else if (c === '"') {
            dansChaine = false;
            if (lectureCle) lectureCle = false;
            continue;
          }
          if (lectureCle) cle += c;
          continue;
        }
        if (c === '"') {
          dansChaine = true;
          if (profondeur === 1) {
            lectureCle = true;
            cle = "";
          }
          continue;
        }
        if (c === "{" || c === "[") {
          profondeur++;
          if (profondeur === 2) debut = i;
        } else if (c === "}" || c === "]") {
          profondeur--;
          if (profondeur === 1 && debut >= 0) {
            morceaux.push(morceau.slice(debut, i + 1));
            surFiche(cle, morceaux.join(""));
            morceaux = [];
            debut = -1;
          }
        }
      }
      if (profondeur >= 2 && debut >= 0) morceaux.push(morceau.slice(debut));
    },
  };
}
