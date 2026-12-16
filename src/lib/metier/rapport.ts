import { randomUUID } from "node:crypto";
import type { Pool } from "mysql2/promise";
import { journaliser } from "@/lib/auth/commun";
import { executer, lignes, type Requetable } from "@/lib/db";
import { aujourdhuiParis, joursEntre } from "./dates";
import { gabaritInterne, type Bloc, type ElementCarte } from "@/lib/emails/gabarit-interne";
import { envoyerAHugo, type OptionsMessage } from "./messages-hugo";
import { ETAPES_PERIODE, STATUTS_EMAIL, type StatutEmail, type TypePrestation } from "./libelles";
import { listerPrestations, type Prestation } from "./prestations";
import { listerProspects, type ProspectListe } from "./prospects";
import { heureParis, listerRappels, type Rappel } from "./rappels";
import { lireReglages } from "./reglages";
import { delaiTexte } from "./renouvellements";
import { listerIncidents, type IncidentListe } from "./surveillance";
import { listerInterventions, type Intervention } from "./technique";
import { echec, formaterDate, formaterHorodatage, type Auteur, type ResultatMetier } from "./validation";

/**
 * Rapport quotidien (cahier des charges, § 5) : chaque matin, à l'heure réglée (9 h par défaut, heure de Paris),
 * l'application passe en revue les prestations, rappels, e-mails, relances et alertes techniques, puis range chaque
 * élément en « urgent », « à prévoir » ou « aucune intervention ».
 * Le rapport est conservé tel quel (un par jour). Un résumé peut être envoyé par e-mail à Hugo, à lui seul :
 * le rapport ne crée ni n'envoie jamais aucun e-mail à un client.
 */

// ── Contenu ─────────────────────────────────────────────────────────────────

export const RUBRIQUES = {
  surveillance: "Sites hors ligne ou signe de piratage",
  emails: "E-mails et rappels à valider",
  expires: "Contrats arrivés à échéance",
  devis_a_preparer: "Devis à préparer",
  devis_envoyes: "Devis envoyés, en attente de signature",
  a_confirmer: "Renouvellements à confirmer (devis signé)",
  recontacter: "Prospects à recontacter",
  technique: "Sites avec une alerte technique urgente",
} as const;
export type Rubrique = keyof typeof RUBRIQUES;

export const PRIORITES = { urgent: "Urgent", a_prevoir: "À prévoir" } as const;
export type Priorite = keyof typeof PRIORITES;

/** Éléments qui ne demandent aucune intervention (comptés, avec quelques exemples). */
export const SANS_INTERVENTION = {
  a_jour: "Contrats en cours, date limite de signature dans plus de 60 jours",
  renouveles: "Renouvellements confirmés",
  rappels_envoyes: "Rappels déjà envoyés (30 derniers jours)",
  suspendus: "Prestations suspendues",
  resilies: "Prestations résiliées",
} as const;
export type CleSansIntervention = keyof typeof SANS_INTERVENTION;

export type ElementRapport = {
  /** Identifiant stable de l'élément (ex. « prestation-… »). */
  cle: string;
  rubrique: Rubrique;
  priorite: Priorite;
  titre: string;
  detail: string;
  /** Page de l'application où traiter l'élément. */
  lien: string;
  /** Date utile (date limite, échéance, relance…), AAAA-MM-JJ. */
  date: string | null;
  /** Jours entre le jour du rapport et cette date (négatif : dépassée). */
  jours: number | null;
  clientId: string | null;
  clientNom: string | null;
  type: TypePrestation | null;
  formuleId: string | null;
  formuleNom: string | null;
  /** Étape du renouvellement (ou « expire »). */
  etape: string | null;
};

export type ChiffresRapport = {
  urgents: number;
  aPrevoir: number;
  /** Prestations non réglées dont l'échéance tombe dans les 60 prochains jours. */
  echeances60: number;
  /** Rappels à traiter et brouillons de rappel. */
  aValider: number;
};

export type ContenuRapport = {
  version: 1;
  jour: string;
  genereLe: string;
  chiffres: ChiffresRapport;
  elements: ElementRapport[];
  sansIntervention: Record<CleSansIntervention, { nombre: number; exemples: string[] }>;
};

export type EmailEnAttente = {
  id: string;
  type: string;
  statut: StatutEmail;
  objet: string;
  destinataire: string;
  clientId: string | null;
  clientNom: string | null;
  prospectNom: string | null;
};

export type DonneesRapport = {
  aujourdhui: string;
  /** Prestations non archivées, actives, suspendues ou résiliées, avec leur dernière période. */
  prestations: Prestation[];
  /** Rappels à traiter. */
  rappels: Rappel[];
  /** E-mails aux clients ou prospects : brouillons, erreurs, envois à vérifier. */
  emails: EmailEnAttente[];
  /** Prospects dont une relance est à faire. */
  relances: ProspectListe[];
  interventions: Intervention[];
  /** Incidents de surveillance en cours (site hors ligne, signe de piratage). */
  incidents?: IncidentListe[];
  rappelsEnvoyes30j: number;
};

const LIMITE_EXEMPLES = 30;

/** Calcul pur du rapport : aucune lecture ni écriture, donc entièrement testable. */
export function construireRapport(d: DonneesRapport, genereLe: Date = new Date()): ContenuRapport {
  const elements: ElementRapport[] = [];
  const sans: Record<CleSansIntervention, string[]> = { a_jour: [], renouveles: [], rappels_envoyes: [], suspendus: [], resilies: [] };
  let echeances60 = 0;
  const parPrestation = new Map(d.prestations.map((p) => [p.id, p]));
  const avecRappel = new Set(d.rappels.map((r) => r.prestationId));
  const vide = { clientId: null, clientNom: null, type: null, formuleId: null, formuleNom: null, etape: null } as const;

  for (const r of d.rappels) {
    const p = parPrestation.get(r.prestationId);
    const jours = joursEntre(d.aujourdhui, r.limiteDevis);
    elements.push({
      cle: `rappel-${r.id}`,
      rubrique: "emails",
      priorite: "urgent",
      titre: `${r.prestation} · ${r.siteNom}`,
      detail: `Rappel J-${r.delai} à traiter : préparez et validez l'e-mail de renouvellement (date limite de signature le ${formaterDate(r.limiteDevis)}, ${delaiTexte(jours)}).`,
      lien: "/rappels",
      date: r.limiteDevis,
      jours,
      clientId: r.clientId,
      clientNom: r.clientNom,
      type: r.type,
      formuleId: p?.formuleId ?? null,
      formuleNom: p?.formuleNom ?? null,
      etape: r.etape,
    });
  }

  for (const e of d.emails) {
    const qui = e.clientNom ?? e.prospectNom ?? e.destinataire;
    const detail =
      e.statut === "brouillon"
        ? `Brouillon à relire et valider, pour ${e.destinataire}.`
        : e.statut === "a_verifier"
          ? `Envoi incertain à ${e.destinataire} : vérifiez dans votre messagerie s'il est parti.`
          : `${STATUTS_EMAIL[e.statut]} : ${e.destinataire}. Corrigez puis renvoyez.`;
    elements.push({
      ...vide,
      cle: `email-${e.id}`,
      rubrique: "emails",
      priorite: e.statut !== "brouillon" || e.type === "rappel" ? "urgent" : "a_prevoir",
      titre: `${e.objet} · ${qui}`,
      detail,
      lien: `/emails/${e.id}`,
      date: null,
      jours: null,
      clientId: e.clientId,
      clientNom: e.clientNom,
    });
  }

  for (const p of d.prestations) {
    if (!p.periode || !p.etat) continue;
    const nom = `${p.libelle} · ${p.siteNom}`;
    if (p.statut === "resilie" || p.etat.code === "resilie") {
      sans.resilies.push(nom);
      continue;
    }
    if (p.statut === "suspendu") {
      sans.suspendus.push(nom);
      continue;
    }
    if (p.etat.code === "confirme") {
      sans.renouveles.push(nom);
      continue;
    }
    const jE = p.etat.joursAvantEcheance;
    const jL = joursEntre(d.aujourdhui, p.periode.limiteDevis);
    if (jE >= 0 && jE <= 60) echeances60++;
    const commun = {
      cle: `prestation-${p.id}`,
      titre: nom,
      lien: `/prestations/${p.id}`,
      clientId: p.clientId,
      clientNom: p.clientNom,
      type: p.type,
      formuleId: p.formuleId,
      formuleNom: p.formuleNom,
      etape: p.etat.code,
    };
    const echeance = `échéance le ${formaterDate(p.periode.echeance)}`;
    if (p.etat.code === "expire") {
      elements.push({ ...commun, rubrique: "expires", priorite: "urgent", date: p.periode.echeance, jours: jE,
        detail: `Échéance dépassée (${formaterDate(p.periode.echeance)}, ${delaiTexte(jE)}) sans renouvellement confirmé ni résiliation : renouvelez ou résiliez.` });
    } else if (p.periode.etape === "devis_signe") {
      elements.push({ ...commun, rubrique: "a_confirmer", priorite: jE <= 15 ? "urgent" : "a_prevoir", date: p.periode.echeance, jours: jE,
        detail: `Devis signé : renouvelez la prestation puis passez-la « Renouvellement confirmé » (${echeance}, ${delaiTexte(jE)}).` });
    } else if (p.periode.etape === "devis_envoye") {
      elements.push({ ...commun, rubrique: "devis_envoyes", priorite: jL <= 7 ? "urgent" : "a_prevoir", date: p.periode.limiteDevis, jours: jL,
        detail: jL < 0
          ? `Date limite de signature dépassée (${formaterDate(p.periode.limiteDevis)}) : relancez le client (${echeance}).`
          : `En attente de signature, date limite le ${formaterDate(p.periode.limiteDevis)} (${delaiTexte(jL)}) ; ${echeance}.` });
    } else if (p.periode.etape === "a_preparer" || jL <= 60) {
      if (avecRappel.has(p.id)) continue; // l'action du jour est le rappel, déjà listé
      elements.push({ ...commun, rubrique: "devis_a_preparer", priorite: jL <= 7 ? "urgent" : "a_prevoir", date: p.periode.limiteDevis, jours: jL,
        detail: jL < 0
          ? `Date limite de signature dépassée (${formaterDate(p.periode.limiteDevis)}) sans devis envoyé ; ${echeance}.`
          : `Devis à préparer et envoyer avant le ${formaterDate(p.periode.limiteDevis)} (${delaiTexte(jL)}) ; ${echeance}.` });
    } else {
      sans.a_jour.push(nom);
    }
  }

  for (const p of d.relances) {
    if (p.relance.etat !== "a_faire") continue;
    elements.push({
      ...vide,
      cle: `prospect-${p.id}`,
      rubrique: "recontacter",
      priorite: p.relance.jours <= -7 ? "urgent" : "a_prevoir",
      titre: p.entreprise,
      detail: `Relance n° ${p.relance.rang} sur ${p.relance.total} prévue le ${formaterDate(p.relance.date)} (${delaiTexte(p.relance.jours)}) : relancez par e-mail ou par téléphone.`,
      lien: `/prospection/${p.id}`,
      date: p.relance.date,
      jours: p.relance.jours,
    });
  }

  for (const i of d.interventions) {
    const urgentes = i.alertes.filter((a) => a.niveau === "urgent");
    if (!urgentes.length) continue;
    elements.push({
      ...vide,
      cle: `site-${i.siteId}`,
      rubrique: "technique",
      priorite: "urgent",
      titre: i.siteNom,
      detail: `${urgentes[0].message.replace(/\.$/, "")}${urgentes.length > 1 ? ` (et ${urgentes.length - 1} autre${urgentes.length > 2 ? "s" : ""} alerte${urgentes.length > 2 ? "s" : ""} urgente${urgentes.length > 2 ? "s" : ""})` : ""}.`,
      lien: `/sites/${i.siteId}/technique`,
      date: null,
      jours: null,
      clientId: i.clientId,
      clientNom: i.clientNom,
    });
  }

  for (const i of d.incidents ?? []) {
    elements.push({
      ...vide,
      cle: `surveillance-${i.id}`,
      rubrique: "surveillance",
      priorite: "urgent",
      titre: i.siteNom,
      detail: i.type === "panne"
        ? `Hors ligne depuis le ${formaterHorodatage(i.debut)} : ${i.resume.replace(/\.$/, "")}.`
        : `Signe de piratage possible (depuis le ${formaterHorodatage(i.debut)}) : ${i.resume.replace(/\.$/, "")}. À vérifier.`,
      lien: "/surveillance",
      date: null,
      jours: null,
      clientId: i.clientId,
      clientNom: i.clientNom,
    });
  }

  const ordreRubrique = Object.keys(RUBRIQUES) as Rubrique[];
  elements.sort(
    (a, b) =>
      (a.priorite === b.priorite ? 0 : a.priorite === "urgent" ? -1 : 1) ||
      ordreRubrique.indexOf(a.rubrique) - ordreRubrique.indexOf(b.rubrique) ||
      (a.date ?? "9999").localeCompare(b.date ?? "9999") ||
      a.titre.localeCompare(b.titre, "fr"),
  );

  const resume = (liste: string[]) => ({ nombre: liste.length, exemples: [...liste].sort((a, b) => a.localeCompare(b, "fr")).slice(0, LIMITE_EXEMPLES) });
  return {
    version: 1,
    jour: d.aujourdhui,
    genereLe: genereLe.toISOString(),
    chiffres: {
      urgents: elements.filter((e) => e.priorite === "urgent").length,
      aPrevoir: elements.filter((e) => e.priorite === "a_prevoir").length,
      echeances60,
      aValider: d.rappels.length + d.emails.filter((e) => e.statut === "brouillon" && e.type === "rappel").length,
    },
    elements,
    sansIntervention: {
      a_jour: resume(sans.a_jour),
      renouveles: resume(sans.renouveles),
      rappels_envoyes: { nombre: d.rappelsEnvoyes30j, exemples: [] },
      suspendus: resume(sans.suspendus),
      resilies: resume(sans.resilies),
    },
  };
}

// ── Filtres (tableau de bord et page du rapport) ────────────────────────────

export const HORIZONS = {
  depasse: "Dépassée",
  "7": "Sous 7 jours",
  "30": "Sous 30 jours",
  "60": "Sous 60 jours",
  plus: "Au-delà de 60 jours",
} as const;
export type Horizon = keyof typeof HORIZONS;

export type FiltresRapport = {
  client?: string | null;
  type?: string | null;
  formule?: string | null;
  etape?: string | null;
  priorite?: string | null;
  rubrique?: string | null;
  horizon?: string | null;
  /** Date utile comprise entre du et au (AAAA-MM-JJ). */
  du?: string | null;
  au?: string | null;
};

const DATE = /^\d{4}-\d{2}-\d{2}$/;

export function filtrerElements(elements: ElementRapport[], f: FiltresRapport): ElementRapport[] {
  return elements.filter((e) => {
    if (f.client && e.clientId !== f.client) return false;
    if (f.type && e.type !== f.type) return false;
    if (f.formule && e.formuleId !== f.formule) return false;
    if (f.etape && e.etape !== f.etape) return false;
    if (f.priorite && e.priorite !== f.priorite) return false;
    if (f.rubrique && e.rubrique !== f.rubrique) return false;
    if (f.horizon && f.horizon in HORIZONS) {
      if (e.jours === null) return false;
      const j = e.jours;
      const ok = { depasse: j < 0, "7": j >= 0 && j <= 7, "30": j >= 0 && j <= 30, "60": j >= 0 && j <= 60, plus: j > 60 }[f.horizon as Horizon];
      if (!ok) return false;
    }
    if (f.du && DATE.test(f.du) && (!e.date || e.date < f.du)) return false;
    if (f.au && DATE.test(f.au) && (!e.date || e.date > f.au)) return false;
    return true;
  });
}

/** Libellé d'étape lisible (« expire » compris). */
export function libelleEtape(etape: string): string {
  return etape === "expire" ? "Expiré" : (ETAPES_PERIODE as Record<string, string>)[etape] ?? etape;
}

// ── Lecture des données ─────────────────────────────────────────────────────

async function emailsEnAttente(base: Requetable): Promise<EmailEnAttente[]> {
  const resultat = await lignes<{
    id: string; kind: string; status: StatutEmail; subject: string; to_email: string;
    client_id: string | null; client_name: string | null; prospect_name: string | null;
  }>(
    base,
    `SELECT e.id, e.kind, e.status, e.subject, e.to_email, e.client_id, c.name AS client_name, p.company_name AS prospect_name
       FROM outbound_emails e
       LEFT JOIN clients c ON c.id = e.client_id
       LEFT JOIN prospects p ON p.id = e.prospect_id
      WHERE e.status IN ('brouillon', 'erreur', 'a_verifier') AND e.kind NOT IN ('essai', 'rapport', 'alerte')
      ORDER BY e.created_at
      LIMIT 300`,
  );
  return resultat.map((l) => ({
    id: l.id, type: l.kind, statut: l.status, objet: l.subject, destinataire: l.to_email,
    clientId: l.client_id, clientNom: l.client_name, prospectNom: l.prospect_name,
  }));
}

export async function lireDonneesRapport(base: Requetable, aujourdhui = aujourdhuiParis()): Promise<DonneesRapport> {
  const [prestations, rappels, emails, prospects, interventions, incidents, [envoyes]] = await Promise.all([
    listerPrestations(base, { toutes: true }, aujourdhui),
    listerRappels(base),
    emailsEnAttente(base),
    listerProspects(base, {}, aujourdhui),
    listerInterventions(base),
    listerIncidents(base, { ouverts: true }),
    lignes<{ n: number }>(
      base,
      "SELECT COUNT(*) AS n FROM outbound_emails WHERE kind = 'rappel' AND status = 'envoye' AND sent_at >= UTC_TIMESTAMP(3) - INTERVAL 30 DAY",
    ),
  ]);
  return {
    aujourdhui,
    prestations,
    rappels,
    emails,
    relances: prospects.filter((p) => p.relance.etat === "a_faire"),
    interventions,
    incidents,
    rappelsEnvoyes30j: Number(envoyes?.n ?? 0),
  };
}

/** Rapport calculé à l'instant (tableau de bord), sans rien enregistrer. */
export async function rapportEnDirect(base: Requetable, aujourdhui = aujourdhuiParis()): Promise<ContenuRapport> {
  return construireRapport(await lireDonneesRapport(base, aujourdhui));
}

// ── Rapports enregistrés ────────────────────────────────────────────────────

export type RapportEnregistre = {
  id: string;
  jour: string;
  contenu: ContenuRapport;
  planifie: boolean;
  emailId: string | null;
  emailStatut: StatutEmail | null;
  emailEnvoyeA: string | null;
  emailNote: string | null;
  creeLe: Date;
  modifieLe: Date;
};

type LigneRapport = {
  id: string;
  report_date: string;
  content: string | ContenuRapport;
  scheduled_at: Date | null;
  email_id: string | null;
  email_status: StatutEmail | null;
  email_delivered_to: string | null;
  email_note: string | null;
  created_at: Date;
  updated_at: Date;
};

const SELECTION = `SELECT r.*, e.status AS email_status, e.delivered_to AS email_delivered_to
  FROM daily_reports r LEFT JOIN outbound_emails e ON e.id = r.email_id`;

const versRapport = (l: LigneRapport): RapportEnregistre => ({
  id: l.id,
  jour: l.report_date,
  contenu: typeof l.content === "string" ? (JSON.parse(l.content) as ContenuRapport) : l.content,
  planifie: l.scheduled_at !== null,
  emailId: l.email_id,
  emailStatut: l.email_status,
  emailEnvoyeA: l.email_delivered_to,
  emailNote: l.email_note,
  creeLe: l.created_at,
  modifieLe: l.updated_at,
});

export async function lireRapport(base: Requetable, jour: string): Promise<RapportEnregistre | null> {
  if (!DATE.test(jour)) return null;
  const [l] = await lignes<LigneRapport>(base, `${SELECTION} WHERE r.report_date = ?`, [jour]);
  return l ? versRapport(l) : null;
}

export type ResumeRapport = { jour: string; urgents: number; aPrevoir: number; emailStatut: StatutEmail | null; emailNote: string | null };

/** Anciens rapports, du plus récent au plus ancien. */
export async function listerRapports(base: Requetable, limite = 120): Promise<ResumeRapport[]> {
  const resultat = await lignes<{ report_date: string; urgent_count: number; planned_count: number; email_status: StatutEmail | null; email_note: string | null }>(
    base,
    `SELECT r.report_date, r.urgent_count, r.planned_count, e.status AS email_status, r.email_note
       FROM daily_reports r LEFT JOIN outbound_emails e ON e.id = r.email_id
      ORDER BY r.report_date DESC LIMIT ${Math.max(1, Math.min(500, Math.floor(limite)))}`,
  );
  return resultat.map((l) => ({ jour: l.report_date, urgents: Number(l.urgent_count), aPrevoir: Number(l.planned_count), emailStatut: l.email_status, emailNote: l.email_note }));
}

/** Enregistre (ou remplace, pour le même jour) le contenu du rapport. */
async function enregistrerRapport(base: Requetable, contenu: ContenuRapport, planifie: boolean): Promise<void> {
  await executer(
    base,
    `INSERT INTO daily_reports (id, report_date, content, urgent_count, planned_count, scheduled_at, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ${planifie ? "UTC_TIMESTAMP(3)" : "NULL"}, UTC_TIMESTAMP(3), UTC_TIMESTAMP(3))
     ON DUPLICATE KEY UPDATE content = VALUES(content), urgent_count = VALUES(urgent_count), planned_count = VALUES(planned_count),
       scheduled_at = COALESCE(scheduled_at, VALUES(scheduled_at)), updated_at = VALUES(updated_at)`,
    [randomUUID(), contenu.jour, JSON.stringify(contenu), Math.min(contenu.chiffres.urgents, 65535), Math.min(contenu.chiffres.aPrevoir, 65535)],
  );
}

// ── Résumé par e-mail (à Hugo seul) ─────────────────────────────────────────

const date = (jour: string) => formaterDate(jour);

/** Texte du résumé (le lien mène au rapport complet dans l'application). */
export function texteResume(c: ContenuRapport, adresseApp: string): { objet: string; corps: string } {
  const { urgents, aPrevoir, echeances60 } = c.chiffres;
  const objet = `Rapport du ${date(c.jour)} — ${urgents} urgent${urgents > 1 ? "s" : ""}, ${aPrevoir} à prévoir`;
  const bloc = (priorite: Priorite) => {
    const liste = c.elements.filter((e) => e.priorite === priorite);
    if (!liste.length) return [`**${PRIORITES[priorite]}** : rien.`];
    const lignes: string[] = [`**${PRIORITES[priorite]} (${liste.length})**`];
    for (const r of Object.keys(RUBRIQUES) as Rubrique[]) {
      const deLaRubrique = liste.filter((e) => e.rubrique === r);
      if (!deLaRubrique.length) continue;
      lignes.push("", `${RUBRIQUES[r]} :`);
      for (const e of deLaRubrique.slice(0, 15)) lignes.push(`• ${e.titre} — ${e.detail}`);
      if (deLaRubrique.length > 15) lignes.push(`• … et ${deLaRubrique.length - 15} autre(s) dans l'application.`);
    }
    return lignes;
  };
  const sans = (Object.keys(SANS_INTERVENTION) as CleSansIntervention[])
    .filter((k) => c.sansIntervention[k].nombre > 0)
    .map((k) => `${SANS_INTERVENTION[k]} : ${c.sansIntervention[k].nombre}`);
  const lien = adresseApp ? `${adresseApp.replace(/\/+$/, "")}/rapports/${c.jour}` : "";
  const corps = [
    "Bonjour Hugo,",
    "",
    `Voici le rapport du ${date(c.jour)} : ${urgents} action${urgents > 1 ? "s" : ""} urgente${urgents > 1 ? "s" : ""}, ${aPrevoir} à prévoir, ${echeances60} échéance${echeances60 > 1 ? "s" : ""} dans les 60 jours.`,
    "",
    ...bloc("urgent"),
    "",
    ...bloc("a_prevoir"),
    "",
    "**Aucune intervention nécessaire**",
    ...(sans.length ? sans : ["rien à signaler."]),
    "",
    lien ? `Rapport complet : ${lien}` : "Rapport complet : dans l'application, rubrique Rapports.",
    "",
    "Ce message vous est destiné : aucun e-mail n'a été envoyé à vos clients.",
  ].join("\n");
  return { objet, corps };
}

const EMOJIS: Record<Rubrique, string> = {
  surveillance: "🚨", emails: "✉️", expires: "⌛", devis_a_preparer: "📝", devis_envoyes: "📨", a_confirmer: "✅", recontacter: "📞", technique: "🔧",
};
const JOURS_SEMAINE = ["dimanche", "lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi"];

/** Pastille de délai d'un élément : « aujourd'hui », « dans 10 j », « dépassé de 16 j ». */
function pastille(e: ElementRapport): ElementCarte["badge"] {
  if (e.jours === null) return null;
  if (e.jours < 0) return { texte: `dépassé de ${-e.jours} j`, ton: "rouge" };
  if (e.jours === 0) return { texte: "aujourd'hui", ton: "rouge" };
  if (e.jours === 1) return { texte: "demain", ton: "orange" };
  return { texte: `dans ${e.jours} j`, ton: e.jours <= 15 ? "orange" : "gris" };
}

/** Version mise en page du résumé (même contenu que le texte) : bandeau, chiffres en tuiles, une carte par rubrique. */
export function htmlResume(c: ContenuRapport, adresseApp: string): string {
  const { urgents, aPrevoir, echeances60, aValider } = c.chiffres;
  const base = adresseApp.replace(/\/+$/, "");
  const absolu = (lien: string) => (base && lien.startsWith("/") ? `${base}${lien}` : null);
  const jourSemaine = JOURS_SEMAINE[new Date(`${c.jour}T12:00:00Z`).getUTCDay()];
  const sections = (priorite: Priorite): Bloc[] => {
    const liste = c.elements.filter((e) => e.priorite === priorite);
    const ton = priorite === "urgent" ? "rouge" : "orange";
    if (!liste.length)
      return [{ type: "texte", html: `<strong>${priorite === "urgent" ? "🔴 Urgent" : "🟠 À prévoir"}</strong> : rien du tout. ${priorite === "urgent" ? "Profitez-en ☕" : "👌"}` }];
    return [
      { type: "texte", html: `<strong style="font-size:17px;">${priorite === "urgent" ? "🔴 Urgent" : "🟠 À prévoir"} (${liste.length})</strong>` },
      ...(Object.keys(RUBRIQUES) as Rubrique[]).flatMap((r): Bloc[] => {
        const deLaRubrique = liste.filter((e) => e.rubrique === r);
        if (!deLaRubrique.length) return [];
        return [{
          type: "section", emoji: EMOJIS[r], titre: RUBRIQUES[r], ton,
          elements: deLaRubrique.slice(0, 15).map((e) => ({ titre: e.titre, detail: e.detail, lien: absolu(e.lien), badge: pastille(e) })),
          plus: deLaRubrique.length > 15 ? `… et ${deLaRubrique.length - 15} autre(s) dans l'application.` : null,
        }];
      }),
    ];
  };
  const sans = (Object.keys(SANS_INTERVENTION) as CleSansIntervention[])
    .filter((k) => c.sansIntervention[k].nombre > 0)
    .map((k) => `${SANS_INTERVENTION[k]} : **${c.sansIntervention[k].nombre}**`);
  const lienRapport = base ? `${base}/rapports/${c.jour}` : null;
  return gabaritInterne({
    objet: texteResume(c, adresseApp).objet,
    apercu: urgents ? `${urgents} urgent${urgents > 1 ? "s" : ""}, ${aPrevoir} à prévoir, ${echeances60} échéance${echeances60 > 1 ? "s" : ""} dans les 60 jours.` : "Rien d'urgent aujourd'hui.",
    bandeau: urgents
      ? { emoji: "🔥", surtitre: `Rapport du ${jourSemaine} ${date(c.jour)}`, titre: `${urgents} action${urgents > 1 ? "s" : ""} urgente${urgents > 1 ? "s" : ""}`, soustitre: `Bon ${jourSemaine}, Hugo ! On commence par le rouge, le reste peut attendre.`, ton: "encre" }
      : { emoji: "☀️", surtitre: `Rapport du ${jourSemaine} ${date(c.jour)}`, titre: "Journée calme", soustitre: `Bon ${jourSemaine}, Hugo ! Rien d'urgent ce matin.`, ton: "vert" },
    blocs: [
      { type: "chiffres", tuiles: [
        { valeur: String(urgents), libelle: "Urgent", ton: urgents ? "rouge" : "gris" },
        { valeur: String(aPrevoir), libelle: "À prévoir", ton: aPrevoir ? "orange" : "gris" },
        { valeur: String(echeances60), libelle: "Échéances 60 j", ton: "bleu" },
        { valeur: String(aValider), libelle: "À valider", ton: aValider ? "violet" : "gris" },
      ] },
      ...sections("urgent"),
      ...sections("a_prevoir"),
      { type: "liste", emoji: "😌", titre: "Aucune intervention nécessaire", lignes: sans.length ? sans : ["rien à signaler."] },
      ...(lienRapport ? [{ type: "bouton" as const, libelle: "Ouvrir le rapport complet", lien: lienRapport }] : []),
    ],
    pied: "Ce message vous est destiné : **aucun e-mail n'a été envoyé à vos clients.**",
  });
}

export type OptionsResume = OptionsMessage;

/**
 * Envoie le résumé d'un rapport à Hugo seul (adresse réglée dans Règles), jamais à un client.
 * `reserver` : pour la tâche planifiée, le résumé du jour n'est envoyé qu'une seule fois (réservation en base avant l'envoi).
 */
export async function envoyerResume(
  base: Requetable,
  jour: string,
  auteur: Auteur | null,
  options: OptionsResume & { reserver?: boolean } = {},
): Promise<ResultatMetier<{ emailId: string }>> {
  const rapport = await lireRapport(base, jour);
  if (!rapport) return echec("Rapport introuvable.");
  const adresseApp = options.adresseApp ?? process.env.APP_URL ?? "";
  const { objet, corps } = texteResume(rapport.contenu, adresseApp);
  const { reserver, ...envoi } = options;
  const resultat = await envoyerAHugo(base, { type: "rapport", objet, corps, html: htmlResume(rapport.contenu, adresseApp) }, auteur, {
    ...envoi,
    reserver: async (emailId) => {
      const r = await executer(
        base,
        `UPDATE daily_reports SET email_id = ?, email_note = NULL WHERE id = ?${reserver ? " AND email_id IS NULL" : ""}`,
        [emailId, rapport.id],
      );
      return r.affectedRows === 1;
    },
  });
  if (!resultat.ok) {
    if (resultat.erreur === "déjà envoyé") return echec("Le résumé de ce jour a déjà été envoyé.");
    const note = `Résumé non envoyé : ${resultat.erreur}`;
    await executer(base, "UPDATE daily_reports SET email_note = ?, updated_at = UTC_TIMESTAMP(3) WHERE id = ?", [note.slice(0, 300), rapport.id]);
    return echec(note);
  }
  return { ok: true, emailId: resultat.emailId };
}

// ── Tâche du matin ──────────────────────────────────────────────────────────

const VERROU = "comhugo_rapport_quotidien";

export type ResultatRapport =
  | { lance: true; jour: string; urgents: number; aPrevoir: number; email: string }
  | { lance: false; raison: string };

/**
 * Rapport du jour. Tâche planifiée : une seule fois par jour, à partir de l'heure réglée (rattrape une heure manquée),
 * puis envoi du résumé à Hugo si le réglage le prévoit. Lancement manuel : recalcule le rapport du jour, sans e-mail.
 */
export async function lancerRapport(
  base: Pool,
  options: { declenchement: "planifie" | "manuel"; maintenant?: Date; auteur?: Auteur } & OptionsResume = { declenchement: "planifie" },
): Promise<ResultatRapport> {
  const maintenant = options.maintenant ?? new Date();
  const jour = aujourdhuiParis(maintenant);
  const reglages = await lireReglages(base);
  if (options.declenchement === "planifie") {
    // Jamais avant le calcul des rappels du matin : le rapport doit les compter.
    const seuil = Math.max(reglages.heureRapport, reglages.heureCalcul);
    const heure = heureParis(maintenant);
    if (!Number.isInteger(heure) || heure < seuil) return { lance: false, raison: `avant ${seuil} h` };
    const [deja] = await lignes<{ id: string }>(base, "SELECT id FROM daily_reports WHERE report_date = ? AND scheduled_at IS NOT NULL", [jour]);
    if (deja) return { lance: false, raison: "déjà fait aujourd'hui" };
  }

  const connexion = await base.getConnection();
  try {
    const [verrou] = await lignes<{ ok: number | null }>(connexion, "SELECT GET_LOCK(CONCAT(DATABASE(), ':', ?), 0) AS ok", [VERROU]);
    if (Number(verrou?.ok) !== 1) return { lance: false, raison: "rapport déjà en cours" };
    try {
      if (options.declenchement === "planifie") {
        const [deja] = await lignes<{ id: string }>(connexion, "SELECT id FROM daily_reports WHERE report_date = ? AND scheduled_at IS NOT NULL", [jour]);
        if (deja) return { lance: false, raison: "déjà fait aujourd'hui" };
      }
      const contenu = construireRapport(await lireDonneesRapport(connexion, jour), maintenant);
      await enregistrerRapport(connexion, contenu, options.declenchement === "planifie");
      if (options.auteur)
        await journaliser(connexion, { ...options.auteur, action: "rapport_actualise", entite: { type: "rapport", id: jour }, details: { libelle: `Rapport du ${date(jour)}` } });
      let email = "aucun (lancement manuel)";
      if (options.declenchement === "planifie") {
        if (!reglages.emailRapport) {
          email = "aucun (désactivé dans Règles)";
          await executer(connexion, "UPDATE daily_reports SET email_note = ? WHERE report_date = ?", ["Résumé par e-mail désactivé dans Règles.", jour]);
        } else {
          const envoi = await envoyerResume(connexion, jour, null, { ...options, reserver: true });
          email = envoi.ok ? "envoyé" : envoi.erreur;
        }
      }
      return { lance: true, jour, urgents: contenu.chiffres.urgents, aPrevoir: contenu.chiffres.aPrevoir, email };
    } finally {
      await lignes(connexion, "SELECT RELEASE_LOCK(CONCAT(DATABASE(), ':', ?))", [VERROU]);
    }
  } finally {
    connexion.release();
  }
}

/** Jour précédent et suivant ayant un rapport (navigation entre rapports). */
export async function rapportsVoisins(base: Requetable, jour: string): Promise<{ precedent: string | null; suivant: string | null }> {
  const [p] = await lignes<{ d: string }>(base, "SELECT report_date AS d FROM daily_reports WHERE report_date < ? ORDER BY report_date DESC LIMIT 1", [jour]);
  const [s] = await lignes<{ d: string }>(base, "SELECT report_date AS d FROM daily_reports WHERE report_date > ? ORDER BY report_date LIMIT 1", [jour]);
  return { precedent: p?.d ?? null, suivant: s?.d ?? null };
}

