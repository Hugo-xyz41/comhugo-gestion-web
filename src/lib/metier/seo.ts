import { randomUUID } from "node:crypto";
import { reconnaitreConstructeur, type Constructeur } from "@/lib/seo/astuces";
import type { Pool } from "mysql2/promise";
import { journaliser } from "@/lib/auth/commun";
import { executer, lignes, transaction, type Requetable } from "@/lib/db";
import { chiffrer, dechiffrer } from "@/lib/securite/chiffrement";
import { evaluer, noter, pageAccueil, type Categorie, type Constat, type Niveau, type Notes } from "@/lib/seo/controles";
import type { Element } from "@/lib/seo/suggestions";
import { pagespeedReel, type OutilPagespeed, type Pagespeed } from "@/lib/seo/pagespeed";
import { explorer, OUTILS_AUDIT_REELS, type OutilsAudit } from "@/lib/seo/robot";
import { collecterPage, type PageCollectee } from "@/lib/audit/collecte";
import { schemaContenu, type ContenuAudit } from "@/lib/audit/contenu";
import { orthographeReelle, type OutilOrthographe } from "@/lib/audit/orthographe";
import { construireRapport } from "@/lib/audit/rapport";
import { aujourdhuiParis } from "./dates";
import { lireReglages, type CampagneSeo } from "./reglages";
import { perimetreDuSite } from "./reseau";
import { echec, estUuid, type Auteur, type ResultatMetier } from "./validation";

/**
 * Audits SEO (étape 6) : file d'attente traitée un audit à la fois, en arrière-plan.
 * Un audit est demandé à la main (fiche du site, page Audits SEO) ou par la campagne automatique de nuit.
 * N'envoie aucun e-mail.
 */

export const LIMITE_PAGES = 50;
const VERROU = "comhugo_audits_seo";
const CLE_PAGESPEED = "seo.pagespeed_cle";

export type StatutAudit = "en_attente" | "en_cours" | "termine" | "echec";
export const STATUTS_AUDIT: Record<StatutAudit, string> = { en_attente: "En attente", en_cours: "En cours", termine: "Terminé", echec: "Échec" };

/** orthographe : correcteur gratuit LanguageTool ; absent, l'orthographe n'est pas vérifiée (le rapport le dit). */
export type Outils = { robot: OutilsAudit; pagespeed: OutilPagespeed; orthographe?: OutilOrthographe };
export const OUTILS_REELS: Outils = { robot: OUTILS_AUDIT_REELS, pagespeed: pagespeedReel, orthographe: orthographeReelle };

// ── Clé Google PageSpeed (chiffrée, jamais réaffichée) ──────────────────────

export async function etatClePagespeed(base: Requetable): Promise<{ configuree: boolean; modifieeLe: Date | null }> {
  const [l] = await lignes<{ updated_at: Date }>(base, "SELECT updated_at FROM app_settings WHERE setting_key = ?", [CLE_PAGESPEED]);
  return { configuree: Boolean(l), modifieeLe: l?.updated_at ?? null };
}

async function lireClePagespeed(base: Requetable): Promise<string | null> {
  const [l] = await lignes<{ value: string }>(base, "SELECT value FROM app_settings WHERE setting_key = ?", [CLE_PAGESPEED]);
  if (!l) return null;
  try {
    return dechiffrer(l.value);
  } catch {
    return null;
  }
}

/** Une clé d'API Google : lettres, chiffres, « - » et « _ », sans espace. */
export const formatCleValide = (cle: string) => /^[A-Za-z0-9_-]{30,60}$/.test(cle);

export async function enregistrerClePagespeed(base: Requetable, saisie: unknown, auteur: Auteur): Promise<ResultatMetier> {
  const cle = String(saisie ?? "").trim();
  if (!formatCleValide(cle)) return echec("Certains champs sont à corriger.", { cle: "Collez la clé telle que Google l'affiche (une suite d'environ 39 lettres et chiffres, commençant souvent par « AIza »)." });
  await executer(
    base,
    `INSERT INTO app_settings (setting_key, value, updated_by, updated_at) VALUES (?, ?, ?, UTC_TIMESTAMP(3))
     ON DUPLICATE KEY UPDATE value = VALUES(value), updated_by = VALUES(updated_by), updated_at = VALUES(updated_at)`,
    [CLE_PAGESPEED, chiffrer(cle), auteur.userId],
  );
  await journaliser(base, { ...auteur, action: "cle_pagespeed_modifiee", entite: { type: "reglages", id: "seo" } });
  return { ok: true };
}

export async function retirerClePagespeed(base: Requetable, auteur: Auteur): Promise<ResultatMetier> {
  const r = await executer(base, "DELETE FROM app_settings WHERE setting_key = ?", [CLE_PAGESPEED]);
  if (r.affectedRows) await journaliser(base, { ...auteur, action: "cle_pagespeed_retiree", entite: { type: "reglages", id: "seo" } });
  return { ok: true };
}

// ── Demandes d'audit ─────────────────────────────────────────────────────────

const SITES_ACTIFS = `
  SELECT s.id, s.url FROM sites s JOIN clients c ON c.id = s.client_id
   WHERE s.archived_at IS NULL AND c.archived_at IS NULL`;

async function enFile(base: Requetable, siteId: string): Promise<boolean> {
  const [l] = await lignes<{ n: number }>(base, "SELECT COUNT(*) AS n FROM seo_audits WHERE site_id = ? AND status IN ('en_attente', 'en_cours')", [siteId]);
  return Number(l?.n) > 0;
}

async function ajouterALaFile(base: Requetable, site: { id: string; url: string }, declenchement: "manuel" | "campagne", userId: string | null) {
  const id = randomUUID();
  await executer(
    base,
    `INSERT INTO seo_audits (id, site_id, trigger_kind, status, start_url, pages_limit, requested_by, requested_at)
     VALUES (?, ?, ?, 'en_attente', ?, ?, ?, UTC_TIMESTAMP(3))`,
    [id, site.id, declenchement, site.url, LIMITE_PAGES, userId],
  );
  return id;
}

export async function demanderAudit(base: Requetable, siteId: string, auteur: Auteur): Promise<ResultatMetier<{ id: string }>> {
  if (!estUuid(siteId)) return echec("Site introuvable.");
  const [site] = await lignes<{ id: string; url: string }>(base, `${SITES_ACTIFS} AND s.id = ?`, [siteId]);
  if (!site) return echec("Site introuvable ou archivé : un site archivé n'est pas audité.");
  if (await enFile(base, siteId)) return echec("Un audit de ce site est déjà en attente ou en cours.");
  const id = await ajouterALaFile(base, site, "manuel", auteur.userId);
  await journaliser(base, { ...auteur, action: "audit_seo_demande", entite: { type: "site", id: siteId }, details: { audit: id } });
  return { ok: true, id };
}

/** Ajoute à la file tous les sites actifs qui n'y sont pas déjà. */
export async function demanderCampagne(base: Requetable, auteur: Auteur | null): Promise<number> {
  const sites = await lignes<{ id: string; url: string }>(
    base,
    `${SITES_ACTIFS} AND NOT EXISTS (SELECT 1 FROM seo_audits a WHERE a.site_id = s.id AND a.status IN ('en_attente', 'en_cours')) ORDER BY s.name`,
  );
  for (const s of sites) await ajouterALaFile(base, s, auteur ? "manuel" : "campagne", auteur?.userId ?? null);
  if (auteur && sites.length) await journaliser(base, { ...auteur, action: "campagne_seo_demandee", entite: { type: "reglages", id: "seo" }, details: { sites: sites.length } });
  return sites.length;
}

/** Début de la période de campagne en cours (mois ou trimestre), au jour de Paris. */
export function debutPeriode(aujourdhui: string, campagne: CampagneSeo): string | null {
  if (campagne === "aucune") return null;
  const [a, m] = aujourdhui.split("-").map(Number);
  const mois = campagne === "mensuelle" ? m : Math.floor((m - 1) / 3) * 3 + 1;
  return `${a}-${String(mois).padStart(2, "0")}-01`;
}

/** Campagne automatique : une fois par mois (ou trimestre), dès le premier passage de la période. */
export async function campagneAFaire(base: Requetable, maintenant = new Date()): Promise<boolean> {
  const debut = debutPeriode(aujourdhuiParis(maintenant), (await lireReglages(base)).campagneSeo);
  if (!debut) return false;
  const [l] = await lignes<{ n: number }>(base, "SELECT COUNT(*) AS n FROM job_runs WHERE job = 'seo_campagne' AND run_date >= ?", [debut]);
  return Number(l?.n) === 0;
}

// ── Traitement de la file ────────────────────────────────────────────────────

export type BilanFile = { traites: number; echecs: number };

/**
 * Traite les audits en attente, un par un, jusqu'à vider la file. Un seul traitement à la fois (verrou en base).
 * Appelé en arrière-plan après une demande et par la tâche planifiée.
 */
export async function traiterFile(base: Pool, options: { outils?: Outils } = {}): Promise<BilanFile | null> {
  const outils = options.outils ?? OUTILS_REELS;
  const connexion = await base.getConnection();
  try {
    const [verrou] = await lignes<{ ok: number | null }>(connexion, "SELECT GET_LOCK(CONCAT(DATABASE(), ':', ?), 0) AS ok", [VERROU]);
    if (Number(verrou?.ok) !== 1) return null;
    try {
      // Verrou obtenu : un audit encore « en cours » a été interrompu (redémarrage du serveur).
      await executer(base, "UPDATE seo_audits SET status = 'echec', error = 'Audit interrompu (redémarrage du serveur) : relancez-le.', finished_at = UTC_TIMESTAMP(3) WHERE status = 'en_cours'");
      const bilan: BilanFile = { traites: 0, echecs: 0 };
      for (;;) {
        const [suivant] = await lignes<{ id: string; start_url: string; pages_limit: number }>(
          base,
          "SELECT id, start_url, pages_limit FROM seo_audits WHERE status = 'en_attente' ORDER BY requested_at, id LIMIT 1",
        );
        if (!suivant) return bilan;
        const pris = await executer(base, "UPDATE seo_audits SET status = 'en_cours', started_at = UTC_TIMESTAMP(3) WHERE id = ? AND status = 'en_attente'", [suivant.id]);
        if (pris.affectedRows !== 1) continue;
        try {
          await realiserAudit(base, suivant.id, suivant.start_url, Number(suivant.pages_limit), outils);
          bilan.traites++;
        } catch (erreur) {
          bilan.echecs++;
          await executer(base, "UPDATE seo_audits SET status = 'echec', error = ?, finished_at = UTC_TIMESTAMP(3) WHERE id = ?", [
            `Erreur pendant l'audit : ${String((erreur as Error).message ?? erreur).slice(0, 400)}`,
            suivant.id,
          ]);
        }
      }
    } finally {
      await lignes(connexion, "SELECT RELEASE_LOCK(CONCAT(DATABASE(), ':', ?))", [VERROU]);
    }
  } finally {
    connexion.release();
  }
}

async function realiserAudit(base: Pool, id: string, depart: string, limite: number, outils: Outils): Promise<void> {
  const codes = new Map<string, string>();
  const [audit] = await lignes<{ site_id: string }>(base, "SELECT site_id FROM seo_audits WHERE id = ?", [id]);
  const perimetre = audit ? await perimetreDuSite(base, audit.site_id) : null;
  const exploration = await explorer(depart, outils.robot, limite, (adresse, html) => codes.set(adresse, html), perimetre);
  const collectees: PageCollectee[] = [...codes].map(([adresse, html]) => collecterPage(html, adresse));
  codes.clear();
  const cle = await lireClePagespeed(base);
  const accueil = pageAccueil(exploration);
  const adressePs = accueil?.statut === 200 ? accueil.adresse : depart;
  const ps = cle ? await outils.pagespeed(adressePs, cle) : null;
  const resultatPs = ps === null ? null : ps.ok ? { mesures: ps.mesures } : { erreur: ps.erreur };
  const constats = evaluer(exploration, resultatPs);
  const notes = noter(constats);
  // Constructeur de pages : fiche technique du site, sinon repéré dans le code de la page d'accueil.
  const [fiche] = await lignes<{ builder: string | null; name: string | null; url: string | null }>(
    base,
    "SELECT tp.builder, s.name, s.url FROM seo_audits a LEFT JOIN sites s ON s.id = a.site_id LEFT JOIN tech_profiles tp ON tp.site_id = a.site_id WHERE a.id = ?",
    [id],
  );
  const constructeur = reconnaitreConstructeur(fiche?.builder) ?? accueil?.analyse?.constructeur ?? exploration.pages.find((p) => p.analyse?.constructeur)?.analyse?.constructeur ?? null;

  // Rapport complet (orthographe, cohérence, contenu, propositions) : s'il échoue, l'audit SEO reste valable.
  let rapport: ContenuAudit | null = null;
  if (collectees.length)
    try {
      rapport = await construireRapport({
        site: { nom: fiche?.name ?? depart, url: fiche?.url ?? depart }, exploration, collectees, constats, notes, constructeur,
        outils: { robot: outils.robot, orthographe: outils.orthographe }, aujourdhui: aujourdhuiParis(),
      });
    } catch (erreur) {
      console.error("Rapport complet de l'audit SEO :", erreur);
    }

  await transaction(base, async (t) => {
    for (const p of exploration.pages) {
      const a = p.analyse;
      await executer(
        t,
        `INSERT INTO seo_audit_pages (audit_id, url, status_code, redirect_to, response_ms, bytes, title, meta_description, h1_count, words,
                                      images, images_without_alt, internal_links, external_links, canonical, robots_meta, indexable)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          id, p.adresse.slice(0, 2048), p.statut, p.redirection?.slice(0, 2048) ?? null, p.duree, p.octets || null,
          a?.titre?.slice(0, 500) ?? null, a?.description?.slice(0, 1000) ?? null, a?.h1 ?? null, a?.mots ?? null,
          a?.images ?? null, a?.imagesSansAlt ?? null, a?.liensInternes.length ?? null, a?.liensExternes.length ?? null,
          a?.canonical?.slice(0, 2048) ?? null, (a?.robots ?? p.robotsTag)?.slice(0, 200) ?? null,
          a ? (/noindex/i.test(`${a.robots ?? ""} ${p.robotsTag ?? ""}`) ? 0 : 1) : null,
        ],
      );
    }
    for (const k of constats)
      await executer(
        t,
        "INSERT INTO seo_issues (audit_id, code, category, level, title, detail, recommendation, pages, details) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
        [id, k.code, k.categorie, k.niveau, k.titre, k.detail, k.recommandation, k.pages.length ? JSON.stringify(k.pages) : null, k.elements.length ? JSON.stringify(k.elements) : null],
      );
    await executer(
      t,
      `UPDATE seo_audits SET status = 'termine', pages_crawled = ?, score_global = ?, score_technical = ?, score_editorial = ?, score_performance = ?,
              pagespeed = ?, builder = ?, error = ?, report = ?, report_done = NULL, finished_at = UTC_TIMESTAMP(3) WHERE id = ?`,
      [
        exploration.pages.length, notes.globale, notes.technique, notes.editorial, notes.performance,
        resultatPs && "mesures" in resultatPs ? JSON.stringify(resultatPs.mesures) : null,
        constructeur,
        resultatPs && "erreur" in resultatPs ? `Google PageSpeed : ${resultatPs.erreur}` : null,
        rapport ? JSON.stringify(rapport) : null,
        id,
      ],
    );
  });
}

/** Tâche planifiée : campagne de la période si elle n'a pas eu lieu, puis traitement de la file. */
/** Durée de conservation du rapport complet et de ses cases cochées (décision de Hugo du 18/12/2026 : un an au plus). */
export const CONSERVATION_RAPPORT_MOIS = 12;

/** Efface le rapport complet et ses cases cochées des audits terminés depuis plus d'un an (notes et constats SEO conservés). */
export async function purgerRapports(base: Requetable, maintenant = new Date()): Promise<number> {
  const r = await executer(
    base,
    "UPDATE seo_audits SET report = NULL, report_done = NULL WHERE (report IS NOT NULL OR report_done IS NOT NULL) AND finished_at < ? - INTERVAL ? MONTH",
    [maintenant, CONSERVATION_RAPPORT_MOIS],
  );
  return r.affectedRows;
}

export async function lancerTachesSeo(base: Pool, options: { outils?: Outils; maintenant?: Date } = {}): Promise<{ campagne: number | null; bilan: BilanFile | null }> {
  await purgerRapports(base, options.maintenant);
  let campagne: number | null = null;
  if (await campagneAFaire(base, options.maintenant)) {
    campagne = await demanderCampagne(base, null);
    await executer(
      base,
      `INSERT INTO job_runs (job, trigger_kind, run_date, status, details, started_at, finished_at)
       VALUES ('seo_campagne', 'planifie', ?, 'reussi', ?, UTC_TIMESTAMP(3), UTC_TIMESTAMP(3))`,
      [aujourdhuiParis(options.maintenant), JSON.stringify({ sites: campagne })],
    );
  }
  const [l] = await lignes<{ n: number }>(base, "SELECT COUNT(*) AS n FROM seo_audits WHERE status = 'en_attente'");
  const bilan = Number(l?.n) > 0 ? await traiterFile(base, { outils: options.outils }) : null;
  return { campagne, bilan };
}

// ── Lecture ──────────────────────────────────────────────────────────────────

export type ResumeAudit = {
  id: string;
  siteId: string;
  statut: StatutAudit;
  declenchement: "manuel" | "campagne";
  pages: number;
  notes: Notes;
  erreur: string | null;
  demandeLe: Date;
  debut: Date | null;
  fin: Date | null;
  /** Rapport complet interactif disponible (audits faits depuis la version 0.18). */
  rapport: boolean;
};

/** Colonnes lues pour les listes (sans le rapport complet, volumineux). */
const COLONNES = `id, site_id, status, trigger_kind, pages_crawled, score_global, score_technical, score_editorial, score_performance, error,
  requested_at, started_at, finished_at, start_url, pagespeed, builder, (report IS NOT NULL) AS has_report`;

type LigneAudit = {
  id: string; site_id: string; status: StatutAudit; trigger_kind: "manuel" | "campagne"; pages_crawled: number;
  score_global: number | null; score_technical: number | null; score_editorial: number | null; score_performance: number | null;
  error: string | null; requested_at: Date; started_at: Date | null; finished_at: Date | null; start_url: string; pagespeed: unknown;
  builder: string | null; has_report: number | null;
};

const versResume = (l: LigneAudit): ResumeAudit => ({
  id: l.id,
  siteId: l.site_id,
  statut: l.status,
  declenchement: l.trigger_kind,
  pages: Number(l.pages_crawled),
  notes: {
    globale: l.score_global === null ? null : Number(l.score_global),
    technique: l.score_technical === null ? null : Number(l.score_technical),
    editorial: l.score_editorial === null ? null : Number(l.score_editorial),
    performance: l.score_performance === null ? null : Number(l.score_performance),
  },
  erreur: l.error,
  demandeLe: l.requested_at,
  debut: l.started_at,
  fin: l.finished_at,
  rapport: Number(l.has_report) === 1,
});

export type LigneSiteSeo = {
  siteId: string; nom: string; url: string; logo: string | null; typeSite: string | null; clientNom: string;
  dernier: ResumeAudit | null; precedent: ResumeAudit | null; enFile: StatutAudit | null;
};

/** Tous les sites actifs, avec leur dernier audit terminé, l'avant-dernier (pour l'évolution) et un éventuel audit en file. */
export async function listerSitesSeo(base: Requetable): Promise<LigneSiteSeo[]> {
  const sites = await lignes<{ id: string; name: string; url: string; site_type: string | null; client_name: string; logo_version: string | null }>(
    base,
    `SELECT s.id, s.name, s.url, s.site_type, c.name AS client_name,
            (SELECT DATE_FORMAT(sl.updated_at, '%Y%m%d%H%i%s%f') FROM site_logos sl WHERE sl.site_id = s.id) AS logo_version
       FROM sites s JOIN clients c ON c.id = s.client_id
      WHERE s.archived_at IS NULL AND c.archived_at IS NULL ORDER BY s.name`,
  );
  const audits = (await lignes<LigneAudit>(base, `SELECT ${COLONNES} FROM seo_audits ORDER BY requested_at DESC`)).map((l) => ({ l, r: versResume(l) }));
  return sites.map((s) => {
    const siens = audits.filter((a) => a.r.siteId === s.id);
    const termines = siens.filter((a) => a.r.statut === "termine");
    const file = siens.find((a) => a.r.statut === "en_attente" || a.r.statut === "en_cours");
    return {
      siteId: s.id, nom: s.name, url: s.url, logo: s.logo_version, typeSite: s.site_type, clientNom: s.client_name,
      dernier: termines[0]?.r ?? siens.find((a) => a.r.statut === "echec")?.r ?? null,
      precedent: termines[1]?.r ?? null,
      enFile: file?.r.statut ?? null,
    };
  });
}

export async function auditsDuSite(base: Requetable, siteId: string): Promise<ResumeAudit[]> {
  if (!estUuid(siteId)) return [];
  return (await lignes<LigneAudit>(base, `SELECT ${COLONNES} FROM seo_audits WHERE site_id = ? ORDER BY requested_at DESC LIMIT 100`, [siteId])).map(versResume);
}

export async function etatFile(base: Requetable): Promise<{ enAttente: number; enCours: number }> {
  const [l] = await lignes<{ attente: number; cours: number }>(
    base,
    "SELECT SUM(status = 'en_attente') AS attente, SUM(status = 'en_cours') AS cours FROM seo_audits WHERE status IN ('en_attente', 'en_cours')",
  );
  return { enAttente: Number(l?.attente ?? 0), enCours: Number(l?.cours ?? 0) };
}

export type PageAuditee = {
  url: string; statut: number | null; redirection: string | null; dureeMs: number | null; octets: number | null; titre: string | null;
  description: string | null; h1: number | null; mots: number | null; images: number | null; imagesSansAlt: number | null;
  liensInternes: number | null; liensExternes: number | null; canonical: string | null; robots: string | null; indexable: boolean | null;
};

export type AuditComplet = ResumeAudit & {
  adresse: string;
  site: { id: string; nom: string; url: string; clientId: string; clientNom: string; logo: string | null; typeSite: string | null };
  pagespeed: Pagespeed | null;
  /** Constructeur de pages du site (pistes de correction adaptées), ou null. */
  constructeur: Constructeur | null;
  constats: Constat[];
  pagesLues: PageAuditee[];
  precedent: ResumeAudit | null;
  /** Niveau de chaque contrôle à l'audit précédent (pour signaler ce qui a changé). */
  niveauxPrecedents: Record<string, Niveau>;
};

export async function lireAudit(base: Requetable, id: string): Promise<AuditComplet | null> {
  if (!estUuid(id)) return null;
  const [l] = await lignes<LigneAudit>(base, `SELECT ${COLONNES} FROM seo_audits WHERE id = ?`, [id]);
  if (!l) return null;
  const [s] = await lignes<{ id: string; name: string; url: string; client_id: string; client_name: string; site_type: string | null; logo_version: string | null }>(
    base,
    `SELECT s.id, s.name, s.url, c.id AS client_id, c.name AS client_name, s.site_type,
            (SELECT DATE_FORMAT(sl.updated_at, '%Y%m%d%H%i%s%f') FROM site_logos sl WHERE sl.site_id = s.id) AS logo_version
       FROM sites s JOIN clients c ON c.id = s.client_id WHERE s.id = ?`,
    [l.site_id],
  );
  const constats = (await lignes<{ code: string; category: Categorie; level: Niveau; title: string; detail: string | null; recommendation: string | null; pages: unknown; details: unknown }>(
    base,
    "SELECT code, category, level, title, detail, recommendation, pages, details FROM seo_issues WHERE audit_id = ? ORDER BY id",
    [id],
  )).map((k) => ({
    code: k.code, categorie: k.category, niveau: k.level, titre: k.title, detail: k.detail ?? "", recommandation: k.recommendation,
    pages: (typeof k.pages === "string" ? JSON.parse(k.pages) : (k.pages ?? [])) as string[],
    elements: (typeof k.details === "string" ? JSON.parse(k.details) : (k.details ?? [])) as Element[],
  }));
  const pagesLues = (await lignes<Record<string, unknown>>(base, "SELECT * FROM seo_audit_pages WHERE audit_id = ? ORDER BY id", [id])).map((p) => {
    const n = (v: unknown) => (v === null || v === undefined ? null : Number(v));
    return {
      url: String(p.url), statut: n(p.status_code), redirection: (p.redirect_to as string | null) ?? null, dureeMs: n(p.response_ms), octets: n(p.bytes),
      titre: (p.title as string | null) ?? null, description: (p.meta_description as string | null) ?? null, h1: n(p.h1_count), mots: n(p.words),
      images: n(p.images), imagesSansAlt: n(p.images_without_alt), liensInternes: n(p.internal_links), liensExternes: n(p.external_links),
      canonical: (p.canonical as string | null) ?? null, robots: (p.robots_meta as string | null) ?? null, indexable: p.indexable === null ? null : Boolean(p.indexable),
    };
  });
  const [prec] = await lignes<LigneAudit>(
    base,
    `SELECT ${COLONNES} FROM seo_audits WHERE site_id = ? AND status = 'termine' AND requested_at < ? ORDER BY requested_at DESC LIMIT 1`,
    [l.site_id, l.requested_at],
  );
  const niveauxPrecedents: Record<string, Niveau> = {};
  if (prec)
    for (const k of await lignes<{ code: string; level: Niveau }>(base, "SELECT code, level FROM seo_issues WHERE audit_id = ?", [prec.id]))
      niveauxPrecedents[k.code] = k.level;
  return {
    ...versResume(l),
    adresse: l.start_url,
    site: s
      ? { id: s.id, nom: s.name, url: s.url, clientId: s.client_id, clientNom: s.client_name, logo: s.logo_version, typeSite: s.site_type }
      : { id: l.site_id, nom: "Site supprimé", url: l.start_url, clientId: "", clientNom: "", logo: null, typeSite: null },
    pagespeed: (typeof l.pagespeed === "string" ? JSON.parse(l.pagespeed) : l.pagespeed) as Pagespeed | null,
    constructeur: reconnaitreConstructeur(l.builder),
    constats,
    pagesLues,
    precedent: prec ? versResume(prec) : null,
    niveauxPrecedents,
  };
}

// ── Rapport complet interactif ────────────────────────────────────────────────

const json = <T>(v: unknown, defaut: T): T => (v === null || v === undefined ? defaut : typeof v === "string" ? (JSON.parse(v) as T) : (v as T));

export type RapportAudit = { id: string; siteId: string; contenu: ContenuAudit; coches: string[] };

export async function lireRapport(base: Requetable, id: string): Promise<RapportAudit | null> {
  if (!estUuid(id)) return null;
  const [l] = await lignes<{ id: string; site_id: string; report: unknown; report_done: unknown }>(base, "SELECT id, site_id, report, report_done FROM seo_audits WHERE id = ?", [id]);
  const lu = l ? schemaContenu.safeParse(json<unknown>(l.report, null)) : null;
  if (!l || !lu?.success) return null;
  return { id: l.id, siteId: l.site_id, contenu: lu.data, coches: json<string[]>(l.report_done, []) };
}

/** Coche ou décoche un élément du rapport (seulement un élément qui existe dans ce rapport). */
export async function cocherRapport(base: Requetable, id: string, element: unknown, fait: unknown): Promise<boolean> {
  if (typeof element !== "string" || typeof fait !== "boolean") return false;
  const r = await lireRapport(base, id);
  if (!r || ![...r.contenu.items, ...r.contenu.seo].some((x) => x.id === element)) return false;
  // Modification faite par la base elle-même : deux clics rapprochés ne s'écrasent pas.
  if (fait)
    await executer(
      base,
      "UPDATE seo_audits SET report_done = JSON_ARRAY_APPEND(COALESCE(report_done, JSON_ARRAY()), '$', ?) WHERE id = ? AND NOT JSON_CONTAINS(COALESCE(report_done, JSON_ARRAY()), JSON_QUOTE(?))",
      [element, id, element],
    );
  else
    await executer(
      base,
      "UPDATE seo_audits SET report_done = JSON_REMOVE(report_done, JSON_UNQUOTE(JSON_SEARCH(report_done, 'one', ?))) WHERE id = ? AND JSON_SEARCH(report_done, 'one', ?) IS NOT NULL",
      [element, id, element],
    );
  return true;
}
