import { randomUUID } from "node:crypto";
import type { Pool } from "mysql2/promise";
import { z } from "zod";
import { journaliser } from "@/lib/auth/commun";
import { executer, lignes, transaction, type Requetable } from "@/lib/db";
import { ajouterJours, aujourdhuiParis, echeanceParDefaut } from "./dates";
import { lireFormule } from "./formules";
import {
  ETAPES_PERIODE,
  inclutHebergement,
  inclutMaintenance,
  STATUTS_PRESTATION,
  TYPES_PRESTATION,
  type EtapePeriode,
  type StatutPrestation,
  type TypePrestation,
  type TypeSite,
} from "./libelles";
import { calculerTtc, parserMontant, parserTaux, tauxSaisie } from "./montants";
import { actualiserRappels } from "./rappels";
import { lireReglages } from "./reglages";
import { etatPeriode, type EtatPeriode } from "./renouvellements";
import { lireSite } from "./sites";
import {
  analyser,
  champsModifies,
  cleNom,
  dateFacultative,
  dateValide,
  echec,
  estUuid,
  formaterDate,
  MESSAGE_CORRECTIONS,
  motifRecherche,
  texteLibre,
  type Auteur,
  type ErreursChamps,
  type ResultatMetier,
} from "./validation";

/**
 * Prestations (hébergement, domaine, maintenance…) et leurs périodes annuelles.
 * Chaque période porte DEUX dates distinctes : l'échéance technique et la date limite de signature du devis.
 */

const cles = <T extends string>(o: Record<T, string>) => Object.keys(o) as [T, ...T[]];

// ── Types ───────────────────────────────────────────────────────────────────

export type Periode = {
  id: string;
  prestationId: string;
  debut: string;
  echeance: string;
  limiteDevis: string;
  ht: number;
  taux: number;
  ttc: number;
  etape: EtapePeriode;
  notes: string | null;
  creeLe: Date;
};

export type Prestation = {
  id: string;
  type: TypePrestation;
  intitule: string | null;
  /** Intitulé s'il existe, sinon le type. */
  libelle: string;
  formuleId: string | null;
  formuleNom: string | null;
  /** Niveau de la formule : 1 Essentielle, 2 Classique, 3 Premium. */
  formuleNiveau: number | null;
  description: string | null;
  debutContrat: string | null;
  statut: StatutPrestation;
  notes: string | null;
  archiveLe: Date | null;
  creeLe: Date;
  siteId: string;
  siteNom: string;
  siteUrl: string;
  siteType: TypeSite | null;
  siteArchive: boolean;
  clientId: string;
  clientNom: string;
  clientArchive: boolean;
  /** Période la plus récente (celle qui court ou qui vient de se terminer). */
  periode: Periode | null;
  etat: EtatPeriode | null;
};

type LignePrestation = {
  id: string;
  site_id: string;
  kind: TypePrestation;
  label: string | null;
  plan_id: string | null;
  plan_name: string | null;
  plan_level: number | null;
  description: string | null;
  started_on: string | null;
  status: StatutPrestation;
  notes: string | null;
  archived_at: Date | null;
  created_at: Date;
  site_name: string;
  site_url: string;
  site_type: TypeSite | null;
  site_archived: number;
  client_id: string;
  client_name: string;
  client_archived: number;
  p_id: string | null;
  p_starts_on: string | null;
  p_ends_on: string | null;
  p_quote_deadline: string | null;
  p_price_ht_cents: number | null;
  p_vat_rate_bp: number | null;
  p_price_ttc_cents: number | null;
  p_stage: EtapePeriode | null;
  p_notes: string | null;
  p_created_at: Date | null;
};

const SELECTION = `
  SELECT sv.*, mp.name AS plan_name, mp.level AS plan_level,
         s.name AS site_name, s.url AS site_url, s.site_type, s.archived_at IS NOT NULL AS site_archived,
         c.id AS client_id, c.name AS client_name, c.archived_at IS NOT NULL AS client_archived,
         p.id AS p_id, p.starts_on AS p_starts_on, p.ends_on AS p_ends_on, p.quote_deadline AS p_quote_deadline,
         p.price_ht_cents AS p_price_ht_cents, p.vat_rate_bp AS p_vat_rate_bp, p.price_ttc_cents AS p_price_ttc_cents,
         p.stage AS p_stage, p.notes AS p_notes, p.created_at AS p_created_at
    FROM services sv
    JOIN sites s ON s.id = sv.site_id
    JOIN clients c ON c.id = s.client_id
    LEFT JOIN maintenance_plans mp ON mp.id = sv.plan_id
    LEFT JOIN service_periods p ON p.id = (
      SELECT p2.id FROM service_periods p2 WHERE p2.service_id = sv.id ORDER BY p2.starts_on DESC LIMIT 1)`;

function versPrestation(l: LignePrestation, aujourdhui: string): Prestation {
  const periode: Periode | null = l.p_id
    ? {
        id: l.p_id,
        prestationId: l.id,
        debut: l.p_starts_on!,
        echeance: l.p_ends_on!,
        limiteDevis: l.p_quote_deadline!,
        ht: Number(l.p_price_ht_cents),
        taux: Number(l.p_vat_rate_bp),
        ttc: Number(l.p_price_ttc_cents),
        etape: l.p_stage!,
        notes: l.p_notes,
        creeLe: l.p_created_at!,
      }
    : null;
  return {
    id: l.id,
    type: l.kind,
    intitule: l.label,
    libelle: l.label || TYPES_PRESTATION[l.kind],
    formuleId: l.plan_id,
    formuleNom: l.plan_name,
    formuleNiveau: l.plan_level === null ? null : Number(l.plan_level),
    description: l.description,
    debutContrat: l.started_on,
    statut: l.status,
    notes: l.notes,
    archiveLe: l.archived_at,
    creeLe: l.created_at,
    siteId: l.site_id,
    siteNom: l.site_name,
    siteUrl: l.site_url,
    siteType: l.site_type,
    siteArchive: Boolean(l.site_archived),
    clientId: l.client_id,
    clientNom: l.client_name,
    clientArchive: Boolean(l.client_archived),
    periode,
    etat: periode ? etatPeriode(periode, aujourdhui) : null,
  };
}

type LignePeriode = {
  id: string;
  service_id: string;
  starts_on: string;
  ends_on: string;
  quote_deadline: string;
  price_ht_cents: number;
  vat_rate_bp: number;
  price_ttc_cents: number;
  stage: EtapePeriode;
  notes: string | null;
  created_at: Date;
};

const versPeriode = (l: LignePeriode): Periode => ({
  id: l.id,
  prestationId: l.service_id,
  debut: l.starts_on,
  echeance: l.ends_on,
  limiteDevis: l.quote_deadline,
  ht: Number(l.price_ht_cents),
  taux: Number(l.vat_rate_bp),
  ttc: Number(l.price_ttc_cents),
  etape: l.stage,
  notes: l.notes,
  creeLe: l.created_at,
});

// ── Lecture ─────────────────────────────────────────────────────────────────

export async function lirePrestation(base: Requetable, id: string, aujourdhui = aujourdhuiParis()): Promise<Prestation | null> {
  if (!estUuid(id)) return null;
  const [ligne] = await lignes<LignePrestation>(base, `${SELECTION} WHERE sv.id = ?`, [id]);
  return ligne ? versPrestation(ligne, aujourdhui) : null;
}

/** Prestations des sites d'un client (fiche client). */
export async function listerPrestationsClient(base: Requetable, clientId: string, aujourdhui = aujourdhuiParis()) {
  const resultat = await lignes<LignePrestation>(
    base,
    `${SELECTION} WHERE s.client_id = ? ORDER BY sv.archived_at IS NOT NULL, sv.status = 'resilie', p.ends_on, sv.created_at`,
    [clientId],
  );
  return resultat.map((l) => versPrestation(l, aujourdhui));
}

/** Prestations d'un site (fiche du site) : en cours d'abord, puis résiliées, puis archivées. */
export async function listerPrestationsSite(base: Requetable, siteId: string, aujourdhui = aujourdhuiParis()) {
  if (!estUuid(siteId)) return [];
  const resultat = await lignes<LignePrestation>(
    base,
    `${SELECTION} WHERE sv.site_id = ? ORDER BY sv.archived_at IS NOT NULL, sv.status <> 'actif', p.ends_on, sv.created_at`,
    [siteId],
  );
  return resultat.map((l) => versPrestation(l, aujourdhui));
}

export type FiltresPrestations = {
  recherche?: string;
  type?: TypePrestation | null;
  /** Masque les prestations résiliées ou suspendues sauf demande. */
  toutes?: boolean;
  archives?: boolean;
};

/** Toutes les prestations, de l'échéance la plus proche à la plus lointaine. */
export async function listerPrestations(base: Requetable, filtres: FiltresPrestations = {}, aujourdhui = aujourdhuiParis()) {
  const recherche = (filtres.recherche ?? "").trim().slice(0, 100);
  const motif = motifRecherche(recherche);
  const resultat = await lignes<LignePrestation>(
    base,
    `${SELECTION}
      WHERE (? = 1 OR (sv.archived_at IS NULL AND s.archived_at IS NULL AND c.archived_at IS NULL))
        AND (? = 1 OR sv.status = 'actif')
        AND (? = '' OR sv.kind = ?)
        AND (? = '' OR sv.label LIKE ? OR s.name LIKE ? OR s.url LIKE ? OR c.name LIKE ? OR mp.name LIKE ?)
      ORDER BY p.ends_on IS NULL, p.ends_on, c.name
      LIMIT 1000`,
    [filtres.archives ? 1 : 0, filtres.toutes ? 1 : 0, filtres.type ?? "", filtres.type ?? "", recherche, motif, motif, motif, motif, motif],
  );
  return resultat.map((l) => versPrestation(l, aujourdhui));
}

export async function listerPeriodes(base: Requetable, prestationId: string): Promise<Periode[]> {
  const resultat = await lignes<LignePeriode>(base, "SELECT * FROM service_periods WHERE service_id = ? ORDER BY starts_on DESC", [
    prestationId,
  ]);
  return resultat.map(versPeriode);
}

export async function lirePeriode(base: Requetable, id: string): Promise<Periode | null> {
  if (!estUuid(id)) return null;
  const [ligne] = await lignes<LignePeriode>(base, "SELECT * FROM service_periods WHERE id = ?", [id]);
  return ligne ? versPeriode(ligne) : null;
}

/** Prestations actives par site, comprenant l'hébergement ou le domaine (repère vert). */
export const comprendHebergement = (p: Pick<Prestation, "type" | "statut" | "archiveLe">) =>
  inclutHebergement(p.type) && p.statut !== "resilie" && !p.archiveLe;

// ── Contrôles des saisies ───────────────────────────────────────────────────

const champMontant = (obligatoire: string | null) =>
  z
    .string()
    .trim()
    .superRefine((v, ctx) => {
      if (v === "" && obligatoire) ctx.addIssue({ code: "custom", message: obligatoire });
      else if (v !== "" && parserMontant(v) === null) ctx.addIssue({ code: "custom", message: "Montant invalide (exemple : 120 ou 120,50)." });
    })
    .transform((v) => (v === "" ? null : parserMontant(v)));

const schemaPrestation = z
  .object({
    type: z.enum(cles(TYPES_PRESTATION), { message: "Choisissez le type de prestation." }),
    intitule: texteLibre(200),
    formule: z
      .string()
      .trim()
      .refine((v) => v === "" || estUuid(v), "Formule invalide.")
      .transform((v) => (v === "" ? null : v)),
    description: texteLibre(10000),
    debut_contrat: dateFacultative,
    statut: z.enum(cles(STATUTS_PRESTATION), { message: "Choisissez un statut." }),
    notes: texteLibre(5000),
  })
  .superRefine((v, ctx) => {
    if (v.type === "autre" && !v.intitule)
      ctx.addIssue({ code: "custom", path: ["intitule"], message: "Donnez un intitulé à cette prestation." });
    if (v.formule && !inclutMaintenance(v.type))
      ctx.addIssue({ code: "custom", path: ["formule"], message: "Une formule ne s'applique qu'aux prestations avec maintenance." });
  });

const schemaPeriode = (delaiDevisJours: number) =>
  z
  .object({
    debut: z.string().trim().refine(dateValide, "Indiquez une date de début valide."),
    echeance: dateFacultative,
    limite_devis: dateFacultative,
    ht: champMontant(null),
    tva: z
      .string()
      .trim()
      .refine((v) => parserTaux(v) !== null, "Taux invalide (exemple : 20 ou 5,5).")
      .transform((v) => parserTaux(v)!),
    notes_periode: texteLibre(5000),
  })
  .transform((v) => {
    // Échéance par défaut : un an après le début ; date limite par défaut : 30 jours avant l'échéance.
    const echeance = v.echeance ?? (dateValide(v.debut) ? echeanceParDefaut(v.debut) : v.debut);
    return { ...v, echeance, limite_devis: v.limite_devis ?? ajouterJours(echeance, -delaiDevisJours) };
  })
  .superRefine((v, ctx) => {
    if (v.echeance <= v.debut) ctx.addIssue({ code: "custom", path: ["echeance"], message: "L'échéance doit être après le début." });
    else if (v.limite_devis > v.echeance)
      ctx.addIssue({ code: "custom", path: ["limite_devis"], message: "La date limite de signature doit précéder l'échéance." });
    else if (v.limite_devis < v.debut)
      ctx.addIssue({ code: "custom", path: ["limite_devis"], message: "La date limite de signature doit se situer pendant la période." });
  });

export type ValeursPeriode = z.output<ReturnType<typeof schemaPeriode>>;

const schemaEtape = z.enum(cles(ETAPES_PERIODE), { message: "Choisissez une étape." });

/** Contrôles qui demandent la base : site, formule, doublon. */
async function controlerPrestation(
  base: Requetable,
  siteId: string,
  v: z.output<typeof schemaPrestation>,
  saufId: string | null,
): Promise<{ erreur: string | null; champs: ErreursChamps; siteType: TypeSite | null; prixFormule: number | null }> {
  const champs: ErreursChamps = {};
  const site = await lireSite(base, siteId);
  if (!site) return { erreur: "Site introuvable.", champs, siteType: null, prixFormule: null };
  if (site.clientArchive) return { erreur: "Ce client est archivé : restaurez-le pour modifier ses prestations.", champs, siteType: null, prixFormule: null };
  if (site.archiveLe) return { erreur: "Ce site est archivé : restaurez-le pour modifier ses prestations.", champs, siteType: null, prixFormule: null };

  if (site.reseau && inclutMaintenance(v.type) && v.statut !== "resilie")
    champs.type = `Dans un réseau multisite, la maintenance est commune : ajoutez-la sur le site principal (« ${site.reseauNom} »).`;

  let prixFormule: number | null = null;
  if (v.formule) {
    const formule = await lireFormule(base, v.formule);
    if (!formule) champs.formule = "Formule introuvable.";
    else if (site.type_site && site.type_site !== "autre" && formule.typeSite !== site.type_site)
      champs.formule = `Cette formule est prévue pour les sites ${formule.typeSite === "vitrine" ? "vitrines" : "e-commerce"}.`;
    else prixFormule = formule.prix;
  }

  const existantes = await lignes<{ id: string; kind: TypePrestation; label: string | null }>(
    base,
    "SELECT id, kind, label FROM services WHERE site_id = ? AND id <> ? AND archived_at IS NULL AND status <> 'resilie'",
    [siteId, saufId ?? ""],
  );
  const doublon = existantes.find((e) => e.kind === v.type && cleNom(e.label ?? "") === cleNom(v.intitule ?? ""));
  if (doublon)
    champs[v.intitule ? "intitule" : "type"] = `Ce site a déjà cette prestation (« ${doublon.label || TYPES_PRESTATION[doublon.kind]} »).`;
  return { erreur: null, champs, siteType: site.type_site, prixFormule };
}

/** Une autre période de la même prestation chevauche-t-elle ces dates ? */
async function chevauchement(base: Requetable, prestationId: string, v: ValeursPeriode, saufId: string | null) {
  const [autre] = await lignes<{ starts_on: string; ends_on: string }>(
    base,
    `SELECT starts_on, ends_on FROM service_periods
      WHERE service_id = ? AND id <> ? AND starts_on <= ? AND ends_on >= ? LIMIT 1`,
    [prestationId, saufId ?? "", v.echeance, v.debut],
  );
  return autre ? `Ces dates chevauchent la période du ${formaterDate(autre.starts_on)} au ${formaterDate(autre.ends_on)}.` : null;
}

function fusionner(...analyses: ({ ok: true } | { ok: false; champs: ErreursChamps })[]): ErreursChamps | null {
  const champs = Object.assign({}, ...analyses.map((a) => (a.ok ? {} : a.champs))) as ErreursChamps;
  return Object.keys(champs).length ? champs : null;
}

// ── Prestations ─────────────────────────────────────────────────────────────

/** Crée la prestation et sa première période, ensemble (tout ou rien). */
export async function creerPrestation(
  base: Pool,
  siteId: string,
  donnees: Record<string, unknown>,
  auteur: Auteur,
): Promise<ResultatMetier<{ id: string }>> {
  if (!estUuid(siteId)) return echec("Site introuvable.");
  // Valeurs par défaut quand le champ est absent ou vide : prestation active, TVA et délai des réglages.
  const reglages = await lireReglages(base);
  const a = analyser(schemaPrestation, { ...donnees, statut: donnees.statut || "actif" });
  const p = analyser(schemaPeriode(reglages.delaiDevisJours), { ...donnees, tva: donnees.tva || tauxSaisie(reglages.tvaDefaut) });
  const erreurs = fusionner(a, p);
  if (erreurs || !a.ok || !p.ok) return echec(MESSAGE_CORRECTIONS, erreurs ?? {});
  const v = a.valeurs;
  const periode = p.valeurs;
  const controle = await controlerPrestation(base, siteId, v, null);
  if (controle.erreur) return echec(controle.erreur);
  const ht = periode.ht ?? controle.prixFormule;
  if (ht === null) controle.champs.ht = v.formule ? "Indiquez le tarif : la formule n'a pas encore de tarif." : "Indiquez le tarif annuel HT.";
  if (Object.keys(controle.champs).length) return echec(Object.values(controle.champs)[0], controle.champs);

  const id = randomUUID();
  const periodeId = randomUUID();
  const etape = schemaEtape.safeParse(donnees.etape).success ? (donnees.etape as EtapePeriode) : "en_cours";
  await transaction(base, async (cx) => {
    await executer(
      cx,
      `INSERT INTO services (id, site_id, kind, label, plan_id, description, started_on, status, notes, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, UTC_TIMESTAMP(3), UTC_TIMESTAMP(3))`,
      [id, siteId, v.type, v.intitule, v.formule, v.description, v.debut_contrat ?? periode.debut, v.statut, v.notes],
    );
    await insererPeriode(cx, periodeId, id, { ...periode, ht: ht! }, etape);
    const site = await lireSite(cx, siteId);
    await journaliser(cx, {
      ...auteur,
      action: "prestation_creee",
      entite: { type: "prestation", id },
      details: { libelle: v.intitule || TYPES_PRESTATION[v.type], client_id: site?.clientId, service_id: id, echeance: periode.echeance },
    });
  });
  await actualiserRappels(base, { periodeId });
  return { ok: true, id };
}

async function insererPeriode(base: Requetable, id: string, prestationId: string, v: ValeursPeriode & { ht: number }, etape: EtapePeriode) {
  await executer(
    base,
    `INSERT INTO service_periods (id, service_id, starts_on, ends_on, quote_deadline, deadline_set_on, price_ht_cents, vat_rate_bp,
                                  price_ttc_cents, stage, notes, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, UTC_TIMESTAMP(3), UTC_TIMESTAMP(3))`,
    [id, prestationId, v.debut, v.echeance, v.limite_devis, aujourdhuiParis(), v.ht, v.tva, calculerTtc(v.ht, v.tva), etape, v.notes_periode],
  );
}

/** Refus si la prestation (ou son site, son client) ne peut pas être modifiée. */
function nonModifiable(p: Prestation): string | null {
  if (p.clientArchive) return "Ce client est archivé : restaurez-le pour modifier ses prestations.";
  if (p.siteArchive) return "Ce site est archivé : restaurez-le pour modifier ses prestations.";
  if (p.archiveLe) return "Cette prestation est archivée : restaurez-la pour la modifier.";
  return null;
}

const detailsJournal = (p: Prestation, autres: Record<string, unknown> = {}) => ({
  libelle: p.libelle,
  client_id: p.clientId,
  service_id: p.id,
  ...autres,
});

export async function modifierPrestation(
  base: Requetable,
  id: string,
  donnees: Record<string, unknown>,
  auteur: Auteur,
): Promise<ResultatMetier> {
  const prestation = await lirePrestation(base, id);
  if (!prestation) return echec("Prestation introuvable.");
  const refus = nonModifiable(prestation);
  if (refus) return echec(refus);
  const analyse = analyser(schemaPrestation, donnees);
  if (!analyse.ok) return analyse;
  const v = analyse.valeurs;
  const controle = await controlerPrestation(base, prestation.siteId, v, id);
  if (controle.erreur) return echec(controle.erreur);
  if (Object.keys(controle.champs).length) return echec(Object.values(controle.champs)[0], controle.champs);

  const avant = {
    type: prestation.type,
    intitule: prestation.intitule,
    formule: prestation.formuleId,
    description: prestation.description,
    debut_contrat: prestation.debutContrat,
    statut: prestation.statut,
    notes: prestation.notes,
  };
  const modifies = champsModifies(avant, v);
  if (modifies.length === 0) return { ok: true };
  await executer(
    base,
    `UPDATE services SET kind = ?, label = ?, plan_id = ?, description = ?, started_on = ?, status = ?, notes = ?,
            updated_at = UTC_TIMESTAMP(3) WHERE id = ?`,
    [v.type, v.intitule, v.formule, v.description, v.debut_contrat, v.statut, v.notes, id],
  );
  await journaliser(base, {
    ...auteur,
    action: "prestation_modifiee",
    entite: { type: "prestation", id },
    details: detailsJournal(prestation, { libelle: v.intitule || TYPES_PRESTATION[v.type], champs: modifies }),
  });
  await recalculerPrestation(base, id);
  return { ok: true };
}

async function changerArchivage(base: Requetable, id: string, archiver: boolean, auteur: Auteur): Promise<ResultatMetier> {
  const prestation = await lirePrestation(base, id);
  if (!prestation) return echec("Prestation introuvable.");
  if (prestation.clientArchive || prestation.siteArchive) return echec(nonModifiable(prestation)!);
  if (!archiver) {
    const autre = await controlerPrestation(
      base,
      prestation.siteId,
      { type: prestation.type, intitule: prestation.intitule, formule: null, description: null, debut_contrat: null, statut: prestation.statut, notes: null },
      id,
    );
    if (prestation.statut !== "resilie" && Object.keys(autre.champs).length)
      return echec(`Impossible de restaurer : ${Object.values(autre.champs)[0].charAt(0).toLowerCase()}${Object.values(autre.champs)[0].slice(1)}`);
  }
  const maj = await executer(
    base,
    archiver
      ? "UPDATE services SET archived_at = UTC_TIMESTAMP(3), updated_at = UTC_TIMESTAMP(3) WHERE id = ? AND archived_at IS NULL"
      : "UPDATE services SET archived_at = NULL, updated_at = UTC_TIMESTAMP(3) WHERE id = ? AND archived_at IS NOT NULL",
    [id],
  );
  if (maj.affectedRows === 1)
    await journaliser(base, {
      ...auteur,
      action: archiver ? "prestation_archivee" : "prestation_restauree",
      entite: { type: "prestation", id },
      details: detailsJournal(prestation),
    });
  await recalculerPrestation(base, id);
  return { ok: true };
}

export const archiverPrestation = (base: Requetable, id: string, auteur: Auteur) => changerArchivage(base, id, true, auteur);
export const restaurerPrestation = (base: Requetable, id: string, auteur: Auteur) => changerArchivage(base, id, false, auteur);

// ── Périodes ────────────────────────────────────────────────────────────────

/** Modifie les dates, le tarif ou la TVA d'une période. */
export async function modifierPeriode(
  base: Requetable,
  periodeId: string,
  donnees: Record<string, unknown>,
  auteur: Auteur,
): Promise<ResultatMetier> {
  const periode = await lirePeriode(base, periodeId);
  if (!periode) return echec("Période introuvable.");
  const prestation = (await lirePrestation(base, periode.prestationId))!;
  const refus = nonModifiable(prestation);
  if (refus) return echec(refus);
  const analyse = analyser(schemaPeriode((await lireReglages(base)).delaiDevisJours), donnees);
  if (!analyse.ok) return analyse;
  const v = analyse.valeurs;
  if (v.ht === null) return echec(MESSAGE_CORRECTIONS, { ht: "Indiquez le tarif annuel HT." });
  const conflit = await chevauchement(base, periode.prestationId, v, periodeId);
  if (conflit) return echec(conflit, { debut: conflit });

  const avant = {
    debut: periode.debut,
    echeance: periode.echeance,
    limite_devis: periode.limiteDevis,
    ht: periode.ht,
    tva: periode.taux,
    notes_periode: periode.notes,
  };
  const modifies = champsModifies(avant, v);
  if (modifies.length === 0) return { ok: true };
  await executer(
    base,
    `UPDATE service_periods SET starts_on = ?, ends_on = ?, quote_deadline = ?,
            deadline_set_on = IF(quote_deadline <> ?, ?, deadline_set_on), price_ht_cents = ?, vat_rate_bp = ?,
            price_ttc_cents = ?, notes = ?, updated_at = UTC_TIMESTAMP(3) WHERE id = ?`,
    [v.debut, v.echeance, v.limite_devis, v.limite_devis, aujourdhuiParis(), v.ht, v.tva, calculerTtc(v.ht, v.tva), v.notes_periode, periodeId],
  );
  await journaliser(base, {
    ...auteur,
    action: "periode_modifiee",
    entite: { type: "periode", id: periodeId },
    details: detailsJournal(prestation, { champs: modifies, echeance: v.echeance, ancienne_limite: periode.limiteDevis, limite: v.limite_devis }),
  });
  // Date limite modifiée : rappels en attente réévalués tout de suite (anciens obsolètes, nouveaux calculés).
  await actualiserRappels(base, { periodeId });
  return { ok: true };
}

/** Change l'étape du renouvellement (devis envoyé, confirmé, résilié…). */
export async function changerEtape(base: Requetable, periodeId: string, etape: unknown, auteur: Auteur): Promise<ResultatMetier> {
  const periode = await lirePeriode(base, periodeId);
  if (!periode) return echec("Période introuvable.");
  const prestation = (await lirePrestation(base, periode.prestationId))!;
  const refus = nonModifiable(prestation);
  if (refus) return echec(refus);
  const analyse = schemaEtape.safeParse(etape);
  if (!analyse.success) return echec("Choisissez une étape.");
  if (analyse.data === periode.etape) return { ok: true };
  await executer(base, "UPDATE service_periods SET stage = ?, updated_at = UTC_TIMESTAMP(3) WHERE id = ?", [analyse.data, periodeId]);
  await journaliser(base, {
    ...auteur,
    action: "etape_modifiee",
    entite: { type: "periode", id: periodeId },
    details: detailsJournal(prestation, { avant: periode.etape, apres: analyse.data, echeance: periode.echeance }),
  });
  await actualiserRappels(base, { periodeId });
  return { ok: true };
}

/** Valeurs proposées pour renouveler : l'année suivante, même tarif et même TVA. */
export function propositionRenouvellement(derniere: Periode, delaiDevisJours: number) {
  const debut = ajouterJours(derniere.echeance, 1);
  const echeance = echeanceParDefaut(debut);
  return { debut, echeance, limiteDevis: ajouterJours(echeance, -delaiDevisJours), ht: derniere.ht, taux: derniere.taux };
}

/**
 * Renouvellement annuel : crée la période suivante (dupliquée de la dernière, modifiable) et marque la dernière
 * comme « renouvellement confirmé ». Refusé si la prestation est résiliée ou si la période suivante existe déjà.
 */
export async function renouveler(
  base: Pool,
  prestationId: string,
  donnees: Record<string, unknown>,
  auteur: Auteur,
): Promise<ResultatMetier<{ id: string }>> {
  const prestation = await lirePrestation(base, prestationId);
  if (!prestation) return echec("Prestation introuvable.");
  const refus = nonModifiable(prestation);
  if (refus) return echec(refus);
  if (prestation.statut === "resilie") return echec("Cette prestation est résiliée : elle ne peut pas être renouvelée.");
  const derniere = prestation.periode;
  if (!derniere) return echec("Aucune période à renouveler.");
  if (derniere.etape === "resilie") return echec("La dernière période est marquée « résiliée » : changez son étape pour la renouveler.");
  const analyse = analyser(schemaPeriode((await lireReglages(base)).delaiDevisJours), donnees);
  if (!analyse.ok) return analyse;
  const v = analyse.valeurs;
  if (v.ht === null) return echec(MESSAGE_CORRECTIONS, { ht: "Indiquez le tarif annuel HT." });
  if (v.debut <= derniere.echeance)
    return echec(MESSAGE_CORRECTIONS, { debut: `La nouvelle période doit commencer après le ${formaterDate(derniere.echeance)}.` });
  const conflit = await chevauchement(base, prestationId, v, null);
  if (conflit) return echec(conflit, { debut: conflit });

  const id = randomUUID();
  try {
    await transaction(base, async (cx) => {
      // Verrou : deux renouvellements simultanés ne peuvent pas créer deux périodes.
      const [verrou] = await lignes<{ id: string }>(
        cx,
        "SELECT id FROM service_periods WHERE service_id = ? ORDER BY starts_on DESC LIMIT 1 FOR UPDATE",
        [prestationId],
      );
      if (verrou?.id !== derniere.id) throw new ErreurConcurrence();
      await insererPeriode(cx, id, prestationId, { ...v, ht: v.ht! }, "en_cours");
      if (derniere.etape !== "confirme")
        await executer(cx, "UPDATE service_periods SET stage = 'confirme', updated_at = UTC_TIMESTAMP(3) WHERE id = ?", [derniere.id]);
      await journaliser(cx, {
        ...auteur,
        action: "prestation_renouvelee",
        entite: { type: "periode", id },
        details: detailsJournal(prestation, { echeance: v.echeance, precedente: derniere.echeance }),
      });
    });
  } catch (erreur) {
    if (erreur instanceof ErreurConcurrence) return echec("Cette prestation vient déjà d'être renouvelée.");
    if ((erreur as { code?: string }).code === "ER_DUP_ENTRY") return echec("Une période commence déjà à cette date.");
    throw erreur;
  }
  await actualiserRappels(base, { periodeId: derniere.id });
  await actualiserRappels(base, { periodeId: id });
  return { ok: true, id };
}

class ErreurConcurrence extends Error {}

/** Rappels de toutes les périodes d'une prestation (après un changement de statut ou un archivage). */
async function recalculerPrestation(base: Requetable, prestationId: string) {
  for (const periode of await listerPeriodes(base, prestationId)) await actualiserRappels(base, { periodeId: periode.id });
}

// ── Tableau de bord ─────────────────────────────────────────────────────────

export type ComptesRenouvellements = {
  aVenir60: number;
  devisEnAttente: number;
  signatureDepassee: number;
  expires: number;
  hebergements: number;
};

/** Chiffres de l'accueil, calculés sur les prestations actives et leur dernière période. */
export async function compterRenouvellements(base: Requetable, aujourdhui = aujourdhuiParis()): Promise<ComptesRenouvellements> {
  const prestations = await listerPrestations(base, {}, aujourdhui);
  const ouvertes = prestations.filter((p) => p.etat && !p.etat.regle);
  return {
    aVenir60: ouvertes.filter((p) => p.etat!.joursAvantEcheance >= 0 && p.etat!.joursAvantEcheance <= 60).length,
    devisEnAttente: ouvertes.filter((p) => p.periode!.etape === "devis_envoye").length,
    signatureDepassee: ouvertes.filter((p) => p.etat!.alerte === "Date limite de signature dépassée").length,
    expires: ouvertes.filter((p) => p.etat!.code === "expire").length,
    hebergements: prestations.filter((p) => inclutHebergement(p.type)).length,
  };
}
