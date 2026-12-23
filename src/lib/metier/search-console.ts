import type { Pool } from "mysql2/promise";
import { journaliser } from "@/lib/auth/commun";
import { executer, lignes, type Requetable } from "@/lib/db";
import type { Appel } from "@/lib/google/compte-service";
import { lireCompteService, type CompteService } from "@/lib/google/compte-service";
import { alertesSitemaps, choisirPropriete, SearchConsole, type AlerteSitemap, type DonneesSearchConsole, type Propriete } from "@/lib/google/search-console";
import { chiffrer, dechiffrer } from "@/lib/securite/chiffrement";
import { adresseEssai } from "@/lib/surveillance/lecture";
import { aujourdhuiParis } from "./dates";
import { heureParis } from "./rappels";
import { perimetreDuSite } from "./reseau";
import { echec, estUuid, type Auteur, type ResultatMetier } from "./validation";

/**
 * Liaison Google Search Console par compte de service (lecture seule).
 * Chaque jour (à partir de 6 h) et à la demande : pour chaque site actif, propriété correspondante, recherches sur 28 jours
 * comparées aux 28 précédents, 10 principales requêtes et pages, sitemaps. N'envoie aucun e-mail.
 */

const CLE = "searchconsole.compte";
const VERROU = "comhugo_search_console";
export const HEURE_SEARCH_CONSOLE = 6;

export type OptionsSearchConsole = { appel?: Appel; maintenant?: Date };

// ── Fichier de clé (chiffré, jamais réaffiché) ──────────────────────────────

async function lireCompte(base: Requetable): Promise<CompteService | null> {
  const [l] = await lignes<{ value: string }>(base, "SELECT value FROM app_settings WHERE setting_key = ?", [CLE]);
  if (!l) return null;
  try {
    const r = lireCompteService(dechiffrer(l.value));
    return r.ok ? r.compte : null;
  } catch {
    return null;
  }
}

export async function etatSearchConsole(base: Requetable): Promise<{ configuree: boolean; email: string | null; modifieeLe: Date | null }> {
  const [l] = await lignes<{ updated_at: Date }>(base, "SELECT updated_at FROM app_settings WHERE setting_key = ?", [CLE]);
  const compte = l ? await lireCompte(base) : null;
  return { configuree: Boolean(compte), email: compte?.email ?? null, modifieeLe: l?.updated_at ?? null };
}

/** Enregistre le fichier de clé après avoir vérifié qu'il est lisible et que Google l'accepte. */
export async function enregistrerCompteSearchConsole(
  base: Requetable,
  texte: unknown,
  auteur: Auteur,
  options: OptionsSearchConsole = {},
): Promise<ResultatMetier<{ email: string; proprietes: number }>> {
  const saisie = String(texte ?? "");
  if (saisie.length > 20_000) return echec("Certains champs sont à corriger.", { cle: "Fichier trop long : collez uniquement le fichier de clé JSON." });
  const lu = lireCompteService(saisie);
  if (!lu.ok) return echec("Certains champs sont à corriger.", { cle: lu.erreur });
  const essai = await new SearchConsole(lu.compte, options.appel).proprietes();
  if (!essai.ok) return echec("Certains champs sont à corriger.", { cle: essai.erreur });
  await executer(
    base,
    `INSERT INTO app_settings (setting_key, value, updated_by, updated_at) VALUES (?, ?, ?, UTC_TIMESTAMP(3))
     ON DUPLICATE KEY UPDATE value = VALUES(value), updated_by = VALUES(updated_by), updated_at = VALUES(updated_at)`,
    [CLE, chiffrer(saisie.trim()), auteur.userId],
  );
  await journaliser(base, { ...auteur, action: "search_console_reliee", entite: { type: "reglages", id: "search_console" }, details: { compte: lu.compte.email, proprietes: essai.proprietes.length } });
  return { ok: true, email: lu.compte.email, proprietes: essai.proprietes.length };
}

export async function retirerCompteSearchConsole(base: Requetable, auteur: Auteur): Promise<ResultatMetier> {
  const r = await executer(base, "DELETE FROM app_settings WHERE setting_key = ?", [CLE]);
  if (r.affectedRows) {
    await executer(base, "DELETE FROM search_console_sites");
    await journaliser(base, { ...auteur, action: "search_console_retiree", entite: { type: "reglages", id: "search_console" } });
  }
  return { ok: true };
}

// ── Actualisation ───────────────────────────────────────────────────────────

export type BilanSearchConsole = { sites: number; avecDonnees: number; sansPropriete: number; erreurs: number };
export type ResultatActualisation = { lance: true; bilan: BilanSearchConsole } | { lance: false; raison: string };

async function enregistrer(base: Requetable, siteId: string, propriete: string | null, donnees: DonneesSearchConsole | null, erreur: string | null) {
  await executer(
    base,
    `INSERT INTO search_console_sites (site_id, property, data, error, fetched_at) VALUES (?, ?, ?, ?, UTC_TIMESTAMP(3))
     ON DUPLICATE KEY UPDATE property = VALUES(property), data = VALUES(data), error = VALUES(error), fetched_at = VALUES(fetched_at)`,
    [siteId, propriete, donnees ? JSON.stringify(donnees) : null, erreur?.slice(0, 500) ?? null],
  );
}

/** Actualise tous les sites actifs (ou un seul). Tâche planifiée : une fois par jour, à partir de 6 h. */
export async function actualiserSearchConsole(
  base: Pool,
  options: OptionsSearchConsole & { declenchement: "planifie" | "manuel"; siteId?: string } = { declenchement: "planifie" },
): Promise<ResultatActualisation> {
  const maintenant = options.maintenant ?? new Date();
  const jour = aujourdhuiParis(maintenant);
  const compte = await lireCompte(base);
  if (!compte) return { lance: false, raison: "Search Console non reliée" };
  if (options.declenchement === "planifie") {
    if (heureParis(maintenant) < HEURE_SEARCH_CONSOLE) return { lance: false, raison: `avant ${HEURE_SEARCH_CONSOLE} h` };
    const [deja] = await lignes<{ id: number }>(base, "SELECT id FROM job_runs WHERE job = 'search_console' AND trigger_kind = 'planifie' AND run_date = ? AND status IN ('reussi', 'en_cours') LIMIT 1", [jour]);
    if (deja) return { lance: false, raison: "déjà fait aujourd'hui" };
  }
  const connexion = await base.getConnection();
  try {
    const [v] = await lignes<{ ok: number | null }>(connexion, "SELECT GET_LOCK(CONCAT(DATABASE(), ':', ?), 0) AS ok", [VERROU]);
    if (Number(v?.ok) !== 1) return { lance: false, raison: "actualisation déjà en cours" };
    try {
      const execution = await executer(base, "INSERT INTO job_runs (job, trigger_kind, run_date, status, started_at) VALUES ('search_console', ?, ?, 'en_cours', UTC_TIMESTAMP(3))", [options.declenchement, jour]);
      const bilan: BilanSearchConsole = { sites: 0, avecDonnees: 0, sansPropriete: 0, erreurs: 0 };
      try {
        const client = new SearchConsole(compte, options.appel);
        const liste = await client.proprietes();
        const sites = (await lignes<{ id: string; url: string }>(
          base,
          `SELECT s.id, s.url FROM sites s JOIN clients c ON c.id = s.client_id
            WHERE s.archived_at IS NULL AND c.archived_at IS NULL ${options.siteId ? "AND s.id = ?" : ""}`,
          options.siteId ? [options.siteId] : [],
        )).filter((s) => !adresseEssai(s.url));
        for (const s of sites) {
          bilan.sites++;
          if (!liste.ok) {
            bilan.erreurs++;
            await enregistrer(base, s.id, null, null, liste.erreur);
            continue;
          }
          const propriete = choisirPropriete(s.url, liste.proprietes);
          if (!propriete) {
            bilan.sansPropriete++;
            await enregistrer(base, s.id, null, null, "Aucune propriété Search Console accessible pour ce site : ajoutez le compte de service comme utilisateur de la propriété.");
            continue;
          }
          const r = await client.donnees(propriete.adresse, jour, await perimetreDuSite(base, s.id));
          if (r.ok) bilan.avecDonnees++;
          else bilan.erreurs++;
          await enregistrer(base, s.id, propriete.adresse, r.ok ? r.donnees : null, r.ok ? null : r.erreur);
        }
        await executer(base, "UPDATE job_runs SET status = 'reussi', details = ?, finished_at = UTC_TIMESTAMP(3) WHERE id = ?", [JSON.stringify(bilan), execution.insertId]);
        return { lance: true, bilan };
      } catch (erreur) {
        await executer(base, "UPDATE job_runs SET status = 'echec', details = ?, finished_at = UTC_TIMESTAMP(3) WHERE id = ?", [
          JSON.stringify({ erreur: String((erreur as Error).message ?? erreur).slice(0, 500) }), execution.insertId,
        ]);
        throw erreur;
      }
    } finally {
      await lignes(connexion, "SELECT RELEASE_LOCK(CONCAT(DATABASE(), ':', ?))", [VERROU]);
    }
  } finally {
    connexion.release();
  }
}

/** Propriétés accessibles et site associé (page de réglage). */
export async function proprietesAccessibles(base: Requetable, options: OptionsSearchConsole = {}): Promise<{ ok: true; proprietes: (Propriete & { sites: string[] })[] } | { ok: false; erreur: string }> {
  const compte = await lireCompte(base);
  if (!compte) return { ok: false, erreur: "Search Console non reliée." };
  const r = await new SearchConsole(compte, options.appel).proprietes();
  if (!r.ok) return r;
  const sites = await lignes<{ name: string; url: string }>(
    base,
    "SELECT s.name, s.url FROM sites s JOIN clients c ON c.id = s.client_id WHERE s.archived_at IS NULL AND c.archived_at IS NULL ORDER BY s.name",
  );
  return {
    ok: true,
    proprietes: r.proprietes.map((p) => ({ ...p, sites: sites.filter((s) => choisirPropriete(s.url, r.proprietes)?.adresse === p.adresse).map((s) => s.name) })),
  };
}

// ── Lecture ─────────────────────────────────────────────────────────────────

export type SearchConsoleSite = { propriete: string | null; donnees: DonneesSearchConsole | null; erreur: string | null; actualiseLe: Date; alertes: AlerteSitemap[] };

const versDonnees = (v: string | DonneesSearchConsole | null): DonneesSearchConsole | null => (v === null ? null : typeof v === "string" ? (JSON.parse(v) as DonneesSearchConsole) : v);

export async function searchConsoleDuSite(base: Requetable, siteId: string): Promise<SearchConsoleSite | null> {
  if (!estUuid(siteId)) return null;
  const [l] = await lignes<{ property: string | null; data: string | DonneesSearchConsole | null; error: string | null; fetched_at: Date }>(
    base,
    "SELECT property, data, error, fetched_at FROM search_console_sites WHERE site_id = ?",
    [siteId],
  );
  if (!l) return null;
  const donnees = versDonnees(l.data);
  return { propriete: l.property, donnees, erreur: l.error, actualiseLe: l.fetched_at, alertes: donnees ? alertesSitemaps(donnees.sitemaps) : [] };
}

/** Alertes de sitemaps de tous les sites (pour les interventions techniques). */
export async function alertesSitemapsParSite(base: Requetable): Promise<Map<string, AlerteSitemap[]>> {
  const resultat = await lignes<{ site_id: string; data: string | DonneesSearchConsole | null }>(base, "SELECT site_id, data FROM search_console_sites WHERE data IS NOT NULL");
  return new Map(resultat.map((l) => [l.site_id, alertesSitemaps(versDonnees(l.data)?.sitemaps ?? [])]));
}

/** État de la liaison pour chaque site actif (page Audits SEO). */
export async function listerSearchConsole(base: Requetable): Promise<{ siteId: string; siteNom: string; propriete: string | null; erreur: string | null; clics: number | null; actualiseLe: Date | null }[]> {
  const resultat = await lignes<{ id: string; name: string; url: string; property: string | null; error: string | null; data: string | DonneesSearchConsole | null; fetched_at: Date | null }>(
    base,
    `SELECT s.id, s.name, s.url, g.property, g.error, g.data, g.fetched_at FROM sites s JOIN clients c ON c.id = s.client_id
       LEFT JOIN search_console_sites g ON g.site_id = s.id
      WHERE s.archived_at IS NULL AND c.archived_at IS NULL ORDER BY s.name`,
  );
  return resultat
    .filter((l) => !adresseEssai(l.url))
    .map((l) => ({ siteId: l.id, siteNom: l.name, propriete: l.property, erreur: l.error, clics: versDonnees(l.data)?.totaux.clics ?? null, actualiseLe: l.fetched_at }));
}
