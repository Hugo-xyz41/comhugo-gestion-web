import { randomUUID } from "node:crypto";
import type { Pool } from "mysql2/promise";
import { journaliser } from "@/lib/auth/commun";
import { executer, lignes, type Requetable } from "@/lib/db";
import { ajouterJours, aujourdhuiParis } from "./dates";
import { TYPES_PRESTATION, type EtapePeriode, type StatutPrestation, type TypePrestation, type TypeSite } from "./libelles";
import { SQL_VERSION_LOGO } from "./logos";
import { lireReglages, type Arret, type Rattrapage, type Reglages } from "./reglages";
import { echec, estUuid, type Auteur, type ResultatMetier } from "./validation";

/**
 * Rappels de renouvellement (étape 2). Calculés à partir de la DATE LIMITE DE SIGNATURE DU DEVIS.
 * Anti-doublon : clé unique (période, date limite, délai) en base ; un rappel traité n'est jamais recréé.
 * Aucun e-mail ici : l'étape 3 préparera un brouillon par rappel, envoyé seulement après validation de Hugo.
 */

export const STATUTS_RAPPEL = {
  a_traiter: "À traiter",
  traite: "Traité",
  ignore: "Ignoré",
  remplace: "Remplacé par un rappel plus récent",
  obsolete: "Obsolète (date limite modifiée)",
  sans_objet: "Sans objet (devis signé, prestation arrêtée…)",
} as const;
export type StatutRappel = keyof typeof STATUTS_RAPPEL;

// ── Règles pures (testées sans base) ────────────────────────────────────────

/** Étapes après lesquelles on ne relance plus le client. */
export function etapesArret(arret: Arret): EtapePeriode[] {
  return arret === "devis_envoye" ? ["devis_envoye", "devis_signe", "confirme", "resilie"] : ["devis_signe", "confirme", "resilie"];
}

/**
 * Rappels à créer aujourd'hui pour une date limite donnée : ceux dont la date est arrivée (date limite − délai ≤ aujourd'hui),
 * tant que la date limite n'est pas dépassée, filtrés selon la règle de rattrapage.
 */
export function rappelsDus(p: {
  limiteDevis: string;
  limiteFixeeLe: string;
  delais: number[];
  rattrapage: Rattrapage;
  aujourdhui: string;
}): { delai: number; date: string }[] {
  if (p.aujourdhui > p.limiteDevis) return [];
  const arrives = p.delais
    .map((delai) => ({ delai, date: ajouterJours(p.limiteDevis, -delai) }))
    .filter((r) => r.date <= p.aujourdhui)
    .sort((a, b) => (a.date < b.date ? 1 : -1)); // le plus récent d'abord
  if (p.rattrapage === "tous") return arrives;
  if (p.rattrapage === "aucun") return arrives.filter((r) => r.date >= p.limiteFixeeLe);
  return arrives.slice(0, 1);
}

// ── Calcul en base ──────────────────────────────────────────────────────────

export type BilanCalcul = { periodes: number; crees: number; remplaces: number; obsoletes: number; sansObjet: number };

/**
 * Met les rappels à jour pour toutes les périodes (calcul du matin) ou pour une seule (après une modification).
 * Peut être relancé sans risque : il ne crée jamais deux fois le même rappel.
 */
export async function actualiserRappels(
  base: Requetable,
  options: { periodeId?: string; aujourdhui?: string; reglages?: Reglages } = {},
): Promise<BilanCalcul> {
  const aujourdhui = options.aujourdhui ?? aujourdhuiParis();
  const reglages = options.reglages ?? (await lireReglages(base));
  const arret = etapesArret(reglages.arret);
  const periodes = await lignes<{
    id: string;
    quote_deadline: string;
    deadline_set_on: string;
    stage: EtapePeriode;
    status: StatutPrestation;
    inactive: number;
  }>(
    base,
    `SELECT p.id, p.quote_deadline, p.deadline_set_on, p.stage, sv.status,
            (sv.archived_at IS NOT NULL OR s.archived_at IS NOT NULL OR c.archived_at IS NOT NULL) AS inactive
       FROM service_periods p
       JOIN services sv ON sv.id = p.service_id
       JOIN sites s ON s.id = sv.site_id
       JOIN clients c ON c.id = s.client_id
      WHERE ${options.periodeId ? "p.id = ?" : "(p.quote_deadline >= ? OR p.id IN (SELECT period_id FROM reminders WHERE status = 'a_traiter'))"}`,
    [options.periodeId ?? ajouterJours(aujourdhui, -1)],
  );
  const bilan: BilanCalcul = { periodes: periodes.length, crees: 0, remplaces: 0, obsoletes: 0, sansObjet: 0 };

  for (const p of periodes) {
    const arretee = Boolean(p.inactive) || p.status !== "actif" || arret.includes(p.stage);
    if (arretee) {
      const r = await executer(base, `UPDATE reminders SET status = 'sans_objet', updated_at = UTC_TIMESTAMP(3) WHERE period_id = ? AND status = 'a_traiter'`, [p.id]);
      bilan.sansObjet += r.affectedRows;
      continue;
    }
    // Date limite modifiée : les rappels en attente de l'ancienne date deviennent obsolètes (ceux traités restent tels quels).
    const o = await executer(
      base,
      `UPDATE reminders SET status = 'obsolete', updated_at = UTC_TIMESTAMP(3) WHERE period_id = ? AND status = 'a_traiter' AND quote_deadline <> ?`,
      [p.id, p.quote_deadline],
    );
    bilan.obsoletes += o.affectedRows;

    for (const r of rappelsDus({
      limiteDevis: p.quote_deadline,
      limiteFixeeLe: p.deadline_set_on,
      delais: reglages.delaisRappels,
      rattrapage: reglages.rattrapage,
      aujourdhui,
    })) {
      // Clé unique : un rappel existant n'est jamais dupliqué (INSERT IGNORE ne crée rien s'il existe déjà).
      const insertion = await executer(
        base,
        `INSERT IGNORE INTO reminders (id, period_id, quote_deadline, offset_days, due_on, status, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, 'a_traiter', UTC_TIMESTAMP(3), UTC_TIMESTAMP(3))`,
        [randomUUID(), p.id, p.quote_deadline, r.delai, r.date],
      );
      if (insertion.affectedRows === 1) {
        bilan.crees += 1;
        continue;
      }
      // Déjà existant : s'il était obsolète ou sans objet et redevient valable, il repasse « à traiter ».
      // Un rappel traité, ignoré ou remplacé ne change jamais.
      const reprise = await executer(
        base,
        `UPDATE reminders SET status = 'a_traiter', updated_at = UTC_TIMESTAMP(3)
          WHERE period_id = ? AND quote_deadline = ? AND offset_days = ? AND status IN ('obsolete', 'sans_objet')`,
        [p.id, p.quote_deadline, r.delai],
      );
      bilan.crees += reprise.affectedRows;
    }

    // Un seul rappel en attente par période : le plus récent. Les plus anciens sont « remplacés ».
    const enAttente = await lignes<{ id: string }>(
      base,
      `SELECT id FROM reminders WHERE period_id = ? AND status = 'a_traiter' ORDER BY due_on DESC, offset_days`,
      [p.id],
    );
    if (enAttente.length > 1) {
      const anciens = enAttente.slice(1).map((r) => r.id);
      const r = await executer(
        base,
        `UPDATE reminders SET status = 'remplace', updated_at = UTC_TIMESTAMP(3) WHERE id IN (${anciens.map(() => "?").join(",")})`,
        anciens,
      );
      bilan.remplaces += r.affectedRows;
    }
  }
  return bilan;
}

// ── Tâche du matin ──────────────────────────────────────────────────────────

const VERROU = "comhugo_calcul_rappels";

export type ResultatTache =
  | { lance: true; bilan: BilanCalcul; aujourdhui: string }
  | { lance: false; raison: string };

/** Heure (0–23) à Paris. formatToParts évite le « 06 h » du format français. */
export function heureParis(maintenant: Date): number {
  const partie = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Paris", hour: "numeric", hourCycle: "h23" })
    .formatToParts(maintenant)
    .find((p) => p.type === "hour");
  return Number(partie?.value);
}

/**
 * Calcul quotidien, appelé chaque heure par le serveur : il ne s'exécute qu'une fois par jour,
 * à partir de l'heure réglée (rattrape une heure manquée), jamais deux fois en même temps (verrou).
 * `manuel` : lancé par Hugo depuis l'application, à toute heure.
 */
export async function lancerCalcul(
  base: Pool,
  options: { declenchement: "planifie" | "manuel"; maintenant?: Date } = { declenchement: "planifie" },
): Promise<ResultatTache> {
  const maintenant = options.maintenant ?? new Date();
  const aujourdhui = aujourdhuiParis(maintenant);
  const reglages = await lireReglages(base);
  if (options.declenchement === "planifie") {
    const heure = heureParis(maintenant);
    if (!Number.isInteger(heure) || heure < reglages.heureCalcul) return { lance: false, raison: `avant ${reglages.heureCalcul} h` };
    const [deja] = await lignes<{ id: number }>(
      base,
      "SELECT id FROM job_runs WHERE job = 'rappels' AND trigger_kind = 'planifie' AND run_date = ? AND status = 'reussi' LIMIT 1",
      [aujourdhui],
    );
    if (deja) return { lance: false, raison: "déjà fait aujourd'hui" };
  }

  const connexion = await base.getConnection();
  try {
    const [verrou] = await lignes<{ ok: number | null }>(connexion, "SELECT GET_LOCK(CONCAT(DATABASE(), ':', ?), 0) AS ok", [VERROU]);
    if (Number(verrou?.ok) !== 1) return { lance: false, raison: "calcul déjà en cours" };
    const execution = await executer(
      connexion,
      `INSERT INTO job_runs (job, trigger_kind, run_date, status, started_at) VALUES ('rappels', ?, ?, 'en_cours', UTC_TIMESTAMP(3))`,
      [options.declenchement, aujourdhui],
    );
    try {
      const bilan = await actualiserRappels(connexion, { aujourdhui, reglages });
      await executer(connexion, "UPDATE job_runs SET status = 'reussi', details = ?, finished_at = UTC_TIMESTAMP(3) WHERE id = ?", [
        JSON.stringify(bilan),
        execution.insertId,
      ]);
      return { lance: true, bilan, aujourdhui };
    } catch (erreur) {
      await executer(connexion, "UPDATE job_runs SET status = 'echec', details = ?, finished_at = UTC_TIMESTAMP(3) WHERE id = ?", [
        JSON.stringify({ erreur: String((erreur as Error).message ?? erreur).slice(0, 500) }),
        execution.insertId,
      ]);
      throw erreur;
    } finally {
      await lignes(connexion, "SELECT RELEASE_LOCK(CONCAT(DATABASE(), ':', ?))", [VERROU]);
    }
  } finally {
    connexion.release();
  }
}

export type Execution = { id: number; declenchement: string; jour: string; statut: string; details: Record<string, unknown> | null; debut: Date; fin: Date | null };

export async function dernieresExecutions(base: Requetable, limite = 10): Promise<Execution[]> {
  const resultat = await lignes<{ id: number; trigger_kind: string; run_date: string; status: string; details: unknown; started_at: Date; finished_at: Date | null }>(
    base,
    `SELECT id, trigger_kind, run_date, status, details, started_at, finished_at FROM job_runs WHERE job = 'rappels'
      ORDER BY id DESC LIMIT ${Math.min(Math.max(Math.trunc(limite), 1), 50)}`,
  );
  return resultat.map((l) => ({
    id: Number(l.id),
    declenchement: l.trigger_kind,
    jour: l.run_date,
    statut: l.status,
    details: (typeof l.details === "string" ? JSON.parse(l.details) : l.details) as Record<string, unknown> | null,
    debut: l.started_at,
    fin: l.finished_at,
  }));
}

// ── Lecture et traitement par Hugo ──────────────────────────────────────────

export type Rappel = {
  id: string;
  delai: number;
  date: string;
  limiteDevis: string;
  statut: StatutRappel;
  note: string | null;
  traiteLe: Date | null;
  creeLe: Date;
  periodeId: string;
  echeance: string;
  etape: EtapePeriode;
  ttc: number;
  prestationId: string;
  prestation: string;
  type: TypePrestation;
  siteId: string;
  siteNom: string;
  siteType: TypeSite | null;
  /** Version du logo du site (null : pas de logo). */
  siteLogo: string | null;
  clientId: string;
  clientNom: string;
};

const SELECTION = `
  SELECT r.*, p.ends_on, p.stage, p.price_ttc_cents, sv.id AS service_id, sv.kind, sv.label,
         s.id AS site_id, s.name AS site_name, s.site_type, ${SQL_VERSION_LOGO} AS logo_version, c.id AS client_id, c.name AS client_name
    FROM reminders r
    JOIN service_periods p ON p.id = r.period_id
    JOIN services sv ON sv.id = p.service_id
    JOIN sites s ON s.id = sv.site_id
    JOIN clients c ON c.id = s.client_id`;

type LigneRappel = {
  id: string;
  period_id: string;
  quote_deadline: string;
  offset_days: number;
  due_on: string;
  status: StatutRappel;
  note: string | null;
  handled_at: Date | null;
  created_at: Date;
  ends_on: string;
  stage: EtapePeriode;
  price_ttc_cents: number;
  service_id: string;
  kind: TypePrestation;
  label: string | null;
  site_id: string;
  site_name: string;
  site_type: TypeSite | null;
  logo_version: string | null;
  client_id: string;
  client_name: string;
};

const versRappel = (l: LigneRappel): Rappel => ({
  id: l.id,
  delai: Number(l.offset_days),
  date: l.due_on,
  limiteDevis: l.quote_deadline,
  statut: l.status,
  note: l.note,
  traiteLe: l.handled_at,
  creeLe: l.created_at,
  periodeId: l.period_id,
  echeance: l.ends_on,
  etape: l.stage,
  ttc: Number(l.price_ttc_cents),
  prestationId: l.service_id,
  prestation: l.label || TYPES_PRESTATION[l.kind],
  type: l.kind,
  siteId: l.site_id,
  siteNom: l.site_name,
  siteType: l.site_type,
  siteLogo: l.logo_version,
  clientId: l.client_id,
  clientNom: l.client_name,
});

/** Rappels à traiter (date limite la plus proche d'abord), ou l'historique complet. */
export async function listerRappels(base: Requetable, options: { historique?: boolean } = {}): Promise<Rappel[]> {
  const resultat = await lignes<LigneRappel>(
    base,
    options.historique
      ? `${SELECTION} ORDER BY r.updated_at DESC LIMIT 300`
      : `${SELECTION} WHERE r.status = 'a_traiter' AND sv.archived_at IS NULL AND s.archived_at IS NULL AND c.archived_at IS NULL
         ORDER BY r.quote_deadline, c.name LIMIT 500`,
  );
  return resultat.map(versRappel);
}

export async function listerRappelsPrestation(base: Requetable, prestationId: string): Promise<Rappel[]> {
  const resultat = await lignes<LigneRappel>(base, `${SELECTION} WHERE sv.id = ? ORDER BY r.due_on DESC, r.offset_days`, [prestationId]);
  return resultat.map(versRappel);
}

export async function compterRappelsATraiter(base: Requetable): Promise<number> {
  const [ligne] = await lignes<{ n: number }>(base, "SELECT COUNT(*) AS n FROM reminders WHERE status = 'a_traiter'");
  return Number(ligne?.n ?? 0);
}

/** Hugo indique qu'un rappel est traité (par exemple : client appelé) ou à ignorer. */
export async function traiterRappel(
  base: Requetable,
  id: string,
  decision: unknown,
  note: string,
  auteur: Auteur,
): Promise<ResultatMetier> {
  if (!estUuid(id)) return echec("Rappel introuvable.");
  if (decision !== "traite" && decision !== "ignore") return echec("Choix invalide.");
  const [rappel] = await lignes<LigneRappel>(base, `${SELECTION} WHERE r.id = ?`, [id]);
  if (!rappel) return echec("Rappel introuvable.");
  if (rappel.status !== "a_traiter") return echec("Ce rappel n'est plus à traiter.");
  const texte = note.trim().slice(0, 500) || null;
  const maj = await executer(
    base,
    `UPDATE reminders SET status = ?, note = ?, handled_by = ?, handled_at = UTC_TIMESTAMP(3), updated_at = UTC_TIMESTAMP(3)
      WHERE id = ? AND status = 'a_traiter'`,
    [decision, texte, auteur.userId, id],
  );
  if (maj.affectedRows !== 1) return echec("Ce rappel n'est plus à traiter.");
  const r = versRappel(rappel);
  await journaliser(base, {
    ...auteur,
    action: decision === "traite" ? "rappel_traite" : "rappel_ignore",
    entite: { type: "rappel", id },
    details: { libelle: `J-${r.delai} · ${r.prestation}`, client_id: r.clientId, service_id: r.prestationId, note: texte },
  });
  return { ok: true };
}
