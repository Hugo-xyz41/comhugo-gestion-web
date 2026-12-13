import { randomUUID } from "node:crypto";
import type { Pool } from "mysql2/promise";
import { z } from "zod";
import { journaliser } from "@/lib/auth/commun";
import { executer, lignes, transaction, type Requetable } from "@/lib/db";
import { creerClient } from "./clients";
import { creerContact } from "./contacts";
import { historiqueEntite } from "./historique";
import { ajouterAns, ajouterJours, aujourdhuiParis, joursEntre } from "./dates";
import {
  BASES_LEGALES,
  RAISONS_OPPOSITION,
  STATUTS_PROSPECT,
  STATUTS_RELANCE,
  TYPES_SITE,
  type BaseLegale,
  type RaisonOpposition,
  type StatutProspect,
  type TypeSite,
} from "./libelles";
import { lireReglages } from "./reglages";
import { creerSite } from "./sites";
import {
  analyser,
  champsModifies,
  cleNom,
  cleUrl,
  dateValide,
  echec,
  emailFacultatif,
  estUuid,
  motifRecherche,
  normaliserUrl,
  telephoneFacultatif,
  texteLibre,
  texteObligatoire,
  type Auteur,
  type ResultatMetier,
} from "./validation";

/**
 * Prospection (RGPD) : chaque prospect porte sa provenance, sa date de collecte et sa base légale.
 * Les relances sont seulement proposées (J+7, J+15, J+30 par défaut après le premier contact) : Hugo les prépare et les envoie.
 * La liste d'opposition est vérifiée avant chaque envoi d'e-mail (voir emails.ts).
 */

export { STATUTS_PROSPECT, BASES_LEGALES, RAISONS_OPPOSITION, type StatutProspect };

/** Durée de conservation recommandée par la CNIL pour un prospect sans réponse. */
export const CONSERVATION_ANS = 3;

/** Statuts que Hugo choisit lui-même ; « gagné » et « opposition » passent par leur bouton. */
export const STATUTS_SAISIS = ["a_contacter", "contacte", "interesse", "devis_envoye", "perdu"] as const;

const dateObligatoire = (message: string) => z.string().trim().refine(dateValide, message);
const siteFacultatif = z
  .string()
  .trim()
  .max(500, "500 caractères au maximum.")
  .transform((v, ctx) => {
    if (v === "") return null;
    const url = normaliserUrl(v);
    if (!url) {
      ctx.addIssue({ code: "custom", message: "Adresse invalide (exemple : https://www.exemple.fr)." });
      return z.NEVER;
    }
    return url;
  });

const schemaProspect = (aujourdhui: string) =>
  z
    .object({
      entreprise: texteObligatoire(200, "Indiquez le nom de l'entreprise."),
      prenom: texteLibre(100),
      nom: texteLibre(100),
      fonction: texteLibre(100),
      email: emailFacultatif,
      telephone: telephoneFacultatif,
      site: siteFacultatif,
      activite: texteLibre(150),
      technologie: texteLibre(150),
      ville: texteLibre(100),
      statut: z.enum(STATUTS_SAISIS, { message: "Choisissez un statut." }),
      provenance: texteObligatoire(255, "Indiquez d'où vient cette information (obligatoire, RGPD)."),
      collecte: dateObligatoire("Indiquez la date de collecte.").refine((v) => v <= aujourdhui, "La date de collecte ne peut pas être dans le futur."),
      base_legale: z.enum(Object.keys(BASES_LEGALES) as [BaseLegale, ...BaseLegale[]], { message: "Choisissez la base légale." }),
      premier_contact: z
        .string()
        .trim()
        .refine((v) => v === "" || dateValide(v), "Date invalide.")
        .refine((v) => v === "" || v <= aujourdhui, "Cette date ne peut pas être dans le futur.")
        .transform((v) => (v === "" ? null : v)),
      notes: texteLibre(5000),
    })
    .superRefine((v, ctx) => {
      if (v.premier_contact && v.premier_contact < v.collecte)
        ctx.addIssue({ code: "custom", path: ["premier_contact"], message: "Le premier contact ne peut pas précéder la collecte." });
      if (v.statut !== "a_contacter" && v.statut !== "perdu" && !v.premier_contact)
        ctx.addIssue({ code: "custom", path: ["premier_contact"], message: "Indiquez la date du premier contact (elle sert aux relances)." });
    });

export type ValeursProspect = z.output<ReturnType<typeof schemaProspect>>;

export type Prospect = {
  id: string;
  entreprise: string;
  prenom: string | null;
  nom: string | null;
  fonction: string | null;
  email: string | null;
  telephone: string | null;
  site: string | null;
  activite: string | null;
  technologie: string | null;
  ville: string | null;
  statut: StatutProspect;
  provenance: string;
  collecte: string;
  baseLegale: BaseLegale;
  premierContact: string | null;
  dernierContact: string | null;
  clientId: string | null;
  notes: string | null;
  relancesFaites: number;
  creeLe: Date;
  modifieLe: Date;
};

type LigneProspect = {
  id: string;
  company_name: string;
  first_name: string | null;
  last_name: string | null;
  job_title: string | null;
  email: string | null;
  phone: string | null;
  website: string | null;
  activity: string | null;
  technology: string | null;
  city: string | null;
  status: StatutProspect;
  source: string;
  collected_on: string;
  legal_basis: BaseLegale;
  first_contacted_on: string | null;
  last_contact_on: string | null;
  client_id: string | null;
  notes: string | null;
  relances: number;
  created_at: Date;
  updated_at: Date;
};

const SELECTION = `SELECT p.*, (SELECT COUNT(*) FROM prospect_followups f WHERE f.prospect_id = p.id) AS relances FROM prospects p`;

const versProspect = (l: LigneProspect): Prospect => ({
  id: l.id,
  entreprise: l.company_name,
  prenom: l.first_name,
  nom: l.last_name,
  fonction: l.job_title,
  email: l.email,
  telephone: l.phone,
  site: l.website,
  activite: l.activity,
  technologie: l.technology,
  ville: l.city,
  statut: l.status,
  provenance: l.source,
  collecte: l.collected_on,
  baseLegale: l.legal_basis,
  premierContact: l.first_contacted_on,
  dernierContact: l.last_contact_on,
  clientId: l.client_id,
  notes: l.notes,
  relancesFaites: Number(l.relances),
  creeLe: l.created_at,
  modifieLe: l.updated_at,
});

export const nomContact = (p: Pick<Prospect, "prenom" | "nom">) => [p.prenom, p.nom].filter(Boolean).join(" ");

// ── Relances et conservation (calculs purs) ─────────────────────────────────

export type Relance =
  | { etat: "aucune" }
  | { etat: "terminees"; total: number }
  | { etat: "prevue" | "a_faire"; rang: number; total: number; date: string; jours: number };

/**
 * Prochaine relance d'un prospect : seulement s'il a été contacté et n'a pas répondu (statut « contacté »).
 * La relance n° k est due au premier contact + k-ième délai. Les relances se suivent : une relance non faite
 * n'est jamais sautée automatiquement (Hugo peut la « passer »).
 */
export function prochaineRelance(
  p: Pick<Prospect, "statut" | "premierContact" | "relancesFaites">,
  delais: number[],
  aujourdhui: string,
): Relance {
  if (!STATUTS_RELANCE.includes(p.statut) || !p.premierContact) return { etat: "aucune" };
  const rang = p.relancesFaites + 1;
  if (rang > delais.length) return { etat: "terminees", total: delais.length };
  const date = ajouterJours(p.premierContact, delais[rang - 1]);
  return { etat: date <= aujourdhui ? "a_faire" : "prevue", rang, total: delais.length, date, jours: joursEntre(aujourdhui, date) };
}

/** Sans contact depuis 3 ans (ou collecté il y a 3 ans sans contact) : à examiner. Un prospect devenu client n'est pas concerné. */
export function aExaminer(p: Pick<Prospect, "statut" | "collecte" | "dernierContact">, aujourdhui: string): boolean {
  if (p.statut === "gagne") return false;
  return (p.dernierContact ?? p.collecte) <= ajouterAns(aujourdhui, -CONSERVATION_ANS);
}

// ── Lecture ─────────────────────────────────────────────────────────────────

export async function lireProspect(base: Requetable, id: string): Promise<Prospect | null> {
  if (!estUuid(id)) return null;
  const [l] = await lignes<LigneProspect>(base, `${SELECTION} WHERE p.id = ?`, [id]);
  return l ? versProspect(l) : null;
}

export type ProspectListe = Prospect & { relance: Relance; aExaminer: boolean };
export const LIMITE_PROSPECTS = 500;

export async function listerProspects(
  base: Requetable,
  filtres: { statut?: StatutProspect | null; recherche?: string } = {},
  aujourdhui = aujourdhuiParis(),
): Promise<ProspectListe[]> {
  const conditions: string[] = [];
  const valeurs: string[] = [];
  if (filtres.statut) {
    conditions.push("p.status = ?");
    valeurs.push(filtres.statut);
  }
  if (filtres.recherche?.trim()) {
    const motif = motifRecherche(filtres.recherche.slice(0, 100));
    conditions.push("(p.company_name LIKE ? OR p.last_name LIKE ? OR p.first_name LIKE ? OR p.email LIKE ? OR p.website LIKE ? OR p.city LIKE ? OR p.activity LIKE ?)");
    valeurs.push(motif, motif, motif, motif, motif, motif, motif);
  }
  const [{ relancesProspection }, resultat] = await Promise.all([
    lireReglages(base),
    lignes<LigneProspect>(
      base,
      `${SELECTION} ${conditions.length ? `WHERE ${conditions.join(" AND ")}` : ""}
        ORDER BY FIELD(p.status, 'interesse', 'devis_envoye', 'contacte', 'a_contacter', 'perdu', 'opposition', 'gagne'), p.company_name
        LIMIT ${LIMITE_PROSPECTS}`,
      valeurs,
    ),
  ]);
  return resultat.map(versProspect).map((p) => ({ ...p, relance: prochaineRelance(p, relancesProspection, aujourdhui), aExaminer: aExaminer(p, aujourdhui) }));
}

export async function compterProspection(base: Requetable, aujourdhui = aujourdhuiParis()) {
  const tous = await listerProspects(base, {}, aujourdhui);
  return {
    relancesAFaire: tous.filter((p) => p.relance.etat === "a_faire").length,
    aExaminer: tous.filter((p) => p.aExaminer).length,
    enCours: tous.filter((p) => ["a_contacter", "contacte", "interesse", "devis_envoye"].includes(p.statut)).length,
  };
}

// ── Opposition ──────────────────────────────────────────────────────────────

const domaineDe = (email: string) => email.split("@")[1]?.toLowerCase() ?? "";

/** L'adresse (ou son domaine) est-elle sur la liste d'opposition ? */
export async function oppositionPour(base: Requetable, email: string): Promise<{ kind: "email" | "domaine"; value: string } | null> {
  const adresse = email.trim().toLowerCase();
  const [l] = await lignes<{ kind: "email" | "domaine"; value: string }>(
    base,
    "SELECT kind, value FROM suppression_list WHERE (kind = 'email' AND value = ?) OR (kind = 'domaine' AND value = ?) LIMIT 1",
    [adresse, domaineDe(adresse)],
  );
  return l ?? null;
}

export type Opposition = { id: string; type: "email" | "domaine"; valeur: string; raison: RaisonOpposition; note: string | null; creeLe: Date };

export async function listerOppositions(base: Requetable): Promise<Opposition[]> {
  const r = await lignes<{ id: string; kind: "email" | "domaine"; value: string; reason: RaisonOpposition; note: string | null; created_at: Date }>(
    base,
    "SELECT * FROM suppression_list ORDER BY created_at DESC LIMIT 1000",
  );
  return r.map((l) => ({ id: l.id, type: l.kind, valeur: l.value, raison: l.reason, note: l.note, creeLe: l.created_at }));
}

const FORMAT_EMAIL = /^[^\s@<>,;"]+@[^\s@<>,;"]+\.[^\s@<>,;"]+$/;
const FORMAT_DOMAINE = /^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/;

/** Ajoute une adresse ou un domaine (« @exemple.fr » ou « exemple.fr ») à la liste d'opposition. Sans effet s'il y est déjà. */
export async function ajouterOpposition(
  base: Requetable,
  donnees: Record<string, unknown>,
  auteur: Auteur,
): Promise<ResultatMetier<{ deja: boolean }>> {
  const saisie = String(donnees.valeur ?? "").trim().toLowerCase().replace(/^@/, "");
  const raison = String(donnees.raison ?? "manuel");
  const note = String(donnees.note ?? "").trim().slice(0, 500) || null;
  const type = saisie.includes("@") ? "email" : "domaine";
  if (type === "email" ? !FORMAT_EMAIL.test(saisie) : !FORMAT_DOMAINE.test(saisie))
    return echec("Certains champs sont à corriger.", { valeur: "Indiquez une adresse e-mail ou un domaine (exemple : exemple.fr)." });
  if (!(raison in RAISONS_OPPOSITION)) return echec("Certains champs sont à corriger.", { raison: "Choix invalide." });
  const insertion = await executer(
    base,
    `INSERT IGNORE INTO suppression_list (id, kind, value, reason, note, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, UTC_TIMESTAMP(3))`,
    [randomUUID(), type, saisie, raison, note, auteur.userId],
  );
  if (insertion.affectedRows === 1)
    await journaliser(base, { ...auteur, action: "opposition_ajoutee", entite: { type: "opposition", id: saisie }, details: { libelle: saisie } });
  return { ok: true, deja: insertion.affectedRows === 0 };
}

/** Retire une opposition (la personne a de nouveau accepté d'être contactée). Inscrit au journal. */
export async function retirerOpposition(base: Requetable, id: string, auteur: Auteur): Promise<ResultatMetier> {
  if (!estUuid(id)) return echec("Opposition introuvable.");
  const [l] = await lignes<{ value: string }>(base, "SELECT value FROM suppression_list WHERE id = ?", [id]);
  if (!l) return echec("Opposition introuvable.");
  await executer(base, "DELETE FROM suppression_list WHERE id = ?", [id]);
  await journaliser(base, { ...auteur, action: "opposition_retiree", entite: { type: "opposition", id: l.value }, details: { libelle: l.value } });
  return { ok: true };
}

/**
 * Le prospect refuse d'être recontacté : son adresse (et, si demandé, tout son domaine) passe sur la liste d'opposition,
 * son statut devient « opposition » et ses brouillons sont annulés.
 */
export async function inscrireOpposition(
  base: Requetable,
  id: string,
  donnees: Record<string, unknown>,
  auteur: Auteur,
): Promise<ResultatMetier> {
  const p = await lireProspect(base, id);
  if (!p) return echec("Prospect introuvable.");
  const raison = String(donnees.raison ?? "reponse_stop");
  if (!(raison in RAISONS_OPPOSITION)) return echec("Choix invalide.");
  const note = String(donnees.note ?? "").slice(0, 500);
  if (p.email) {
    await ajouterOpposition(base, { valeur: p.email, raison, note }, auteur);
    if (donnees.domaine === "oui") await ajouterOpposition(base, { valeur: domaineDe(p.email), raison, note }, auteur);
  }
  await executer(base, "UPDATE prospects SET status = 'opposition', updated_at = UTC_TIMESTAMP(3) WHERE id = ?", [id]);
  await executer(base, "UPDATE outbound_emails SET status = 'annule', updated_at = UTC_TIMESTAMP(3) WHERE prospect_id = ? AND status IN ('brouillon', 'erreur')", [id]);
  await journaliser(base, {
    ...auteur,
    action: "prospect_opposition",
    entite: { type: "prospect", id },
    details: { libelle: p.entreprise, prospect_id: id, note: note || null },
  });
  return { ok: true };
}

// ── Création, modification ──────────────────────────────────────────────────

async function controlerDoublons(base: Requetable, v: ValeursProspect, saufId: string): Promise<Record<string, string>> {
  const champs: Record<string, string> = {};
  const [memeNom] = await lignes<{ company_name: string }>(base, "SELECT company_name FROM prospects WHERE name_key = ? AND id <> ? LIMIT 1", [cleNom(v.entreprise), saufId]);
  if (memeNom) champs.entreprise = `Un prospect porte déjà ce nom : « ${memeNom.company_name} ».`;
  const [client] = await lignes<{ name: string }>(base, "SELECT name FROM clients WHERE name_key = ? AND archived_at IS NULL LIMIT 1", [cleNom(v.entreprise)]);
  if (client && !champs.entreprise) champs.entreprise = `C'est déjà un client : « ${client.name} ».`;
  if (v.email) {
    const [autre] = await lignes<{ company_name: string }>(base, "SELECT company_name FROM prospects WHERE email = ? AND id <> ? LIMIT 1", [v.email, saufId]);
    const [contact] = await lignes<{ name: string }>(
      base,
      "SELECT c.name FROM contacts k JOIN clients c ON c.id = k.client_id WHERE k.email = ? OR k.email_secondary = ? LIMIT 1",
      [v.email, v.email],
    );
    if (autre) champs.email = `Cette adresse est déjà celle du prospect « ${autre.company_name} ».`;
    else if (contact) champs.email = `Cette adresse est celle d'un contact du client « ${contact.name} ».`;
    else if (await oppositionPour(base, v.email)) champs.email = "Cette adresse est sur la liste d'opposition : elle ne doit plus être contactée.";
  }
  if (v.site) {
    const cle = cleUrl(v.site);
    const [autre] = await lignes<{ company_name: string }>(base, "SELECT company_name FROM prospects WHERE website_key = ? AND id <> ? LIMIT 1", [cle, saufId]);
    const [site] = await lignes<{ client_name: string }>(base, "SELECT c.name AS client_name FROM sites s JOIN clients c ON c.id = s.client_id WHERE s.url_key = ? LIMIT 1", [cle]);
    if (autre) champs.site = `Ce site est déjà celui du prospect « ${autre.company_name} ».`;
    else if (site) champs.site = `Ce site est déjà suivi pour le client « ${site.client_name} ».`;
  }
  return champs;
}

const colonnes = (v: ValeursProspect) => [
  v.entreprise, cleNom(v.entreprise), v.prenom, v.nom, v.fonction, v.email, v.telephone, v.site, v.site ? cleUrl(v.site) : null,
  v.activite, v.technologie, v.ville, v.statut, v.provenance, v.collecte, v.base_legale, v.premier_contact, v.notes,
];

export async function creerProspect(base: Requetable, donnees: Record<string, unknown>, auteur: Auteur, aujourdhui = aujourdhuiParis()): Promise<ResultatMetier<{ id: string }>> {
  const analyse = analyser(schemaProspect(aujourdhui), donnees);
  if (!analyse.ok) return analyse;
  const v = analyse.valeurs;
  const doublons = await controlerDoublons(base, v, "");
  if (Object.keys(doublons).length) return echec(Object.values(doublons)[0], doublons);
  const id = randomUUID();
  await executer(
    base,
    `INSERT INTO prospects (company_name, name_key, first_name, last_name, job_title, email, phone, website, website_key, activity, technology,
                            city, status, source, collected_on, legal_basis, first_contacted_on, notes, last_contact_on, id, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, UTC_TIMESTAMP(3), UTC_TIMESTAMP(3))`,
    [...colonnes(v), v.premier_contact, id],
  );
  await journaliser(base, { ...auteur, action: "prospect_cree", entite: { type: "prospect", id }, details: { libelle: v.entreprise, prospect_id: id } });
  return { ok: true, id };
}

export async function modifierProspect(
  base: Requetable,
  id: string,
  donnees: Record<string, unknown>,
  auteur: Auteur,
  aujourdhui = aujourdhuiParis(),
): Promise<ResultatMetier> {
  const actuel = await lireProspect(base, id);
  if (!actuel) return echec("Prospect introuvable.");
  if (actuel.statut === "gagne" || actuel.statut === "opposition") return echec("Ce prospect ne se modifie plus (devenu client ou opposé).");
  const analyse = analyser(schemaProspect(aujourdhui), donnees);
  if (!analyse.ok) return analyse;
  const v = analyse.valeurs;
  const doublons = await controlerDoublons(base, v, id);
  if (Object.keys(doublons).length) return echec(Object.values(doublons)[0], doublons);
  await executer(
    base,
    `UPDATE prospects SET company_name = ?, name_key = ?, first_name = ?, last_name = ?, job_title = ?, email = ?, phone = ?, website = ?,
            website_key = ?, activity = ?, technology = ?, city = ?, status = ?, source = ?, collected_on = ?, legal_basis = ?,
            first_contacted_on = ?, notes = ?, last_contact_on = GREATEST(COALESCE(last_contact_on, ?), COALESCE(?, last_contact_on)),
            updated_at = UTC_TIMESTAMP(3)
      WHERE id = ?`,
    [...colonnes(v), v.premier_contact, v.premier_contact, id],
  );
  const avant: Record<string, unknown> = {
    entreprise: actuel.entreprise, prenom: actuel.prenom, nom: actuel.nom, fonction: actuel.fonction, email: actuel.email, telephone: actuel.telephone,
    site: actuel.site, activite: actuel.activite, technologie: actuel.technologie, ville: actuel.ville, statut: actuel.statut, provenance: actuel.provenance,
    collecte: actuel.collecte, base_legale: actuel.baseLegale, premier_contact: actuel.premierContact, notes: actuel.notes,
  };
  await journaliser(base, {
    ...auteur,
    action: "prospect_modifie",
    entite: { type: "prospect", id },
    details: { libelle: v.entreprise, prospect_id: id, champs: champsModifies(avant, v as unknown as Record<string, unknown>) },
  });
  return { ok: true };
}

/** Changement rapide de statut depuis la fiche (le prospect a répondu, devis envoyé, pas intéressé…). */
export async function changerStatutProspect(base: Requetable, id: string, statut: unknown, auteur: Auteur): Promise<ResultatMetier> {
  const p = await lireProspect(base, id);
  if (!p) return echec("Prospect introuvable.");
  if (p.statut === "gagne" || p.statut === "opposition") return echec("Ce statut ne se change plus.");
  if (!(STATUTS_SAISIS as readonly string[]).includes(String(statut))) return echec("Statut invalide.");
  if (statut === "contacte" && !p.premierContact) return echec("Indiquez d'abord la date du premier contact (Modifier).");
  const aujourdhui = aujourdhuiParis();
  const contact = statut === "interesse" || statut === "devis_envoye";
  await executer(
    base,
    `UPDATE prospects SET status = ?, last_contact_on = IF(?, ?, last_contact_on), updated_at = UTC_TIMESTAMP(3) WHERE id = ?`,
    [String(statut), contact ? 1 : 0, aujourdhui, id],
  );
  await journaliser(base, {
    ...auteur,
    action: "prospect_statut",
    entite: { type: "prospect", id },
    details: { libelle: p.entreprise, prospect_id: id, avant: p.statut, apres: String(statut) },
  });
  return { ok: true };
}

/** « Passer » la relance proposée (faite par téléphone, ou jugée inutile) : la suivante sera proposée à sa date. */
export async function passerRelance(base: Requetable, id: string, auteur: Auteur, aujourdhui = aujourdhuiParis()): Promise<ResultatMetier> {
  const p = await lireProspect(base, id);
  if (!p) return echec("Prospect introuvable.");
  const { relancesProspection } = await lireReglages(base);
  const relance = prochaineRelance(p, relancesProspection, aujourdhui);
  if (relance.etat !== "a_faire") return echec("Aucune relance n'est à faire pour ce prospect.");
  const r = await executer(
    base,
    `INSERT IGNORE INTO prospect_followups (id, prospect_id, rank_number, status, handled_by, created_at) VALUES (?, ?, ?, 'passee', ?, UTC_TIMESTAMP(3))`,
    [randomUUID(), id, relance.rang, auteur.userId],
  );
  if (r.affectedRows !== 1) return echec("Cette relance est déjà enregistrée.");
  await journaliser(base, { ...auteur, action: "relance_passee", entite: { type: "prospect", id }, details: { libelle: `${p.entreprise} · relance n° ${relance.rang}`, prospect_id: id } });
  return { ok: true };
}

/**
 * Après l'envoi d'un e-mail à un prospect (appelé par emails.ts) :
 * premier contact → statut « contacté » et départ des relances ; relance → comptée (une seule fois, clé unique).
 */
export async function apresEnvoiProspect(
  base: Requetable,
  e: { id: string; prospectId: string; type: string; rangRelance: number | null },
  auteur: Auteur,
  aujourdhui = aujourdhuiParis(),
): Promise<void> {
  await executer(
    base,
    `UPDATE prospects SET last_contact_on = ?,
            first_contacted_on = IF(? AND first_contacted_on IS NULL, ?, first_contacted_on),
            status = IF(? AND status = 'a_contacter', 'contacte', status),
            updated_at = UTC_TIMESTAMP(3)
      WHERE id = ?`,
    [aujourdhui, e.type === "prospection" ? 1 : 0, aujourdhui, e.type === "prospection" ? 1 : 0, e.prospectId],
  );
  if (e.type === "relance" && e.rangRelance)
    await executer(
      base,
      `INSERT IGNORE INTO prospect_followups (id, prospect_id, rank_number, status, email_id, handled_by, created_at)
       VALUES (?, ?, ?, 'envoyee', ?, ?, UTC_TIMESTAMP(3))`,
      [randomUUID(), e.prospectId, e.rangRelance, e.id, auteur.userId],
    );
}

// ── Devenir client ──────────────────────────────────────────────────────────

/**
 * « Transformer en client » : crée la fiche client, le contact (si un nom est connu) et le site (si une adresse est connue),
 * en une seule opération. Les e-mails déjà échangés apparaissent ensuite sur la fiche client.
 */
export async function transformerEnClient(
  base: Pool,
  id: string,
  donnees: Record<string, unknown>,
  auteur: Auteur,
): Promise<ResultatMetier<{ clientId: string }>> {
  const p = await lireProspect(base, id);
  if (!p) return echec("Prospect introuvable.");
  if (p.statut === "gagne" || p.clientId) return echec("Ce prospect est déjà devenu client.");
  if (p.statut === "opposition") return echec("Ce prospect s'est opposé à être contacté.");
  const typeSite = String(donnees.type_site ?? "");
  if (p.site && !(typeSite in TYPES_SITE)) return echec("Certains champs sont à corriger.", { type_site: "Choisissez le type de site." });
  try {
    const clientId = await transaction(base, async (c) => {
      const client = await creerClient(c, { nom: p.entreprise, statut: "actif", notes: p.notes ?? "" }, auteur);
      if (!client.ok) throw new ErreurConversion(client.erreur);
      let contactId = "";
      if (p.nom || p.prenom) {
        const contact = await creerContact(
          c,
          client.id,
          {
            prenom: p.nom ? (p.prenom ?? "") : "", nom: p.nom ?? p.prenom ?? "", fonction: p.fonction ?? "", email: p.email ?? "", email_secondaire: "",
            telephone: p.telephone ?? "", adresse: "", code_postal: "", ville: p.ville ?? "", pays: "", notes: "",
          },
          auteur,
        );
        if (!contact.ok) throw new ErreurConversion(contact.erreur);
        contactId = contact.id;
      }
      if (p.site) {
        const site = await creerSite(
          c,
          client.id,
          { nom: p.entreprise, url: p.site, type_site: typeSite as TypeSite, contact_principal: contactId, date_debut: "", type_debut: "", notes: "" },
          auteur,
        );
        if (!site.ok) throw new ErreurConversion(Object.values(site.champs)[0] ?? site.erreur);
      }
      await executer(c, "UPDATE prospects SET status = 'gagne', client_id = ?, updated_at = UTC_TIMESTAMP(3) WHERE id = ?", [client.id, id]);
      await executer(c, "UPDATE outbound_emails SET client_id = ? WHERE prospect_id = ? AND client_id IS NULL", [client.id, id]);
      await journaliser(c, { ...auteur, action: "prospect_converti", entite: { type: "prospect", id }, details: { libelle: p.entreprise, prospect_id: id, client_id: client.id } });
      return client.id;
    });
    return { ok: true, clientId };
  } catch (erreur) {
    if (erreur instanceof ErreurConversion) return echec(`Conversion impossible : ${erreur.message}`);
    throw erreur;
  }
}

class ErreurConversion extends Error {}

// ── Suppression (RGPD) ──────────────────────────────────────────────────────

/**
 * Supprime définitivement un prospect et ses données personnelles : fiche, relances, e-mails échangés et leurs traces au journal.
 * L'opposition éventuelle reste sur la liste (c'est ce qui empêche de le recontacter). Un prospect devenu client garde ses e-mails sur la fiche client.
 */
export async function supprimerProspect(base: Pool, id: string, auteur: Auteur): Promise<ResultatMetier> {
  const p = await lireProspect(base, id);
  if (!p) return echec("Prospect introuvable.");
  await transaction(base, async (c) => {
    const emails = (await lignes<{ id: string }>(c, "SELECT id FROM outbound_emails WHERE prospect_id = ? AND client_id IS NULL", [id])).map((e) => e.id);
    if (emails.length) {
      const marques = emails.map(() => "?").join(",");
      await executer(c, `UPDATE outbound_emails SET resend_of = NULL WHERE resend_of IN (${marques})`, emails);
      await executer(c, `DELETE FROM activity_log WHERE entity_type = 'email' AND entity_id IN (${marques})`, emails);
      await executer(c, `DELETE FROM outbound_emails WHERE id IN (${marques})`, emails);
    }
    await executer(c, "UPDATE outbound_emails SET prospect_id = NULL WHERE prospect_id = ?", [id]);
    await executer(c, `DELETE FROM activity_log WHERE (entity_type = 'prospect' AND entity_id = ?)
         OR (JSON_VALUE(details, '$.prospect_id') = ? AND JSON_VALUE(details, '$.client_id') IS NULL)`, [id, id]);
    await executer(c, "DELETE FROM prospects WHERE id = ?", [id]);
    // Trace sans donnée personnelle.
    await journaliser(c, { ...auteur, action: "prospect_supprime", entite: { type: "prospect", id }, details: { libelle: "données supprimées (RGPD)" } });
  });
  return { ok: true };
}

/** Historique d'un prospect (fiche et e-mails). */
export const historiqueProspect = (base: Requetable, id: string) => historiqueEntite(base, "prospect", id, "prospect_id");

export const prospectNonModifiable = (p: Pick<Prospect, "statut">) => p.statut === "gagne" || p.statut === "opposition";
export const dateConservation = (p: Pick<Prospect, "collecte" | "dernierContact">) => ajouterAns(p.dernierContact ?? p.collecte, CONSERVATION_ANS);
