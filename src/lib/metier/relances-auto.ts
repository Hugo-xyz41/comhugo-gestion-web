import type { Pool } from "mysql2/promise";
import { executer, lignes, type Requetable } from "@/lib/db";
import { ajouterJours, aujourdhuiParis, joursEntre } from "./dates";
import { CODE_MODELE_EXPIREE, contextePeriode, creerBrouillon, envoyerEmail, listerModeles, modelePropose, remplirModele, type Modele, type OptionsEnvoi } from "./emails";
import { TYPES_PRESTATION, type EtapePeriode, type TypePrestation } from "./libelles";
import { adresseHugo, TACHE_PLANIFIEE } from "./messages-hugo";
import { etapesArret, heureParis } from "./rappels";
import { lireReglages, type Reglages } from "./reglages";

/**
 * E-mails de fin de contrat envoyés AUTOMATIQUEMENT (décision de Hugo du 14/12/2026) : aux paliers réglés (J-90, J-60, J-45,
 * J-30, J-15, J-7 avant la fin du contrat), le modèle HTML relié au type de la prestation part au contact du client,
 * avec Hugo en copie. Garde-fous :
 * - rien ne part tant que Hugo n'a pas activé l'envoi automatique dans Règles (désactivé par défaut) ;
 * - un seul e-mail par période et par palier (clé unique en base), jamais deux fois le même jour ;
 * - arrêt dès que le renouvellement avance (devis signé, ou envoyé selon la règle d'arrêt), prestation arrêtée ou archivée ;
 * - un palier manqué (serveur arrêté) est rattrapé au plus 6 jours ; jamais de rafale d'anciens paliers à l'activation ;
 * - contrat AJOUTÉ récemment (moins de 7 jours) et déjà dans la fenêtre des paliers, sans aucun e-mail automatique :
 *   le dernier palier dépassé part tout de suite (« expire dans N jours », décision de Hugo du 16/12/2026), sans attendre
 *   le palier suivant ; vérifié à chaque passage de la tâche (toutes les 15 minutes), pas seulement le matin ;
 * - liste d'opposition respectée ; préproduction : adresse de test uniquement ; développement : rien.
 */

/** Rattrapage maximal d'un palier manqué, en jours (les paliers sont espacés d'au moins 7 jours). */
export const RATTRAPAGE_MAX = 6;

/**
 * E-mail « maintenance expirée » : 30 jours APRÈS la fin d'un contrat de maintenance non renouvelé (demande du 15/12/2026).
 * Enregistré avec le palier −30 (affiché « J+30 »). Mêmes garde-fous que les autres paliers.
 */
export const PALIER_EXPIREE = -30;
const JOURS_APRES = -PALIER_EXPIREE;
/** Types de prestation concernés par l'e-mail « maintenance expirée ». */
const AVEC_MAINTENANCE: TypePrestation[] = ["maintenance", "hebergement_domaine_maintenance"];

/** Un contrat ajouté depuis moins de tant de jours est « nouveau » : son premier e-mail part sans attendre le palier suivant. */
export const JOURS_NOUVEAU_CONTRAT = 7;

/**
 * Palier à envoyer aujourd'hui pour cette échéance, ou null. `nouveau` : contrat ajouté récemment et jamais prévenu,
 * le dernier palier dépassé est envoyé même s'il date de plus de 6 jours (le client est prévenu tout de suite).
 */
export function palierDu(echeance: string, aujourdhui: string, paliers: number[], nouveau = false): number | null {
  const jours = joursEntre(aujourdhui, echeance);
  if (jours <= 0) return null;
  const atteints = paliers.filter((p) => p >= jours);
  if (atteints.length === 0) return null;
  const palier = Math.min(...atteints);
  return nouveau || palier - jours <= RATTRAPAGE_MAX ? palier : null;
}

type Candidat = {
  periodeId: string; echeance: string; type: TypePrestation; prestation: string; siteNom: string; clientNom: string; clientId: string; siteId: string;
  /** Contrat ajouté récemment et qui n'a encore reçu aucun e-mail automatique. */
  nouveau: boolean;
};

/** Périodes en cours concernées : prestation active, dernière période du contrat, renouvellement pas encore avancé. */
async function candidats(base: Requetable, aujourdhui: string, reglages: Reglages, horizon: number): Promise<Candidat[]> {
  return periodes(base, reglages, ajouterJours(aujourdhui, 1), ajouterJours(aujourdhui, horizon));
}

/**
 * Périodes dont la fin tombe entre `debut` et `fin` (inclus) : prestation active, dernière période du contrat (pas de période
 * suivante = pas renouvelé), renouvellement pas encore avancé (règle d'arrêt). `maintenance` : seulement les contrats de maintenance.
 */
async function periodes(base: Requetable, reglages: Reglages, debut: string, fin: string, maintenance = false): Promise<Candidat[]> {
  const arret = etapesArret(reglages.arret);
  const l = await lignes<{ id: string; ends_on: string; kind: TypePrestation; label: string | null; site_name: string; client_name: string; client_id: string; site_id: string; nouveau: number }>(
    base,
    `SELECT p.id, p.ends_on, sv.kind, sv.label, s.name AS site_name, c.name AS client_name, c.id AS client_id, s.id AS site_id,
            (p.created_at >= UTC_TIMESTAMP(3) - INTERVAL ${JOURS_NOUVEAU_CONTRAT} DAY
              AND NOT EXISTS (SELECT 1 FROM outbound_emails e WHERE e.period_id = p.id AND e.kind = 'fin_contrat' AND e.status <> 'annule')) AS nouveau
       FROM service_periods p
       JOIN services sv ON sv.id = p.service_id
       JOIN sites s ON s.id = sv.site_id
       JOIN clients c ON c.id = s.client_id
      WHERE sv.status = 'actif' AND sv.archived_at IS NULL AND s.archived_at IS NULL AND c.archived_at IS NULL
        AND p.ends_on BETWEEN ? AND ?
        AND p.stage NOT IN (${arret.map(() => "?").join(",")})
        ${maintenance ? `AND sv.kind IN (${AVEC_MAINTENANCE.map(() => "?").join(",")})` : ""}
        AND NOT EXISTS (SELECT 1 FROM service_periods p2 WHERE p2.service_id = p.service_id AND p2.starts_on > p.starts_on)
      ORDER BY p.ends_on, c.name`,
    [debut, fin, ...(arret as EtapePeriode[]), ...(maintenance ? AVEC_MAINTENANCE : [])],
  );
  return l.map((x) => ({ periodeId: x.id, echeance: x.ends_on, type: x.kind, prestation: x.kind === "autre" && x.label ? x.label : TYPES_PRESTATION[x.kind], siteNom: x.site_name, clientNom: x.client_name, clientId: x.client_id, siteId: x.site_id, nouveau: Number(x.nouveau) === 1 }));
}

/** Modèle HTML relié au type de prestation (seuls ces types sont envoyés automatiquement). */
const modeleHtml = (modeles: Modele[], type: TypePrestation) => {
  const m = modelePropose(modeles, type);
  return m?.format === "html" ? m : null;
};

export type BilanFinContrat = { envoyes: number; erreurs: number; ignores: { site: string; raison: string }[] };

/** Envoie les e-mails du jour (appelée par la tâche du matin ; aussi utilisée par les tests avec un SMTP simulé). */
export async function envoyerFinsDeContrat(
  base: Requetable,
  options: OptionsEnvoi & { aujourdhui?: string; reglages?: Reglages; nouveauxSeulement?: boolean } = {},
): Promise<BilanFinContrat> {
  const aujourdhui = options.aujourdhui ?? aujourdhuiParis();
  const reglages = options.reglages ?? (await lireReglages(base));
  const bilan: BilanFinContrat = { envoyes: 0, erreurs: 0, ignores: [] };
  if (!reglages.finContratAuto) return bilan;
  const [modeles, copie] = await Promise.all([listerModeles(base), adresseHugo(base)]);
  const aFaire: { c: Candidat; palier: number; modele: Modele }[] = [];
  for (const c of await candidats(base, aujourdhui, reglages, Math.max(...reglages.paliersFinContrat))) {
    if (options.nouveauxSeulement && !c.nouveau) continue;
    const palier = palierDu(c.echeance, aujourdhui, reglages.paliersFinContrat, c.nouveau);
    const modele = modeleHtml(modeles, c.type);
    if (palier !== null && modele) aFaire.push({ c, palier, modele });
  }
  // J+30 : contrats de maintenance finis depuis 30 jours (rattrapage de 6 jours au plus), toujours pas renouvelés.
  const expiree = modeles.find((m) => m.code === CODE_MODELE_EXPIREE && m.format === "html");
  if (reglages.expireeAuto && expiree && !options.nouveauxSeulement)
    for (const c of await periodes(base, reglages, ajouterJours(aujourdhui, -JOURS_APRES - RATTRAPAGE_MAX), ajouterJours(aujourdhui, -JOURS_APRES), true))
      aFaire.push({ c, palier: PALIER_EXPIREE, modele: expiree });
  for (const { c, palier, modele } of aFaire) {
    const [deja] = await lignes<{ id: string }>(base, "SELECT id FROM outbound_emails WHERE period_id = ? AND auto_step = ?", [c.periodeId, palier]);
    if (deja) continue;
    // Jamais deux e-mails automatiques le même jour pour une même période.
    const [aujourdhuiDeja] = await lignes<{ id: string }>(
      base,
      "SELECT id FROM outbound_emails WHERE period_id = ? AND kind = 'fin_contrat' AND status <> 'annule' AND DATE(CONVERT_TZ(created_at, '+00:00', 'Europe/Paris')) = ?",
      [c.periodeId, aujourdhui],
    );
    if (aujourdhuiDeja) continue;
    const contexte = await contextePeriode(base, c.periodeId);
    if (!contexte) continue;
    if (!contexte.contact) {
      bilan.ignores.push({ site: c.siteNom, raison: "aucun contact avec une adresse e-mail" });
      continue;
    }
    let brouillon: Awaited<ReturnType<typeof creerBrouillon>>;
    try {
      brouillon = await creerBrouillon(
        base,
        { client: c.clientId, destinataire: contexte.contact.email, ...remplirModele(modele, contexte.variables) },
        TACHE_PLANIFIEE,
        { type: "fin_contrat", periodeId: c.periodeId, modeleId: modele.id, format: "html", palier, copie: copie && copie !== contexte.contact.email ? copie : null },
      );
    } catch (erreur) {
      // Clé unique : un autre calcul vient de créer cet e-mail (jamais de doublon).
      if ((erreur as { code?: string }).code === "ER_DUP_ENTRY") continue;
      throw erreur;
    }
    if (!brouillon.ok) {
      bilan.ignores.push({ site: c.siteNom, raison: brouillon.champs?.destinataire ?? brouillon.erreur });
      continue;
    }
    const envoi = await envoyerEmail(base, brouillon.id, TACHE_PLANIFIEE, options);
    if (envoi.ok) {
      bilan.envoyes += 1;
      continue;
    }
    // Refus avant toute tentative (messagerie non réglée, développement…) : brouillon annulé et palier libéré pour un nouvel essai.
    const annule = await executer(
      base,
      "UPDATE outbound_emails SET status = 'annule', auto_step = NULL, error = ?, updated_at = UTC_TIMESTAMP(3) WHERE id = ? AND status = 'brouillon'",
      [envoi.erreur.slice(0, 500), brouillon.id],
    );
    if (annule.affectedRows === 1) bilan.ignores.push({ site: c.siteNom, raison: envoi.erreur });
    else bilan.erreurs += 1; // tenté mais en erreur ou à vérifier : visible dans E-mails › À vérifier / erreurs
  }
  return bilan;
}

const VERROU = "comhugo_fin_contrat";

/** Tâche du matin : une fois par jour, à partir de l'heure du calcul des rappels, si l'envoi automatique est actif. */
export async function lancerFinsDeContrat(
  base: Pool,
  options: OptionsEnvoi & { maintenant?: Date } = {},
): Promise<{ lance: true; bilan: BilanFinContrat } | { lance: false; raison: string }> {
  const maintenant = options.maintenant ?? new Date();
  const aujourdhui = aujourdhuiParis(maintenant);
  const reglages = await lireReglages(base);
  if (!reglages.finContratAuto) return { lance: false, raison: "envoi automatique désactivé (Règles)" };
  const heure = heureParis(maintenant);
  if (!Number.isInteger(heure) || heure < reglages.heureCalcul) return { lance: false, raison: `avant ${reglages.heureCalcul} h` };
  const [deja] = await lignes<{ id: number }>(base, "SELECT id FROM job_runs WHERE job = 'fin_contrat' AND run_date = ? AND status = 'reussi' LIMIT 1", [aujourdhui]);
  if (deja) return nouveauxContrats(base, options, aujourdhui, reglages);
  const connexion = await base.getConnection();
  try {
    const [verrou] = await lignes<{ ok: number | null }>(connexion, "SELECT GET_LOCK(CONCAT(DATABASE(), ':', ?), 0) AS ok", [VERROU]);
    if (Number(verrou?.ok) !== 1) return { lance: false, raison: "envoi déjà en cours" };
    const execution = await executer(
      connexion,
      "INSERT INTO job_runs (job, trigger_kind, run_date, status, started_at) VALUES ('fin_contrat', 'planifie', ?, 'en_cours', UTC_TIMESTAMP(3))",
      [aujourdhui],
    );
    try {
      const bilan = await envoyerFinsDeContrat(connexion, { ...options, aujourdhui, reglages });
      await executer(connexion, "UPDATE job_runs SET status = 'reussi', details = ?, finished_at = UTC_TIMESTAMP(3) WHERE id = ?", [JSON.stringify(bilan), execution.insertId]);
      return { lance: true, bilan };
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

/**
 * Passage léger (toutes les 15 minutes, après l'envoi du matin) : seulement les contrats ajoutés dans la journée,
 * pour que le client soit prévenu sans attendre le lendemain. Ne fait rien s'il n'y a aucun nouveau contrat concerné.
 */
async function nouveauxContrats(
  base: Pool,
  options: OptionsEnvoi,
  aujourdhui: string,
  reglages: Reglages,
): Promise<{ lance: true; bilan: BilanFinContrat } | { lance: false; raison: string }> {
  const connexion = await base.getConnection();
  try {
    const [verrou] = await lignes<{ ok: number | null }>(connexion, "SELECT GET_LOCK(CONCAT(DATABASE(), ':', ?), 0) AS ok", [VERROU]);
    if (Number(verrou?.ok) !== 1) return { lance: false, raison: "envoi déjà en cours" };
    try {
      const bilan = await envoyerFinsDeContrat(connexion, { ...options, aujourdhui, reglages, nouveauxSeulement: true });
      if (bilan.envoyes === 0 && bilan.erreurs === 0) return { lance: false, raison: "déjà fait aujourd'hui" };
      await executer(
        connexion,
        "INSERT INTO job_runs (job, trigger_kind, run_date, status, details, started_at, finished_at) VALUES ('fin_contrat_nouveaux', 'planifie', ?, 'reussi', ?, UTC_TIMESTAMP(3), UTC_TIMESTAMP(3))",
        [aujourdhui, JSON.stringify(bilan)],
      );
      return { lance: true, bilan };
    } finally {
      await lignes(connexion, "SELECT RELEASE_LOCK(CONCAT(DATABASE(), ':', ?))", [VERROU]);
    }
  } finally {
    connexion.release();
  }
}

// ── Aperçu pour Hugo (page Règles et rappels) ───────────────────────────────

export type EnvoiPrevu = {
  date: string; palier: number; periodeId: string; siteId: string; siteNom: string; clientNom: string; echeance: string; prestation: string; type: TypePrestation; sansModele: boolean;
};

/** Prochains envois automatiques (dans les `jours` à venir), même si l'envoi automatique est désactivé (pour le montrer). */
export async function prochainsEnvois(base: Requetable, jours = 30, aujourdhui = aujourdhuiParis()): Promise<EnvoiPrevu[]> {
  const reglages = await lireReglages(base);
  const modeles = await listerModeles(base);
  const envoyes = new Set(
    (await lignes<{ period_id: string; auto_step: number }>(base, "SELECT period_id, auto_step FROM outbound_emails WHERE auto_step IS NOT NULL")).map(
      (e) => `${e.period_id}:${Number(e.auto_step)}`,
    ),
  );
  const prevus: EnvoiPrevu[] = [];
  for (const c of await candidats(base, aujourdhui, reglages, Math.max(...reglages.paliersFinContrat) + jours)) {
    const sansModele = !modeleHtml(modeles, c.type);
    const dejaDu = palierDu(c.echeance, aujourdhui, reglages.paliersFinContrat, c.nouveau);
    for (const palier of reglages.paliersFinContrat) {
      const date = palier === dejaDu ? aujourdhui : ajouterJours(c.echeance, -palier);
      if (date < aujourdhui || joursEntre(aujourdhui, date) > jours || envoyes.has(`${c.periodeId}:${palier}`)) continue;
      prevus.push({ date, palier, periodeId: c.periodeId, siteId: c.siteId, siteNom: c.siteNom, clientNom: c.clientNom, echeance: c.echeance, prestation: c.prestation, type: c.type, sansModele });
    }
  }
  // J+30 après la fin (contrats de maintenance non renouvelés).
  if (reglages.expireeAuto) {
    const sansModele = !modeles.some((m) => m.code === CODE_MODELE_EXPIREE && m.format === "html");
    for (const c of await periodes(base, reglages, ajouterJours(aujourdhui, -JOURS_APRES - RATTRAPAGE_MAX), ajouterJours(aujourdhui, jours - JOURS_APRES), true)) {
      if (envoyes.has(`${c.periodeId}:${PALIER_EXPIREE}`)) continue;
      const prevue = ajouterJours(c.echeance, JOURS_APRES);
      prevus.push({ date: prevue < aujourdhui ? aujourdhui : prevue, palier: PALIER_EXPIREE, periodeId: c.periodeId, siteId: c.siteId, siteNom: c.siteNom, clientNom: c.clientNom,
        echeance: c.echeance, prestation: c.prestation, type: c.type, sansModele });
    }
  }
  return prevus.sort((a, b) => a.date.localeCompare(b.date) || a.siteNom.localeCompare(b.siteNom, "fr"));
}

export type EnvoiFait = { id: string; palier: number | null; periodeId: string | null; statut: string; destinataire: string; objet: string; date: Date; clientNom: string | null };

/** E-mails automatiques déjà partis (ou tentés), les plus récents d'abord ; ou ceux d'une liste de périodes. */
export async function envoisFaits(base: Requetable, periodes?: string[]): Promise<EnvoiFait[]> {
  if (periodes && periodes.length === 0) return [];
  const l = await lignes<{ id: string; auto_step: number | null; period_id: string | null; status: string; to_email: string; subject: string; created_at: Date; client_name: string | null }>(
    base,
    `SELECT e.id, e.auto_step, e.period_id, e.status, e.to_email, e.subject, e.created_at, c.name AS client_name
       FROM outbound_emails e LEFT JOIN clients c ON c.id = e.client_id
      WHERE e.kind = 'fin_contrat' AND e.status <> 'annule' ${periodes ? `AND e.period_id IN (${periodes.map(() => "?").join(",")})` : ""}
      ORDER BY e.created_at DESC LIMIT 30`,
    periodes ?? [],
  );
  return l.map((e) => ({ id: e.id, palier: e.auto_step === null ? null : Number(e.auto_step), periodeId: e.period_id, statut: e.status, destinataire: e.to_email, objet: e.subject, date: e.created_at, clientNom: e.client_name }));
}

// ── Page « E-mails automatiques » : suivi par site ───────────────────────────

export type EtatPalier =
  | { palier: number; etat: "envoye" | "erreur" | "a_verifier" | "envoi_en_cours" | "brouillon"; date: string; emailId: string; destinataire: string; copie: string | null }
  | { palier: number; etat: "prevu"; date: string }
  | { palier: number; etat: "non_envoye"; date: string };

export type SuiviContrat = { periodeId: string; echeance: string; prestation: string; maintenance: boolean; paliers: EtatPalier[] };
export type SuiviSite = { siteId: string; siteNom: string; siteUrl: string; clientId: string; clientNom: string; logo: string | null; dernier: string; contrats: SuiviContrat[] };

/**
 * E-mails de fin de contrat, regroupés par site puis par contrat (période), avec chaque palier : envoyé (date, lien),
 * prévu (date à venir) ou non envoyé (palier passé sans e-mail : envoi désactivé, devis déjà signé…).
 * Recherche : nom ou adresse du site, nom du client. Sans recherche : les sites des envois les plus récents.
 */
export async function suiviEnvoisAuto(base: Requetable, recherche = "", aujourdhui = aujourdhuiParis()): Promise<SuiviSite[]> {
  const reglages = await lireReglages(base);
  const q = recherche.trim().slice(0, 100);
  const motif = `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
  const filtre = q ? "AND (s.name LIKE ? OR s.url LIKE ? OR c.name LIKE ?)" : "";
  const params = q ? [motif, motif, motif] : [];
  const emails = await lignes<{
    id: string; auto_step: number | null; status: string; created_at: Date; sent_at: Date | null; to_email: string; cc_email: string | null;
    period_id: string; ends_on: string; kind: TypePrestation; label: string | null;
    site_id: string; site_name: string; url: string; client_id: string; client_name: string; logo_version: string | null;
  }>(
    base,
    `SELECT e.id, e.auto_step, e.status, e.created_at, e.sent_at, e.to_email, e.cc_email, p.id AS period_id, p.ends_on, sv.kind, sv.label,
            s.id AS site_id, s.name AS site_name, s.url, c.id AS client_id, c.name AS client_name,
            (SELECT DATE_FORMAT(sl.updated_at, '%Y%m%d%H%i%s%f') FROM site_logos sl WHERE sl.site_id = s.id) AS logo_version
       FROM outbound_emails e
       JOIN service_periods p ON p.id = e.period_id
       JOIN services sv ON sv.id = p.service_id
       JOIN sites s ON s.id = sv.site_id
       JOIN clients c ON c.id = s.client_id
      WHERE e.kind = 'fin_contrat' AND e.status <> 'annule' AND e.auto_step IS NOT NULL ${filtre}
      ORDER BY e.created_at DESC LIMIT 600`,
    params,
  );
  // Contrats à venir (pas encore d'e-mail) : seulement en recherche, pour voir ce qui est prévu pour ce site.
  const prevus = q ? await prochainsEnvois(base, 120, aujourdhui) : [];
  const motifMin = q.toLowerCase();

  const sites = new Map<string, SuiviSite>();
  const contrats = new Map<string, SuiviContrat & { envoyes: Map<number, EtatPalier> }>();
  const contrat = (siteId: string, periodeId: string, echeance: string, prestation: string, type: TypePrestation) => {
    let k = contrats.get(periodeId);
    if (!k) {
      k = { periodeId, echeance, prestation, maintenance: AVEC_MAINTENANCE.includes(type), paliers: [], envoyes: new Map() };
      contrats.set(periodeId, k);
      sites.get(siteId)!.contrats.push(k);
    }
    return k;
  };
  const jour = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris" }).format(d);
  for (const e of emails) {
    if (!sites.has(e.site_id))
      sites.set(e.site_id, { siteId: e.site_id, siteNom: e.site_name, siteUrl: e.url, clientId: e.client_id, clientNom: e.client_name, logo: e.logo_version, dernier: jour(e.created_at), contrats: [] });
    const k = contrat(e.site_id, e.period_id, e.ends_on, e.kind === "autre" && e.label ? e.label : TYPES_PRESTATION[e.kind], e.kind);
    const palier = Number(e.auto_step);
    if (!k.envoyes.has(palier))
      k.envoyes.set(palier, { palier, etat: e.status as "envoye", date: jour(e.sent_at ?? e.created_at), emailId: e.id, destinataire: e.to_email, copie: e.cc_email });
  }
  for (const p of prevus) {
    if (motifMin && !`${p.siteNom} ${p.clientNom}`.toLowerCase().includes(motifMin)) continue;
    if (!sites.has(p.siteId)) {
      const [s] = await lignes<{ url: string; client_id: string; logo_version: string | null }>(
        base,
        `SELECT s.url, s.client_id, (SELECT DATE_FORMAT(sl.updated_at, '%Y%m%d%H%i%s%f') FROM site_logos sl WHERE sl.site_id = s.id) AS logo_version FROM sites s WHERE s.id = ?`,
        [p.siteId],
      );
      sites.set(p.siteId, { siteId: p.siteId, siteNom: p.siteNom, siteUrl: s?.url ?? "", clientId: s?.client_id ?? "", clientNom: p.clientNom, logo: s?.logo_version ?? null, dernier: "", contrats: [] });
    }
    contrat(p.siteId, p.periodeId, p.echeance, p.prestation, p.type);
  }
  for (const k of contrats.values()) {
    const apres = reglages.expireeAuto && k.maintenance ? [PALIER_EXPIREE] : [];
    const paliers = [...new Set([...reglages.paliersFinContrat, ...apres, ...k.envoyes.keys()])].sort((a, b) => b - a);
    k.paliers = paliers.map((palier) => {
      const fait = k.envoyes.get(palier);
      if (fait) return fait;
      const date = ajouterJours(k.echeance, -palier);
      return date >= aujourdhui ? { palier, etat: "prevu", date } : { palier, etat: "non_envoye", date };
    });
  }
  for (const s of sites.values()) s.contrats.sort((a, b) => b.echeance.localeCompare(a.echeance));
  return [...sites.values()].slice(0, q ? 50 : 30);
}
