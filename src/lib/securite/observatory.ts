import { z } from "zod";

/**
 * Mozilla Observatory (developer.mozilla.org/observatory) : service public et gratuit, sans compte ni clé, qui note de A+ à F
 * la configuration de sécurité d'un site (en-têtes HTTP, HTTPS, cookies). Seul le nom du site lui est envoyé.
 * Une analyse récente (moins d'une minute) est resservie telle quelle par Mozilla.
 */

const API = "https://observatory-api.mdn.mozilla.net/api/v2";
const DELAI_MS = 60_000;

/** `resultat` : motif précis donné par Mozilla (ex. « hsts-not-implemented ») ; absent des analyses faites avant le 22/12/2026. */
export type PointObservatory = { cle: string; malus: number; resultat?: string };
export type ResultatObservatory = {
  note: string;
  score: number;
  reussis: number;
  rates: number;
  total: number;
  points: PointObservatory[];
  analyseLe: Date;
};
export type OutilObservatory = (hote: string) => Promise<{ ok: true; resultat: ResultatObservatory } | { ok: false; erreur: string }>;

const schemaScan = z.object({
  error: z.string().nullable().optional(),
  grade: z.string().max(3).nullable(),
  score: z.number().nullable(),
  scanned_at: z.string(),
  tests_failed: z.number().nullable(),
  tests_passed: z.number().nullable(),
  tests_quantity: z.number().nullable(),
});
const schemaTests = z.object({
  tests: z.record(z.object({ pass: z.boolean().nullable(), score_modifier: z.number().nullable().optional(), result: z.string().nullable().optional() })).default({}),
});

/** Points contrôlés, expliqués simplement (pour Hugo et pour le client), avec ce qu'il faut faire. */
export const POINTS: Record<string, { libelle: string; conseil: string }> = {
  "content-security-policy": { libelle: "Politique de sécurité du contenu (CSP)", conseil: "Indiquer au navigateur quels scripts et contenus sont autorisés : protège contre l'injection de code malveillant." },
  cookies: { libelle: "Cookies sécurisés", conseil: "Marquer les cookies « Secure », « HttpOnly » et « SameSite » pour qu'ils ne puissent pas être volés." },
  "cross-origin-resource-sharing": { libelle: "Partage entre sites (CORS)", conseil: "Ne pas ouvrir les contenus du site à n'importe quel autre site." },
  redirection: { libelle: "Redirection vers HTTPS", conseil: "Rediriger automatiquement toute visite en http:// vers la version sécurisée https://." },
  "referrer-policy": { libelle: "Confidentialité des liens (Referrer-Policy)", conseil: "Limiter les informations transmises aux autres sites quand un visiteur clique sur un lien." },
  "strict-transport-security": { libelle: "HTTPS imposé (HSTS)", conseil: "Demander au navigateur de toujours utiliser https:// pour ce site, même si l'adresse est tapée sans." },
  "subresource-integrity": { libelle: "Intégrité des scripts externes (SRI)", conseil: "Vérifier que les scripts chargés depuis d'autres serveurs n'ont pas été modifiés." },
  "x-content-type-options": { libelle: "Protection contre le détournement de fichiers", conseil: "Empêcher le navigateur de deviner le type d'un fichier (en-tête X-Content-Type-Options)." },
  "x-frame-options": { libelle: "Protection contre l'affichage piégé (clickjacking)", conseil: "Empêcher un autre site d'afficher ce site dans un cadre pour piéger les clics des visiteurs." },
  "cross-origin-resource-policy": { libelle: "Ressources réservées au site (CORP)", conseil: "Empêcher d'autres sites d'utiliser directement les fichiers du site." },
  "cross-origin-opener-policy": { libelle: "Isolement des fenêtres (COOP)", conseil: "Isoler le site des fenêtres ouvertes par d'autres sites." },
  "cross-origin-embedder-policy": { libelle: "Isolement des contenus intégrés (COEP)", conseil: "N'intégrer que des contenus qui l'autorisent explicitement." },
};
export const libellePoint = (cle: string) => POINTS[cle]?.libelle ?? cle;

/** Couleur d'une note : A verte, B et C orange, D à F rouge. */
export const niveauNote = (note: string | null): "bon" | "moyen" | "mauvais" | null =>
  !note ? null : note.startsWith("A") ? "bon" : /^[BC]/.test(note) ? "moyen" : "mauvais";

export function hoteDe(adresse: string): string | null {
  try {
    return new URL(adresse).hostname.toLowerCase() || null;
  } catch {
    return null;
  }
}

async function appel(url: string, methode: "GET" | "POST"): Promise<unknown> {
  const r = await fetch(url, { method: methode, signal: AbortSignal.timeout(DELAI_MS), headers: { Accept: "application/json" } });
  if (!r.ok) throw new Error(`Mozilla Observatory a répondu ${r.status}`);
  return r.json();
}

/** Analyse réelle : lancement (ou analyse récente resservie), puis détail des points contrôlés. */
export const observatoryReel: OutilObservatory = async (hote) => {
  try {
    const scan = schemaScan.parse(await appel(`${API}/scan?host=${encodeURIComponent(hote)}`, "POST"));
    if (scan.error || !scan.grade || scan.score === null) return { ok: false, erreur: scan.error ? `Analyse impossible : ${scan.error}` : "Analyse impossible." };
    let points: PointObservatory[] = [];
    try {
      const { tests } = schemaTests.parse(await appel(`${API}/analyze?host=${encodeURIComponent(hote)}`, "GET"));
      points = Object.entries(tests).filter(([, t]) => t.pass === false).map(([cle, t]) => ({ cle, malus: t.score_modifier ?? 0, ...(t.result ? { resultat: t.result } : {}) })).sort((a, b) => a.malus - b.malus);
    } catch {
      // Détail indisponible : la note reste valable.
    }
    return {
      ok: true,
      resultat: { note: scan.grade, score: scan.score, reussis: scan.tests_passed ?? 0, rates: scan.tests_failed ?? 0, total: scan.tests_quantity ?? 0, points, analyseLe: new Date(scan.scanned_at) },
    };
  } catch (e) {
    return { ok: false, erreur: e instanceof Error && e.name === "TimeoutError" ? "Mozilla Observatory n'a pas répondu à temps." : `Service injoignable (${e instanceof Error ? e.message : "erreur"}).` };
  }
};
