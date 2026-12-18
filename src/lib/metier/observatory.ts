import { journaliser } from "@/lib/auth/commun";
import { executer, lignes, type Requetable } from "@/lib/db";
import { hoteDe, observatoryReel, type OutilObservatory, type PointObservatory } from "@/lib/securite/observatory";
import { adresseEssai } from "@/lib/surveillance/lecture";
import { echec, estUuid, type Auteur, type ResultatMetier } from "./validation";

/** Note de sécurité Mozilla Observatory de chaque site : analysée chaque semaine par les tâches planifiées, ou à la demande. */

export const JOURS_ENTRE_ANALYSES = 7;
/** Sites analysés par passage des tâches (toutes les 15 minutes) : le service gratuit n'est pas sollicité d'un coup. */
const PAR_PASSAGE = 4;

export type Observatory = {
  note: string | null;
  score: number | null;
  reussis: number | null;
  rates: number | null;
  total: number | null;
  points: PointObservatory[];
  erreur: string | null;
  analyseLe: Date | null;
  demandeLe: Date;
};

type Ligne = {
  grade: string | null; score: number | null; tests_passed: number | null; tests_failed: number | null; tests_quantity: number | null;
  failed: unknown; error: string | null; scanned_at: Date | null; checked_at: Date;
};

const json = (v: unknown): PointObservatory[] => (v == null ? [] : ((typeof v === "string" ? JSON.parse(v) : v) as PointObservatory[]));

export async function lireObservatory(base: Requetable, siteId: string): Promise<Observatory | null> {
  if (!estUuid(siteId)) return null;
  const [l] = await lignes<Ligne>(base, "SELECT * FROM site_observatory WHERE site_id = ?", [siteId]);
  if (!l) return null;
  return {
    note: l.grade, score: l.score, reussis: l.tests_passed, rates: l.tests_failed, total: l.tests_quantity,
    points: json(l.failed), erreur: l.error, analyseLe: l.scanned_at, demandeLe: l.checked_at,
  };
}

/**
 * Analyse un site et garde le résultat. Un échec garde la note précédente et note l'erreur.
 * Les adresses d'essai (.example, .test…) ne sont jamais envoyées à Mozilla.
 */
export async function analyserObservatory(base: Requetable, siteId: string, outil: OutilObservatory = observatoryReel): Promise<ResultatMetier<{ note: string }>> {
  if (!estUuid(siteId)) return echec("Site introuvable.");
  const [site] = await lignes<{ url: string }>(base, "SELECT url FROM sites WHERE id = ?", [siteId]);
  if (!site) return echec("Site introuvable.");
  const hote = hoteDe(site.url);
  if (!hote || adresseEssai(site.url)) return echec("Adresse d'essai : rien à analyser.");
  const r = await outil(hote);
  if (!r.ok) {
    await executer(
      base,
      `INSERT INTO site_observatory (site_id, error, checked_at) VALUES (?, ?, UTC_TIMESTAMP(3))
       ON DUPLICATE KEY UPDATE error = VALUES(error), checked_at = VALUES(checked_at)`,
      [siteId, r.erreur.slice(0, 300)],
    );
    return echec(r.erreur);
  }
  const x = r.resultat;
  await executer(
    base,
    `INSERT INTO site_observatory (site_id, grade, score, tests_passed, tests_failed, tests_quantity, failed, error, scanned_at, checked_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, NULL, ?, UTC_TIMESTAMP(3))
     ON DUPLICATE KEY UPDATE grade = VALUES(grade), score = VALUES(score), tests_passed = VALUES(tests_passed), tests_failed = VALUES(tests_failed),
       tests_quantity = VALUES(tests_quantity), failed = VALUES(failed), error = NULL, scanned_at = VALUES(scanned_at), checked_at = VALUES(checked_at)`,
    [siteId, x.note, x.score, x.reussis, x.rates, x.total, JSON.stringify(x.points), x.analyseLe],
  );
  return { ok: true, note: x.note };
}

/** Bouton « Analyser maintenant » de la fiche du site. */
export async function analyserObservatoryManuel(base: Requetable, siteId: string, auteur: Auteur, outil?: OutilObservatory) {
  const r = await analyserObservatory(base, siteId, outil);
  if (r.ok) await journaliser(base, { ...auteur, action: "observatory_analyse", entite: { type: "site", id: siteId }, details: { note: r.note } });
  return r;
}

/** Tâches planifiées : les sites actifs jamais analysés ou analysés il y a plus de 7 jours, quelques-uns par passage. */
export async function lancerObservatory(base: Requetable, outil: OutilObservatory = observatoryReel): Promise<number> {
  const sites = await lignes<{ id: string; url: string }>(
    base,
    `SELECT s.id, s.url FROM sites s JOIN clients c ON c.id = s.client_id LEFT JOIN site_observatory o ON o.site_id = s.id
      WHERE s.archived_at IS NULL AND c.archived_at IS NULL AND (o.checked_at IS NULL OR o.checked_at < UTC_TIMESTAMP(3) - INTERVAL ? DAY)
      ORDER BY o.checked_at IS NOT NULL, o.checked_at LIMIT 50`,
    [JOURS_ENTRE_ANALYSES],
  );
  let faits = 0;
  for (const s of sites.filter((x) => !adresseEssai(x.url)).slice(0, PAR_PASSAGE)) {
    await analyserObservatory(base, s.id, outil);
    faits++;
  }
  return faits;
}
