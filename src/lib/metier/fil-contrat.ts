import { randomUUID } from "node:crypto";
import { journaliser } from "@/lib/auth/commun";
import { executer, lignes, type Requetable } from "@/lib/db";
import { ajouterJours, aujourdhuiParis } from "./dates";
import { ETAPES_PERIODE, inclutMaintenance, type EtapePeriode, type StatutPrestation, type TypePrestation } from "./libelles";
import { etapesArret } from "./rappels";
import { PALIER_EXPIREE } from "./relances-auto";
import { lireReglages, type Reglages } from "./reglages";
import { echec, estUuid, type Auteur, type ResultatMetier } from "./validation";

/**
 * Fil d'un contrat, sur la fiche du site (demande de Hugo du 15/12/2026) : pour chaque année, dans l'ordre des dates,
 * les e-mails automatiques de fin de contrat (envoyés et prévus), les autres e-mails liés au contrat, les relances
 * manuelles conseillées (à cocher quand elles sont faites), les devis, les changements d'étape et le renouvellement.
 * Rien n'est envoyé ici.
 */

export type EvenementFil = { date: string; cle: string } & (
  | { type: "debut" }
  | { type: "auto"; palier: number; etat: string; emailId: string; objet: string; destinataire: string }
  | { type: "auto_prevu"; palier: number; bloque: string | null }
  | { type: "email"; etat: string; emailId: string; objet: string; destinataire: string; genre: string }
  | { type: "relance"; delai: number; etat: "a_faire" | "fait" | "ignore" | "a_venir"; faitLe: string | null; note: string | null; modifiable: boolean }
  | { type: "devis"; quoi: "envoye" | "signe"; numero: string }
  | { type: "etape"; avant: string; apres: string }
  | { type: "limite" }
  | { type: "echeance" }
  | { type: "renouvele"; debut: string; echeance: string }
);

export type AnneeFil = {
  periodeId: string;
  debut: string;
  echeance: string;
  limiteDevis: string;
  etape: EtapePeriode;
  derniere: boolean;
  evenements: EvenementFil[];
  /** Phrases d'explication (envoi automatique désactivé, relances arrêtées…). */
  notes: string[];
};

/** Ordre d'affichage à date égale. */
const ORDRE: Record<EvenementFil["type"], number> = {
  debut: 0, renouvele: 1, etape: 2, devis: 3, auto: 4, email: 5, relance: 6, auto_prevu: 7, limite: 8, echeance: 9,
};

// ── Construction (sans base, testée) ────────────────────────────────────────

export type DonneesFil = {
  aujourdhui: string;
  reglages: Pick<Reglages, "finContratAuto" | "expireeAuto" | "paliersFinContrat" | "delaisRappels" | "arret">;
  prestation: { type: TypePrestation; statut: StatutPrestation; inactive: boolean };
  periodes: { id: string; debut: string; echeance: string; limiteDevis: string; etape: EtapePeriode; creeLe: string }[];
  emails: { id: string; periodeId: string; genre: string; palier: number | null; etat: string; objet: string; destinataire: string; date: string }[];
  rappels: { periodeId: string; limiteDevis: string; delai: number; echeance: string; statut: string; faitLe: string | null; note: string | null }[];
  devis: { periodeId: string; numero: string; envoyeLe: string | null; signeLe: string | null }[];
  etapes: { periodeId: string; avant: string; apres: string; date: string }[];
};

const libelleEtape = (e: string) => (e in ETAPES_PERIODE ? ETAPES_PERIODE[e as EtapePeriode] : e);

export function construireFil(d: DonneesFil): AnneeFil[] {
  const arret = etapesArret(d.reglages.arret);
  const triees = [...d.periodes].sort((a, b) => a.debut.localeCompare(b.debut));
  return triees.map((p, i) => {
    const suivante = triees[i + 1] ?? null;
    const derniere = !suivante;
    const ev: EvenementFil[] = [];
    const notes: string[] = [];
    ev.push({ type: "debut", date: p.debut, cle: `debut-${p.id}` });
    ev.push({ type: "limite", date: p.limiteDevis, cle: `limite-${p.id}` });
    ev.push({ type: "echeance", date: p.echeance, cle: `fin-${p.id}` });
    if (suivante) ev.push({ type: "renouvele", date: suivante.creeLe, debut: suivante.debut, echeance: suivante.echeance, cle: `renouvele-${suivante.id}` });

    for (const e of d.emails.filter((x) => x.periodeId === p.id)) {
      if (e.genre === "fin_contrat" && e.palier !== null)
        ev.push({ type: "auto", date: e.date, palier: e.palier, etat: e.etat, emailId: e.id, objet: e.objet, destinataire: e.destinataire, cle: `email-${e.id}` });
      else ev.push({ type: "email", date: e.date, etat: e.etat, emailId: e.id, objet: e.objet, destinataire: e.destinataire, genre: e.genre, cle: `email-${e.id}` });
    }
    for (const q of d.devis.filter((x) => x.periodeId === p.id)) {
      if (q.envoyeLe) ev.push({ type: "devis", quoi: "envoye", numero: q.numero, date: q.envoyeLe, cle: `devis-e-${q.numero}` });
      if (q.signeLe) ev.push({ type: "devis", quoi: "signe", numero: q.numero, date: q.signeLe, cle: `devis-s-${q.numero}` });
    }
    d.etapes.filter((x) => x.periodeId === p.id).forEach((x, k) =>
      ev.push({ type: "etape", avant: libelleEtape(x.avant), apres: libelleEtape(x.apres), date: x.date, cle: `etape-${p.id}-${k}` }));

    // Ce qui peut encore arriver ne concerne que l'année en cours (la dernière) d'une prestation active.
    const active = derniere && d.prestation.statut === "actif" && !d.prestation.inactive;
    const arretee = arret.includes(p.etape);
    if (derniere && !active) notes.push("Prestation arrêtée ou archivée : plus aucun rappel ni e-mail automatique.");
    else if (active && arretee) notes.push(`Étape « ${libelleEtape(p.etape)} » : les rappels et les e-mails automatiques sont arrêtés pour ce contrat.`);

    // E-mails automatiques prévus (paliers à venir, pas encore partis).
    if (active && !arretee) {
      const partis = new Set(d.emails.filter((x) => x.periodeId === p.id && x.genre === "fin_contrat" && x.palier !== null).map((x) => x.palier));
      const paliers = [...d.reglages.paliersFinContrat, ...(d.reglages.expireeAuto && inclutMaintenance(d.prestation.type) ? [PALIER_EXPIREE] : [])];
      const bloque = d.reglages.finContratAuto ? null : "envoi automatique désactivé dans Règles";
      for (const palier of paliers) {
        const date = ajouterJours(p.echeance, -palier);
        if (date < d.aujourdhui || partis.has(palier)) continue;
        ev.push({ type: "auto_prevu", date, palier, bloque: palier === PALIER_EXPIREE && bloque === null ? "seulement si le contrat n'est pas renouvelé" : bloque, cle: `prevu-${p.id}-${palier}` });
      }
      if (!d.reglages.finContratAuto) notes.push("L'envoi automatique des e-mails de fin de contrat est désactivé (page Règles) : rien ne partira tout seul.");
    }

    // Relances manuelles : celles enregistrées (à faire, faites, ignorées), puis celles à venir pour la date limite actuelle.
    const siennes = d.rappels.filter((r) => r.periodeId === p.id);
    for (const r of siennes) {
      const actuelle = r.limiteDevis === p.limiteDevis;
      if (r.statut === "traite" || r.statut === "ignore")
        ev.push({ type: "relance", delai: r.delai, etat: r.statut === "traite" ? "fait" : "ignore", faitLe: r.faitLe, note: r.note, date: r.echeance, modifiable: active && actuelle && r.statut === "traite", cle: `relance-${p.id}-${r.limiteDevis}-${r.delai}` });
      else if (r.statut === "a_traiter" && actuelle)
        ev.push({ type: "relance", delai: r.delai, etat: "a_faire", faitLe: null, note: r.note, date: r.echeance, modifiable: active, cle: `relance-${p.id}-${r.limiteDevis}-${r.delai}` });
    }
    if (active && !arretee) {
      const connus = new Set(siennes.filter((r) => r.limiteDevis === p.limiteDevis).map((r) => r.delai));
      for (const delai of d.reglages.delaisRappels) {
        const date = ajouterJours(p.limiteDevis, -delai);
        if (connus.has(delai) || date <= d.aujourdhui) continue;
        ev.push({ type: "relance", delai, etat: "a_venir", faitLe: null, note: null, date, modifiable: true, cle: `relance-${p.id}-${p.limiteDevis}-${delai}` });
      }
    }

    ev.sort((a, b) => a.date.localeCompare(b.date) || ORDRE[a.type] - ORDRE[b.type]);
    return { periodeId: p.id, debut: p.debut, echeance: p.echeance, limiteDevis: p.limiteDevis, etape: p.etape, derniere, evenements: ev, notes };
  }).reverse();
}

// ── Lecture en base ─────────────────────────────────────────────────────────

const jourParis = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris" }).format(d);
const dateIso = (v: string | Date | null) => (v === null ? null : typeof v === "string" ? v.slice(0, 10) : v.toISOString().slice(0, 10));

/** Fil de chaque prestation demandée (clé : id de la prestation). */
export async function filsDesPrestations(
  base: Requetable,
  prestations: { id: string; type: TypePrestation; statut: StatutPrestation; inactive: boolean }[],
  aujourdhui = aujourdhuiParis(),
): Promise<Map<string, AnneeFil[]>> {
  const resultat = new Map<string, AnneeFil[]>();
  if (prestations.length === 0) return resultat;
  const reglages = await lireReglages(base);
  const ids = prestations.map((p) => p.id);
  const marques = ids.map(() => "?").join(",");
  const periodes = await lignes<{ id: string; service_id: string; starts_on: string; ends_on: string; quote_deadline: string; stage: EtapePeriode; created_at: Date }>(
    base, `SELECT id, service_id, starts_on, ends_on, quote_deadline, stage, created_at FROM service_periods WHERE service_id IN (${marques})`, ids);
  const pids = periodes.map((p) => p.id);
  const vide = pids.length === 0;
  const mp = pids.map(() => "?").join(",");
  const [emails, rappels, devis, etapes] = vide ? [[], [], [], []] : await Promise.all([
    lignes<{ id: string; period_id: string; kind: string; auto_step: number | null; status: string; subject: string; to_email: string; created_at: Date; sent_at: Date | null }>(
      base, `SELECT id, period_id, kind, auto_step, status, subject, to_email, created_at, sent_at FROM outbound_emails
              WHERE period_id IN (${mp}) AND status <> 'annule' ORDER BY created_at`, pids),
    lignes<{ period_id: string; quote_deadline: string; offset_days: number; due_on: string; status: string; handled_at: Date | null; note: string | null }>(
      base, `SELECT period_id, quote_deadline, offset_days, due_on, status, handled_at, note FROM reminders WHERE period_id IN (${mp})`, pids),
    lignes<{ period_id: string; number: string; sent_on: string | null; signed_on: string | null }>(
      base, `SELECT period_id, number, sent_on, signed_on FROM quotes WHERE period_id IN (${mp})`, pids),
    lignes<{ entity_id: string; details: unknown; created_at: Date }>(
      base, `SELECT entity_id, details, created_at FROM activity_log WHERE action = 'etape_modifiee' AND entity_type = 'periode' AND entity_id IN (${mp}) ORDER BY created_at`, pids),
  ]);
  for (const pr of prestations) {
    const siennes = periodes.filter((p) => p.service_id === pr.id);
    const ps = new Set(siennes.map((p) => p.id));
    resultat.set(pr.id, construireFil({
      aujourdhui,
      reglages,
      prestation: pr,
      periodes: siennes.map((p) => ({ id: p.id, debut: dateIso(p.starts_on)!, echeance: dateIso(p.ends_on)!, limiteDevis: dateIso(p.quote_deadline)!, etape: p.stage, creeLe: jourParis(p.created_at) })),
      emails: emails.filter((e) => ps.has(e.period_id)).map((e) => ({
        id: e.id, periodeId: e.period_id, genre: e.kind, palier: e.auto_step === null ? null : Number(e.auto_step), etat: e.status,
        objet: e.subject, destinataire: e.to_email, date: jourParis(e.sent_at ?? e.created_at),
      })),
      rappels: rappels.filter((r) => ps.has(r.period_id)).map((r) => ({
        periodeId: r.period_id, limiteDevis: dateIso(r.quote_deadline)!, delai: Number(r.offset_days), echeance: dateIso(r.due_on)!, statut: r.status,
        faitLe: r.handled_at ? jourParis(r.handled_at) : null, note: r.note,
      })),
      devis: devis.filter((q) => ps.has(q.period_id)).map((q) => ({ periodeId: q.period_id, numero: q.number, envoyeLe: dateIso(q.sent_on), signeLe: dateIso(q.signed_on) })),
      etapes: etapes.filter((x) => ps.has(x.entity_id)).map((x) => {
        const det = (typeof x.details === "string" ? JSON.parse(x.details) : x.details) as { avant?: string; apres?: string } | null;
        return { periodeId: x.entity_id, avant: det?.avant ?? "", apres: det?.apres ?? "", date: jourParis(x.created_at) };
      }),
    }));
  }
  return resultat;
}

// ── Cocher une relance manuelle ─────────────────────────────────────────────

/**
 * Coche (ou décoche) une relance manuelle conseillée. Une relance pas encore arrivée peut être cochée à l'avance :
 * elle est alors enregistrée « traitée » et ne sera jamais recréée par le calcul du matin.
 * Décocher : une relance à venir est effacée (elle reviendra à sa date) ; une relance arrivée redevient « à faire ».
 */
export async function cocherRelance(base: Requetable, periodeId: string, delai: number, fait: boolean, auteur: Auteur, aujourdhui = aujourdhuiParis()): Promise<ResultatMetier> {
  if (!estUuid(periodeId)) return echec("Contrat introuvable.");
  const reglages = await lireReglages(base);
  if (!Number.isInteger(delai) || !reglages.delaisRappels.includes(delai)) return echec("Relance inconnue.");
  const [p] = await lignes<{ quote_deadline: string; service_id: string; status: string; stage: EtapePeriode; derniere: number }>(
    base,
    `SELECT p.quote_deadline, p.service_id, sv.status, p.stage,
            NOT EXISTS (SELECT 1 FROM service_periods p2 WHERE p2.service_id = p.service_id AND p2.starts_on > p.starts_on) AS derniere
       FROM service_periods p JOIN services sv ON sv.id = p.service_id WHERE p.id = ?`,
    [periodeId],
  );
  if (!p) return echec("Contrat introuvable.");
  if (!Number(p.derniere) || p.status !== "actif") return echec("Ce contrat n'est plus en cours : ses relances ne se modifient plus.");
  const limite = dateIso(p.quote_deadline)!;
  const echeance = ajouterJours(limite, -delai);
  const [r] = await lignes<{ id: string; status: string; due_on: string }>(
    base, "SELECT id, status, due_on FROM reminders WHERE period_id = ? AND quote_deadline = ? AND offset_days = ?", [periodeId, limite, delai]);
  const libelle = `J-${delai} · relance manuelle`;
  if (fait) {
    if (r?.status === "traite") return { ok: true };
    if (r && r.status !== "a_traiter" && r.status !== "remplace") return echec("Cette relance n'est plus à faire.");
    if (!r && etapesArret(reglages.arret).includes(p.stage)) return echec("Les relances sont arrêtées pour ce contrat.");
    if (r)
      await executer(base, `UPDATE reminders SET status = 'traite', handled_by = ?, handled_at = UTC_TIMESTAMP(3), updated_at = UTC_TIMESTAMP(3) WHERE id = ?`, [auteur.userId, r.id]);
    else
      await executer(
        base,
        `INSERT INTO reminders (id, period_id, quote_deadline, offset_days, due_on, status, note, handled_by, handled_at, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, 'traite', ?, ?, UTC_TIMESTAMP(3), UTC_TIMESTAMP(3), UTC_TIMESTAMP(3))`,
        [randomUUID(), periodeId, limite, delai, echeance, "Cochée à l'avance sur la fiche du site", auteur.userId],
      );
    await journaliser(base, { ...auteur, action: "rappel_traite", entite: { type: "periode", id: periodeId }, details: { libelle, service_id: p.service_id, depuis: "fiche du site" } });
    return { ok: true };
  }
  if (!r || r.status !== "traite") return { ok: true };
  const [lie] = await lignes<{ n: number }>(base, "SELECT COUNT(*) AS n FROM outbound_emails WHERE reminder_id = ?", [r.id]);
  if (dateIso(r.due_on)! > aujourdhui && !Number(lie.n)) await executer(base, "DELETE FROM reminders WHERE id = ?", [r.id]);
  else await executer(base, `UPDATE reminders SET status = 'a_traiter', handled_by = NULL, handled_at = NULL, updated_at = UTC_TIMESTAMP(3) WHERE id = ?`, [r.id]);
  await journaliser(base, { ...auteur, action: "rappel_rouvert", entite: { type: "periode", id: periodeId }, details: { libelle, service_id: p.service_id } });
  return { ok: true };
}
