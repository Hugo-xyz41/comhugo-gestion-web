import { randomUUID } from "node:crypto";
import type { Pool } from "mysql2/promise";
import { journaliser } from "@/lib/auth/commun";
import { executer, lignes, type Requetable } from "@/lib/db";
import { chiffrer, dechiffrer } from "@/lib/securite/chiffrement";
import { collecterPage, type PageCollectee } from "@/lib/audit/collecte";
import { schemaContenu, type ContenuAudit, type Optimisation } from "@/lib/audit/contenu";
import { chemin, controlerSite } from "@/lib/audit/controles";
import { consignes, contenuPourIA, coutCentimes, iaReelle, SCHEMA_REPONSE, verifierReponse, type OutilIA } from "@/lib/audit/ia";
import { reconnaitreConstructeur } from "@/lib/seo/astuces";
import { memeSite } from "@/lib/seo/html";
import { explorer, OUTILS_AUDIT_REELS, type OutilsAudit } from "@/lib/seo/robot";
import { aujourdhuiParis } from "./dates";
import { echec, estUuid, type Auteur, type ResultatMetier } from "./validation";

/**
 * Audit approfondi d'un site (demande de Hugo du 17/12/2026) : lecture des pages comme un visiteur, contrôles automatiques,
 * puis analyse du contenu par l'IA Claude, le tout rendu en rapport interactif (cases cochées enregistrées).
 * Un audit à la fois (verrou en base) ; il dure quelques minutes. Aucun e-mail n'est envoyé.
 */

export const LIMITE_PAGES_APPROFONDI = 25;
const IMAGES_PESEES = 30;
const CLE_IA = "ia.anthropic_cle";
const VERROU = "comhugo_audits_approfondis";

export type OutilsApprofondi = { robot: OutilsAudit; ia: OutilIA };
export const OUTILS_APPROFONDI_REELS: OutilsApprofondi = { robot: OUTILS_AUDIT_REELS, ia: iaReelle };

// ── Clé Anthropic (chiffrée, jamais réaffichée) ─────────────────────────────

async function lireCleIA(base: Requetable): Promise<string | null> {
  const [l] = await lignes<{ value: string }>(base, "SELECT value FROM app_settings WHERE setting_key = ?", [CLE_IA]);
  if (!l) return null;
  try {
    return dechiffrer(l.value);
  } catch {
    return null;
  }
}

export async function etatCleIA(base: Requetable): Promise<{ configuree: boolean; modifieeLe: Date | null }> {
  const [l] = await lignes<{ updated_at: Date }>(base, "SELECT updated_at FROM app_settings WHERE setting_key = ?", [CLE_IA]);
  return { configuree: !!l, modifieeLe: l?.updated_at ?? null };
}

export const formatCleIA = (cle: string) => /^sk-ant-[A-Za-z0-9_-]{20,300}$/.test(cle);

export async function enregistrerCleIA(base: Requetable, saisie: unknown, auteur: Auteur): Promise<ResultatMetier> {
  const cle = String(saisie ?? "").trim();
  if (!formatCleIA(cle))
    return echec("Certains champs sont à corriger.", { cle: "Collez la clé telle qu'Anthropic l'affiche : elle commence par « sk-ant- », sans espace." });
  await executer(
    base,
    `INSERT INTO app_settings (setting_key, value, updated_by, updated_at) VALUES (?, ?, ?, UTC_TIMESTAMP(3))
     ON DUPLICATE KEY UPDATE value = VALUES(value), updated_by = VALUES(updated_by), updated_at = VALUES(updated_at)`,
    [CLE_IA, chiffrer(cle), auteur.userId],
  );
  await journaliser(base, { ...auteur, action: "cle_ia_modifiee", entite: { type: "reglages", id: "seo" } });
  return { ok: true };
}

export async function retirerCleIA(base: Requetable, auteur: Auteur): Promise<ResultatMetier> {
  const r = await executer(base, "DELETE FROM app_settings WHERE setting_key = ?", [CLE_IA]);
  if (r.affectedRows) await journaliser(base, { ...auteur, action: "cle_ia_retiree", entite: { type: "reglages", id: "seo" } });
  return { ok: true };
}

// ── Demande ──────────────────────────────────────────────────────────────────

export async function demanderAuditApprofondi(base: Requetable, siteId: string, auteur: Auteur): Promise<ResultatMetier<{ id: string }>> {
  if (!estUuid(siteId)) return echec("Site introuvable.");
  const [site] = await lignes<{ id: string; url: string }>(
    base,
    "SELECT s.id, s.url FROM sites s JOIN clients c ON c.id = s.client_id WHERE s.id = ? AND s.archived_at IS NULL AND c.archived_at IS NULL",
    [siteId],
  );
  if (!site) return echec("Site introuvable ou archivé.");
  if (!(await etatCleIA(base)).configuree) return echec("Réglez d'abord la clé de l'IA (Audits SEO › Clé IA Claude).");
  const [enFile] = await lignes<{ n: number }>(base, "SELECT COUNT(*) AS n FROM deep_audits WHERE site_id = ? AND status IN ('en_attente', 'en_cours')", [siteId]);
  if (Number(enFile?.n) > 0) return echec("Un audit approfondi de ce site est déjà en attente ou en cours.");
  const id = randomUUID();
  await executer(
    base,
    "INSERT INTO deep_audits (id, site_id, status, progress, start_url, requested_by, requested_at) VALUES (?, ?, 'en_attente', 'En attente', ?, ?, UTC_TIMESTAMP(3))",
    [id, siteId, site.url, auteur.userId],
  );
  await journaliser(base, { ...auteur, action: "audit_approfondi_demande", entite: { type: "site", id: siteId }, details: { audit: id } });
  return { ok: true, id };
}

// ── Traitement ───────────────────────────────────────────────────────────────

const avancer = (base: Requetable, id: string, etape: string) => executer(base, "UPDATE deep_audits SET progress = ? WHERE id = ?", [etape.slice(0, 200), id]);

/** Traite les audits approfondis en attente, un par un. Appelé après une demande et par la tâche planifiée. */
export async function traiterAuditsApprofondis(base: Pool, options: { outils?: OutilsApprofondi; maintenant?: Date } = {}): Promise<{ traites: number; echecs: number } | null> {
  const outils = options.outils ?? OUTILS_APPROFONDI_REELS;
  const connexion = await base.getConnection();
  try {
    const [verrou] = await lignes<{ ok: number | null }>(connexion, "SELECT GET_LOCK(CONCAT(DATABASE(), ':', ?), 0) AS ok", [VERROU]);
    if (Number(verrou?.ok) !== 1) return null;
    try {
      await executer(base, "UPDATE deep_audits SET status = 'echec', progress = NULL, error = 'Audit interrompu (redémarrage du serveur) : relancez-le.', finished_at = UTC_TIMESTAMP(3) WHERE status = 'en_cours'");
      const bilan = { traites: 0, echecs: 0 };
      for (;;) {
        const [suivant] = await lignes<{ id: string; site_id: string; start_url: string }>(
          base, "SELECT id, site_id, start_url FROM deep_audits WHERE status = 'en_attente' ORDER BY requested_at, id LIMIT 1",
        );
        if (!suivant) return bilan;
        const pris = await executer(base, "UPDATE deep_audits SET status = 'en_cours', started_at = UTC_TIMESTAMP(3) WHERE id = ? AND status = 'en_attente'", [suivant.id]);
        if (pris.affectedRows !== 1) continue;
        try {
          const erreur = await realiser(base, suivant, outils, options.maintenant);
          if (erreur) {
            bilan.echecs++;
            await executer(base, "UPDATE deep_audits SET status = 'echec', progress = NULL, error = ?, finished_at = UTC_TIMESTAMP(3) WHERE id = ?", [erreur.slice(0, 500), suivant.id]);
          } else bilan.traites++;
        } catch (erreur) {
          bilan.echecs++;
          await executer(base, "UPDATE deep_audits SET status = 'echec', progress = NULL, error = ?, finished_at = UTC_TIMESTAMP(3) WHERE id = ?", [
            `Erreur pendant l'audit : ${String((erreur as Error).message ?? erreur).slice(0, 400)}`, suivant.id,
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

/** Réalise un audit ; renvoie un message d'erreur lisible, ou null si tout s'est bien passé. */
async function realiser(base: Pool, audit: { id: string; site_id: string; start_url: string }, outils: OutilsApprofondi, maintenant?: Date): Promise<string | null> {
  const cle = await lireCleIA(base);
  if (!cle) return "Clé de l'IA absente ou illisible : enregistrez-la de nouveau (Audits SEO › Clé IA Claude).";
  const [site] = await lignes<{ name: string; url: string; builder: string | null }>(
    base, "SELECT s.name, s.url, tp.builder FROM sites s LEFT JOIN tech_profiles tp ON tp.site_id = s.id WHERE s.id = ?", [audit.site_id],
  );
  if (!site) return "Site supprimé.";

  // 1. Lecture des pages.
  await avancer(base, audit.id, "Lecture des pages du site…");
  const codes = new Map<string, string>();
  let lues = 0;
  const robot: OutilsAudit = {
    attendre: outils.robot.attendre,
    lire: async (adresse, o) => {
      const r = await outils.robot.lire(adresse, o);
      if (o?.corps) await avancer(base, audit.id, `Lecture des pages du site (${++lues})…`);
      return r;
    },
  };
  const exploration = await explorer(audit.start_url, robot, LIMITE_PAGES_APPROFONDI, (adresse, html) => codes.set(adresse, html));
  const pages: PageCollectee[] = [...codes].map(([adresse, html]) => collecterPage(html, adresse));
  codes.clear();
  if (!pages.length) return exploration.pages[0]?.erreur ? `Site injoignable : ${exploration.pages[0].erreur}.` : "Aucune page lisible sur ce site.";

  // 2. Poids des images (les plus visibles d'abord : page d'accueil, puis les autres).
  await avancer(base, audit.id, "Pesée des images…");
  const poidsImages = new Map<string, number>();
  const images = [...new Set(pages.flatMap((p) => p.images.map((i) => i.src)))].filter((s) => /\.(jpe?g|png|webp|gif|avif)(\?|$)/i.test(s)).slice(0, IMAGES_PESEES);
  for (const src of images) {
    await outils.robot.attendre(200);
    const r = await outils.robot.lire(src, { tete: true });
    if (r.ok && r.statut === 200 && r.octets) poidsImages.set(src, r.octets);
  }

  // 3. Contrôles automatiques.
  const auto = controlerSite({
    pages, poidsImages,
    httpVersHttps: exploration.httpVersHttps,
    sitemap: exploration.sitemap.adresse !== null,
    robotsBloqueTout: exploration.robots.bloqueTout,
    pagesEnErreur: exploration.pages.filter((p) => p.statut === null ? !!p.erreur && memeSite(p.adresse, audit.start_url) : p.statut >= 400).map((p) => ({ adresse: p.adresse, statut: p.statut })),
    externesCasses: exploration.externes.filter((x) => x.statut === 404 || x.statut === 410 || (x.statut ?? 0) >= 500 || x.erreur === "adresse introuvable").map((x) => ({ adresse: x.adresse, sources: x.sources })),
  });

  // 4. Analyse du contenu par l'IA.
  await avancer(base, audit.id, `Analyse du contenu par l'IA (${pages.length} pages, quelques minutes)…`);
  const constructeur = reconnaitreConstructeur(site.builder) ?? exploration.pages.find((p) => p.analyse?.constructeur)?.analyse?.constructeur ?? null;
  const dejaFaits = [...auto.items.map((i) => i.title), ...auto.seo.map((s) => s.title)];
  const reponse = await outils.ia({ cle, systeme: consignes(constructeur), contenu: contenuPourIA({ nom: site.name, url: site.url }, pages, dejaFaits, constructeur), schema: SCHEMA_REPONSE as unknown as Record<string, unknown> });
  if (!reponse.ok) return `Analyse par l'IA impossible : ${reponse.erreur}.`;
  const ia = verifierReponse(reponse.json, pages);

  // 5. Assemblage.
  const seo: Optimisation[] = [...auto.seo];
  const donneesAuto = seo.find((s) => s.donnees);
  if (donneesAuto && !ia.donnees.length) donneesAuto.donnees = false;
  if (ia.titles.length) {
    const longs = pages.filter((p) => (p.titre?.length ?? 0) > 60).length;
    const descriptions = pages.filter((p) => !p.description || p.description.length > 160 || p.description.length < 70).length;
    seo.push({
      id: "at", impact: 3, effort: 1, title: "Titres et descriptions pour Google", source: "auto", titres: true, donnees: false, blocks: [],
      why: `Google coupe les titres vers 60 caractères et les descriptions vers 155. ${longs} titre${longs > 1 ? "s" : ""} trop long${longs > 1 ? "s" : ""}, ${descriptions} description${descriptions > 1 ? "s" : ""} absente${descriptions > 1 ? "s" : ""} ou mal dimensionnée${descriptions > 1 ? "s" : ""} sur ${pages.length} pages lues.`,
      how: "Extension SEO (Yoast, Rank Math…) › boîte « Apparence dans les moteurs de recherche » de chaque page. Les propositions ci-dessous sont modifiables : le compteur passe au rouge si c'est trop long.",
    });
  }
  const contenu: ContenuAudit = schemaContenu.parse({
    version: 1,
    site: { nom: site.name, url: site.url },
    date: aujourdhuiParis(maintenant),
    pages: pages.map((p) => chemin(p.url)),
    constructeur,
    resume: ia.resume,
    items: [...auto.items, ...ia.items],
    seo: [...seo, ...ia.seo],
    titles: ia.titles,
    donnees: ia.donnees,
    good: [...auto.good, ...ia.good],
    ecartees: ia.ecartees,
  });
  await executer(
    base,
    `UPDATE deep_audits SET status = 'termine', progress = NULL, pages_read = ?, content = ?, done_items = JSON_ARRAY(), model = ?, input_tokens = ?, output_tokens = ?,
            cost_cents = ?, error = NULL, finished_at = UTC_TIMESTAMP(3) WHERE id = ?`,
    [pages.length, JSON.stringify(contenu), reponse.modele.slice(0, 80), reponse.entree, reponse.sortie, coutCentimes(reponse.entree, reponse.sortie), audit.id],
  );
  return null;
}

// ── Lecture ──────────────────────────────────────────────────────────────────

export type StatutApprofondi = "en_attente" | "en_cours" | "termine" | "echec";

export type ResumeApprofondi = {
  id: string; siteId: string; statut: StatutApprofondi; etape: string | null; pages: number; coutCentimes: number | null;
  erreur: string | null; demandeLe: Date; fin: Date | null; elements: number; faits: number;
};

type Ligne = {
  id: string; site_id: string; status: StatutApprofondi; progress: string | null; pages_read: number; cost_cents: number | null; error: string | null;
  requested_at: Date; finished_at: Date | null; content: unknown; done_items: unknown;
};
const json = <T>(v: unknown, defaut: T): T => (v === null || v === undefined ? defaut : typeof v === "string" ? (JSON.parse(v) as T) : (v as T));

function versResume(l: Ligne): ResumeApprofondi {
  const c = json<ContenuAudit | null>(l.content, null);
  const ids = new Set([...(c?.items ?? []).map((i) => i.id), ...(c?.seo ?? []).map((s) => s.id)]);
  return {
    id: l.id, siteId: l.site_id, statut: l.status, etape: l.progress, pages: Number(l.pages_read), coutCentimes: l.cost_cents === null ? null : Number(l.cost_cents),
    erreur: l.error, demandeLe: l.requested_at, fin: l.finished_at, elements: ids.size, faits: json<string[]>(l.done_items, []).filter((x) => ids.has(x)).length,
  };
}

export async function auditsApprofondisDuSite(base: Requetable, siteId: string): Promise<ResumeApprofondi[]> {
  if (!estUuid(siteId)) return [];
  return (await lignes<Ligne>(base, "SELECT * FROM deep_audits WHERE site_id = ? ORDER BY requested_at DESC LIMIT 30", [siteId])).map(versResume);
}

export async function lireAuditApprofondi(base: Requetable, id: string): Promise<(ResumeApprofondi & { contenu: ContenuAudit | null; coches: string[] }) | null> {
  if (!estUuid(id)) return null;
  const [l] = await lignes<Ligne>(base, "SELECT * FROM deep_audits WHERE id = ?", [id]);
  if (!l) return null;
  const brut = json<unknown>(l.content, null);
  const lu = brut === null ? null : schemaContenu.safeParse(brut);
  return { ...versResume(l), contenu: lu?.success ? lu.data : null, coches: json<string[]>(l.done_items, []) };
}

/** Coche ou décoche un élément du rapport (identifiant existant dans le rapport uniquement). */
export async function cocherElement(base: Requetable, id: string, element: unknown, fait: unknown): Promise<boolean> {
  const a = await lireAuditApprofondi(base, id);
  if (!a?.contenu || typeof element !== "string" || typeof fait !== "boolean") return false;
  if (![...a.contenu.items, ...a.contenu.seo].some((x) => x.id === element)) return false;
  // Modification faite par la base elle-même : deux clics rapprochés ne s'écrasent pas.
  if (fait)
    await executer(
      base,
      "UPDATE deep_audits SET done_items = JSON_ARRAY_APPEND(COALESCE(done_items, JSON_ARRAY()), '$', ?) WHERE id = ? AND NOT JSON_CONTAINS(COALESCE(done_items, JSON_ARRAY()), JSON_QUOTE(?))",
      [element, id, element],
    );
  else
    await executer(
      base,
      "UPDATE deep_audits SET done_items = JSON_REMOVE(done_items, JSON_UNQUOTE(JSON_SEARCH(done_items, 'one', ?))) WHERE id = ? AND JSON_SEARCH(done_items, 'one', ?) IS NOT NULL",
      [element, id, element],
    );
  return true;
}
