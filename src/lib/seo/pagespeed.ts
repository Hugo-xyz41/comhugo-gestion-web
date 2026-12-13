/**
 * Google PageSpeed Insights (API v5, version mobile) : note de performance, mesures de laboratoire,
 * Core Web Vitals des vrais visiteurs (si Google en a assez) et quelques diagnostics.
 * Seules les valeurs renvoyées par Google sont reprises ; ce qui manque reste « non vérifié ».
 * La clé n'est jamais écrite dans les journaux ni dans les messages d'erreur.
 */

export type MesureTerrain = { valeur: number; categorie: "rapide" | "moyen" | "lent" | null };

export type Pagespeed = {
  adresse: string;
  /** Note de performance Google, sur 100. */
  note: number | null;
  labo: { lcpMs: number | null; cls: number | null; tbtMs: number | null; fcpMs: number | null; speedIndexMs: number | null };
  /** Core Web Vitals des vrais visiteurs (28 derniers jours) ; null si Google n'a pas assez de données. */
  terrain: { source: "page" | "site"; lcpMs: MesureTerrain | null; inpMs: MesureTerrain | null; cls: MesureTerrain | null } | null;
  diagnostics: {
    ressourcesBloquantes: { score: number; gainMs: number | null } | null;
    images: { score: number; gainOctets: number | null } | null;
    poidsOctets: number | null;
    viewport: boolean | null;
  };
};

export type ResultatPagespeed = { ok: true; mesures: Pagespeed } | { ok: false; erreur: string };

type Audit = { score?: number | null; numericValue?: number; details?: { overallSavingsMs?: number; overallSavingsBytes?: number } };
type Metrique = { percentile?: number; category?: string };

const nombre = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);
const CATEGORIES: Record<string, MesureTerrain["categorie"]> = { FAST: "rapide", AVERAGE: "moyen", SLOW: "lent" };

/** Extrait les mesures utiles d'une réponse de l'API. */
export function lirePagespeed(donnees: unknown, adresse: string): Pagespeed | null {
  const d = donnees as {
    lighthouseResult?: { categories?: { performance?: { score?: number | null } }; audits?: Record<string, Audit> };
    loadingExperience?: { metrics?: Record<string, Metrique>; origin_fallback?: boolean };
    originLoadingExperience?: { metrics?: Record<string, Metrique> };
  } | null;
  const lh = d?.lighthouseResult;
  if (!lh?.audits) return null;
  const audits = lh.audits;
  const premier = (...ids: string[]) => ids.map((id) => audits[id]).find((a) => a && typeof a.score === "number") ?? null;
  const valeur = (id: string) => nombre(audits[id]?.numericValue);

  const bloquant = premier("render-blocking-insight", "render-blocking-resources");
  const images = premier("image-delivery-insight", "uses-optimized-images", "modern-image-formats");
  const viewport = premier("viewport-insight", "viewport");

  const metriques = d?.loadingExperience?.metrics && Object.keys(d.loadingExperience.metrics).length ? d.loadingExperience.metrics : null;
  const source = metriques ? (d?.loadingExperience?.origin_fallback ? "site" : "page") : null;
  const terrainBrut = metriques ?? (d?.originLoadingExperience?.metrics && Object.keys(d.originLoadingExperience.metrics).length ? d.originLoadingExperience.metrics : null);
  const mesure = (cle: string, diviseur = 1): MesureTerrain | null => {
    const m = terrainBrut?.[cle];
    const p = nombre(m?.percentile);
    return p === null ? null : { valeur: p / diviseur, categorie: CATEGORIES[m?.category ?? ""] ?? null };
  };
  const scorePerf = nombre(lh.categories?.performance?.score);

  return {
    adresse,
    note: scorePerf === null ? null : Math.round(scorePerf * 100),
    labo: {
      lcpMs: valeur("largest-contentful-paint"),
      cls: valeur("cumulative-layout-shift"),
      tbtMs: valeur("total-blocking-time"),
      fcpMs: valeur("first-contentful-paint"),
      speedIndexMs: valeur("speed-index"),
    },
    terrain: terrainBrut
      ? {
          source: source ?? "site",
          lcpMs: mesure("LARGEST_CONTENTFUL_PAINT_MS"),
          inpMs: mesure("INTERACTION_TO_NEXT_PAINT"),
          cls: mesure("CUMULATIVE_LAYOUT_SHIFT_SCORE", 100),
        }
      : null,
    diagnostics: {
      ressourcesBloquantes: bloquant ? { score: bloquant.score!, gainMs: nombre(bloquant.details?.overallSavingsMs) } : null,
      images: images ? { score: images.score!, gainOctets: nombre(images.details?.overallSavingsBytes) } : null,
      poidsOctets: valeur("total-byte-weight"),
      viewport: viewport ? viewport.score === 1 : null,
    },
  };
}

export type OutilPagespeed = (adresse: string, cle: string) => Promise<ResultatPagespeed>;

/** Appel réel de l'API (jusqu'à 90 secondes : Google charge la page dans un vrai navigateur). */
export const pagespeedReel: OutilPagespeed = async (adresse, cle) => {
  const url = new URL("https://www.googleapis.com/pagespeedonline/v5/runPagespeed");
  url.searchParams.set("url", adresse);
  url.searchParams.set("strategy", "mobile");
  url.searchParams.set("category", "performance");
  url.searchParams.set("locale", "fr");
  url.searchParams.set("key", cle);
  try {
    const reponse = await fetch(url, { signal: AbortSignal.timeout(90_000) });
    const donnees = (await reponse.json().catch(() => null)) as { error?: { code?: number; status?: string } } | null;
    if (!reponse.ok) {
      const statut = donnees?.error?.status ?? "";
      if (reponse.status === 429) return { ok: false, erreur: "quota Google dépassé, réessayez plus tard" };
      if (reponse.status === 400 && /API_KEY|INVALID_ARGUMENT/.test(statut) && /key/i.test(JSON.stringify(donnees)))
        return { ok: false, erreur: "clé Google refusée : vérifiez-la" };
      if (reponse.status === 403) return { ok: false, erreur: "clé Google refusée ou API non activée" };
      return { ok: false, erreur: `Google n'a pas pu mesurer la page (erreur ${reponse.status})` };
    }
    const mesures = lirePagespeed(donnees, adresse);
    return mesures ? { ok: true, mesures } : { ok: false, erreur: "réponse de Google incomplète" };
  } catch (erreur) {
    return { ok: false, erreur: (erreur as { name?: string }).name === "TimeoutError" ? "Google n'a pas répondu à temps" : "Google injoignable" };
  }
};
