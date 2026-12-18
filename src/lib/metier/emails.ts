import { randomUUID } from "node:crypto";
import type { Transporter } from "nodemailer";
import { z } from "zod";
import { journaliser } from "@/lib/auth/commun";
import { executer, lignes, type Requetable } from "@/lib/db";
import { creerTransport, destinationEnvoi, issueEchec, messageEchec } from "@/lib/emails/envoi";
import {
  ajouterAvantFinCorps,
  ajouterBandeauPreproduction,
  composerMessage,
  delaiEcheance,
  echapperHtml,
  htmlVersTexte,
  fragmentHtml,
  nettoyerHtml,
  remplirVariables,
  rendreModeleHtml,
  variablesInconnues,
  type Variables,
} from "@/lib/emails/format";
import { SIGNATURE_DEFAUT } from "@/lib/emails/signature";
import { chiffrer, dechiffrer } from "@/lib/securite/chiffrement";
import { joursEntre, aujourdhuiParis } from "./dates";
import { PHRASE_OPPOSITION, STATUTS_EMAIL, TYPES_EMAIL, TYPES_PRESTATION, type StatutEmail, type TypeEmail, type TypePrestation } from "./libelles";
import { apresEnvoiProspect, lireProspect, nomContact, oppositionPour, prochaineRelance } from "./prospects";
import { lireReglages } from "./reglages";
import { formaterMontant } from "./montants";
import { offreRenouvellement } from "./offre";
import { analyser, echec, estUuid, formaterDate, motifRecherche, type Auteur, type ResultatMetier } from "./validation";

/**
 * E-mails envoyés depuis l'application.
 *
 * Règle : un e-mail à un client ne part que lorsque Hugo clique sur « Envoyer » et confirme (ou « Renvoyer »),
 * SAUF les e-mails de fin de contrat (relances-auto.ts), envoyés par la tâche du matin si et seulement si Hugo a activé
 * l'envoi automatique dans Règles (décision de Hugo du 14/12/2026). Chaque message est conservé (historique),
 * et chaque envoi, réussi ou non, est inscrit au journal.
 */

export { STATUTS_EMAIL, TYPES_EMAIL, type StatutEmail, type TypeEmail };

// ── Réglages SMTP ───────────────────────────────────────────────────────────

export type ReglagesSmtp = {
  hote: string;
  port: number;
  chiffre: boolean;
  utilisateur: string;
  motDePasseEnregistre: boolean;
  nomExpediteur: string;
  emailExpediteur: string;
  repondreA: string | null;
  copieCachee: string | null;
  modifieLe: Date;
};

/** Valeurs proposées au premier réglage (adresse professionnelle de Com'Hugo). Le mot de passe est saisi par Hugo. */
export const SMTP_PROPOSE = {
  hote: "mail.comhugo.xyz",
  port: "465",
  chiffrement: "ssl",
  utilisateur: "contact@comhugo.xyz",
  nom_expediteur: "Com'Hugo",
  email_expediteur: "contact@comhugo.xyz",
  repondre_a: "",
  copie_cachee: "contact@comhugo.xyz",
};

type LigneSmtp = {
  host: string;
  port: number;
  secure: number;
  username: string;
  password_encrypted: string | null;
  from_name: string;
  from_email: string;
  reply_to: string | null;
  bcc_email: string | null;
  updated_at: Date;
};

async function ligneSmtp(base: Requetable): Promise<LigneSmtp | null> {
  const [l] = await lignes<LigneSmtp>(base, "SELECT * FROM smtp_settings WHERE id = 1");
  return l ?? null;
}

export async function lireReglagesSmtp(base: Requetable): Promise<ReglagesSmtp | null> {
  const l = await ligneSmtp(base);
  if (!l) return null;
  return {
    hote: l.host,
    port: Number(l.port),
    chiffre: Boolean(l.secure),
    utilisateur: l.username,
    motDePasseEnregistre: Boolean(l.password_encrypted),
    nomExpediteur: l.from_name,
    emailExpediteur: l.from_email,
    repondreA: l.reply_to,
    copieCachee: l.bcc_email,
    modifieLe: l.updated_at,
  };
}

const FORMAT_EMAIL = /^[^\s@<>,;"]+@[^\s@<>,;"]+\.[^\s@<>,;"]+$/;
const email = (message: string) =>
  z.string().trim().toLowerCase().max(254, "254 caractères au maximum.").refine((v) => FORMAT_EMAIL.test(v), message);
const emailOuVide = z
  .string()
  .trim()
  .toLowerCase()
  .max(254, "254 caractères au maximum.")
  .refine((v) => v === "" || FORMAT_EMAIL.test(v), "Adresse e-mail invalide.")
  .transform((v) => (v === "" ? null : v));
const sansRetourLigne = (max: number, message: string) =>
  z.string().trim().min(1, message).max(max, `${max} caractères au maximum.`).refine((v) => !/[\r\n]/.test(v), "Une seule ligne.");

const schemaSmtp = z.object({
  hote: sansRetourLigne(255, "Indiquez le serveur SMTP.").refine((v) => /^[a-z0-9.-]+$/i.test(v), "Nom de serveur invalide."),
  port: z.string().trim().refine((v) => /^\d{2,5}$/.test(v) && Number(v) > 0 && Number(v) < 65536, "Port invalide.").transform(Number),
  chiffrement: z.enum(["ssl", "starttls"], { message: "Choisissez le chiffrement." }),
  utilisateur: sansRetourLigne(255, "Indiquez l'identifiant (souvent l'adresse e-mail)."),
  mot_de_passe: z.string().max(500, "500 caractères au maximum."),
  nom_expediteur: sansRetourLigne(120, "Indiquez le nom de l'expéditeur."),
  email_expediteur: email("Adresse de l'expéditeur invalide."),
  repondre_a: emailOuVide,
  copie_cachee: emailOuVide,
});

/** Enregistre les réglages SMTP. Mot de passe laissé vide = mot de passe actuel conservé. Jamais écrit au journal. */
export async function modifierReglagesSmtp(base: Requetable, donnees: Record<string, unknown>, auteur: Auteur): Promise<ResultatMetier> {
  const analyse = analyser(schemaSmtp, donnees);
  if (!analyse.ok) return analyse;
  const v = analyse.valeurs;
  const actuel = await ligneSmtp(base);
  const motDePasse = v.mot_de_passe ? chiffrer(v.mot_de_passe) : (actuel?.password_encrypted ?? null);
  if (!motDePasse) return echec("Certains champs sont à corriger.", { mot_de_passe: "Indiquez le mot de passe de la boîte e-mail." });
  await executer(
    base,
    `INSERT INTO smtp_settings (id, host, port, secure, username, password_encrypted, from_name, from_email, reply_to, bcc_email, updated_by, updated_at)
     VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, UTC_TIMESTAMP(3))
     ON DUPLICATE KEY UPDATE host = VALUES(host), port = VALUES(port), secure = VALUES(secure), username = VALUES(username),
       password_encrypted = VALUES(password_encrypted), from_name = VALUES(from_name), from_email = VALUES(from_email),
       reply_to = VALUES(reply_to), bcc_email = VALUES(bcc_email),
       updated_by = VALUES(updated_by), updated_at = VALUES(updated_at)`,
    [v.hote, v.port, v.chiffrement === "ssl" ? 1 : 0, v.utilisateur, motDePasse, v.nom_expediteur, v.email_expediteur, v.repondre_a, v.copie_cachee, auteur.userId],
  );
  await journaliser(base, {
    ...auteur,
    action: "smtp_modifie",
    entite: { type: "reglages", id: "smtp" },
    details: { libelle: `${v.utilisateur} via ${v.hote}:${v.port}`, mot_de_passe_change: Boolean(v.mot_de_passe) },
  });
  return { ok: true };
}

// ── Signature ───────────────────────────────────────────────────────────────

const CLE_SIGNATURE = "emails.signature_html";
/** Taille maximale de la signature (la colonne app_settings.value contient 65 535 octets). */
export const TAILLE_MAX_SIGNATURE = 50_000;

export type Signature = { html: string; personnalisee: boolean; modifieLe: Date | null };

/** Signature HTML ajoutée sous les e-mails écrits en texte : celle de Hugo si modifiée, sinon la signature d'origine. */
export async function lireSignature(base: Requetable): Promise<Signature> {
  const [l] = await lignes<{ value: string; updated_at: Date }>(base, "SELECT value, updated_at FROM app_settings WHERE setting_key = ?", [CLE_SIGNATURE]);
  return l ? { html: l.value, personnalisee: true, modifieLe: l.updated_at } : { html: SIGNATURE_DEFAUT, personnalisee: false, modifieLe: null };
}

const schemaSignature = z.object({
  signature: z
    .string()
    .trim()
    .min(1, "Collez le code HTML de la signature.")
    .max(TAILLE_MAX_SIGNATURE, `${TAILLE_MAX_SIGNATURE.toLocaleString("fr-FR")} caractères au maximum.`),
});

/**
 * Enregistre la signature : si Hugo colle une page complète, seul le contenu de <body> est gardé ;
 * scripts, formulaires et attributs dangereux sont retirés. Inscrit au journal (sans le code).
 */
export async function modifierSignature(base: Requetable, donnees: Record<string, unknown>, auteur: Auteur): Promise<ResultatMetier> {
  const analyse = analyser(schemaSignature, donnees);
  if (!analyse.ok) return analyse;
  const html = fragmentHtml(nettoyerHtml(analyse.valeurs.signature));
  if (!html) return echec("Certains champs sont à corriger.", { signature: "Le code ne contient aucune signature." });
  await executer(
    base,
    `INSERT INTO app_settings (setting_key, value, updated_by, updated_at) VALUES (?, ?, ?, UTC_TIMESTAMP(3))
     ON DUPLICATE KEY UPDATE value = VALUES(value), updated_by = VALUES(updated_by), updated_at = VALUES(updated_at)`,
    [CLE_SIGNATURE, html, auteur.userId],
  );
  await journaliser(base, { ...auteur, action: "signature_modifiee", entite: { type: "reglages", id: "signature" }, details: { caracteres: html.length } });
  return { ok: true };
}

/** Revient à la signature d'origine. */
export async function retablirSignature(base: Requetable, auteur: Auteur): Promise<ResultatMetier> {
  const r = await executer(base, "DELETE FROM app_settings WHERE setting_key = ?", [CLE_SIGNATURE]);
  if (r.affectedRows)
    await journaliser(base, { ...auteur, action: "signature_retablie", entite: { type: "reglages", id: "signature" }, details: {} });
  return { ok: true };
}

// ── Modèles ─────────────────────────────────────────────────────────────────

export type FormatEmail = "texte" | "html";
export type Modele = {
  id: string; code: string; nom: string; format: FormatEmail; typePrestation: TypePrestation | null; objet: string; corps: string; modifieLe: Date;
};
type LigneModele = {
  id: string; code: string; name: string; format: FormatEmail; service_kind: TypePrestation | null; subject: string; body: string; updated_at: Date;
};
const versModele = (l: LigneModele): Modele => ({
  id: l.id, code: l.code, nom: l.name, format: l.format, typePrestation: l.service_kind, objet: l.subject, corps: l.body, modifieLe: l.updated_at,
});

/** Taille maximale d'un modèle HTML (le modèle de maintenance de Hugo fait environ 46 000 caractères). */
export const TAILLE_MAX_HTML = 300_000;

/**
 * Modèle proposé pour un rappel : celui relié au type de la prestation (le plus récemment modifié),
 * sinon le modèle texte « Rappel de renouvellement ».
 */
export function modelePropose(modeles: Modele[], type: TypePrestation): Modele | null {
  const relies = modeles.filter((m) => m.typePrestation === type).sort((a, b) => +b.modifieLe - +a.modifieLe);
  return relies[0] ?? modeles.find((m) => m.code === CODE_MODELE_RAPPEL) ?? null;
}

export const CODE_MODELE_RAPPEL = "rappel_renouvellement";
/** Relance en texte simple après les e-mails automatiques : « avez-vous bien reçu mon e-mail ? souhaitez-vous un devis ? ». */
export const CODE_MODELE_RELANCE_FIN = "relance_fin_contrat";
/** E-mail HTML envoyé avec le bouton « Site entièrement mis à jour » (fiche d'un site). */
export const CODE_MODELE_MAJ = "site_mis_a_jour_html";
/** E-mail HTML « maintenance expirée », 30 jours après la fin d'un contrat de maintenance non renouvelé (envoi automatique). */
export const CODE_MODELE_EXPIREE = "maintenance_expiree_html";

/**
 * Modèle proposé pour un rappel : quand l'envoi automatique de fin de contrat est actif et que la prestation a un modèle HTML
 * (déjà envoyé automatiquement), la relance en texte simple ; sinon le modèle proposé pour le type de prestation.
 */
export async function modeleRappelParDefaut(base: Requetable, type: TypePrestation): Promise<Modele | null> {
  const [modeles, reglages] = await Promise.all([listerModeles(base), lireReglages(base)]);
  const propose = modelePropose(modeles, type);
  if (reglages.finContratAuto && propose?.format === "html") return modeles.find((m) => m.code === CODE_MODELE_RELANCE_FIN) ?? propose;
  return propose;
}

export async function listerModeles(base: Requetable): Promise<Modele[]> {
  return (await lignes<LigneModele>(base, "SELECT * FROM email_templates ORDER BY code = ? DESC, name", [CODE_MODELE_RAPPEL])).map(versModele);
}

export async function lireModele(base: Requetable, id: string): Promise<Modele | null> {
  if (!estUuid(id)) return null;
  const [l] = await lignes<LigneModele>(base, "SELECT * FROM email_templates WHERE id = ?", [id]);
  return l ? versModele(l) : null;
}

const schemaModele = z
  .object({
    nom: sansRetourLigne(120, "Donnez un nom au modèle."),
    format: z.enum(["texte", "html"], { errorMap: () => ({ message: "Format invalide." }) }),
    type_prestation: z
      .string()
      .trim()
      .refine((v) => v === "" || v in TYPES_PRESTATION, "Type de prestation invalide.")
      .transform((v) => (v === "" ? null : (v as TypePrestation))),
    objet: sansRetourLigne(250, "Indiquez l'objet."),
    corps: z.string().trim().min(1, "Écrivez le message.").max(TAILLE_MAX_HTML, "Modèle trop long."),
  })
  .superRefine((v, ctx) => {
    if (v.format === "texte" && v.corps.length > 20_000) ctx.addIssue({ code: "custom", path: ["corps"], message: "20 000 caractères au maximum." });
    if (v.format === "html" && !/<body[\s>]/i.test(v.corps))
      ctx.addIssue({ code: "custom", path: ["corps"], message: "Collez le code HTML complet de l'e-mail (avec <html> et <body>)." });
    for (const champ of ["objet", "corps"] as const) {
      const inconnues = variablesInconnues(v[champ]);
      if (inconnues.length) ctx.addIssue({ code: "custom", path: [champ], message: `Variable inconnue : {{${inconnues.join("}}, {{")}}}.` });
    }
  });

export async function enregistrerModele(base: Requetable, id: string | null, donnees: Record<string, unknown>, auteur: Auteur): Promise<ResultatMetier<{ id: string }>> {
  const analyse = analyser(schemaModele, donnees);
  if (!analyse.ok) return analyse;
  const v = analyse.valeurs;
  const corps = v.format === "html" ? nettoyerHtml(v.corps) : v.corps;
  let cible = id;
  if (cible) {
    const actuel = await lireModele(base, cible);
    if (!actuel) return echec("Modèle introuvable.");
    if (actuel.format !== v.format) return echec("Le format d'un modèle ne peut pas être changé.");
    await executer(
      base,
      "UPDATE email_templates SET name = ?, service_kind = ?, subject = ?, body = ?, updated_by = ?, updated_at = UTC_TIMESTAMP(3) WHERE id = ?",
      [v.nom, v.type_prestation, v.objet, corps, auteur.userId, cible],
    );
  } else {
    cible = randomUUID();
    await executer(
      base,
      `INSERT INTO email_templates (id, code, name, format, service_kind, subject, body, updated_by, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, UTC_TIMESTAMP(3), UTC_TIMESTAMP(3))`,
      [cible, `modele_${cible.slice(0, 8)}`, v.nom, v.format, v.type_prestation, v.objet, corps, auteur.userId],
    );
  }
  await journaliser(base, { ...auteur, action: id ? "modele_modifie" : "modele_cree", entite: { type: "modele", id: cible }, details: { libelle: v.nom } });
  return { ok: true, id: cible };
}

// ── E-mails ─────────────────────────────────────────────────────────────────

export type Email = {
  id: string;
  type: TypeEmail;
  statut: StatutEmail;
  clientId: string | null;
  clientNom: string | null;
  prospectId: string | null;
  prospectNom: string | null;
  rangRelance: number | null;
  contactId: string | null;
  periodeId: string | null;
  rappelId: string | null;
  renvoiDe: string | null;
  destinataire: string;
  nomDestinataire: string | null;
  objet: string;
  source: string;
  /** « html » : modèle mis en page par Hugo (le corps n'est pas modifiable message par message). */
  format: FormatEmail;
  modeleId: string | null;
  html: string;
  texte: string;
  environnement: string | null;
  envoyeA: string | null;
  copieCachee: string | null;
  /** Copie visible (Hugo, pour les envois automatiques de fin de contrat). */
  copie: string | null;
  /** Palier de l'envoi automatique (90, 60…), sinon null. */
  palier: number | null;
  reponseSmtp: string | null;
  erreur: string | null;
  tenteLe: Date | null;
  envoyeLe: Date | null;
  creeLe: Date;
  modifieLe: Date;
};

type LigneEmail = {
  id: string;
  kind: TypeEmail;
  status: StatutEmail;
  client_id: string | null;
  client_name: string | null;
  prospect_id: string | null;
  prospect_name: string | null;
  followup_rank: number | null;
  contact_id: string | null;
  period_id: string | null;
  reminder_id: string | null;
  resend_of: string | null;
  to_email: string;
  to_name: string | null;
  subject: string;
  body_source: string;
  body_format: FormatEmail;
  template_id: string | null;
  body_html: string;
  body_text: string;
  environment: string | null;
  delivered_to: string | null;
  bcc_email: string | null;
  cc_email: string | null;
  auto_step: number | null;
  smtp_response: string | null;
  error: string | null;
  attempted_at: Date | null;
  sent_at: Date | null;
  created_at: Date;
  updated_at: Date;
};

const SELECTION = `SELECT e.*, c.name AS client_name, pr.company_name AS prospect_name FROM outbound_emails e
  LEFT JOIN clients c ON c.id = e.client_id LEFT JOIN prospects pr ON pr.id = e.prospect_id`;

const versEmail = (l: LigneEmail): Email => ({
  id: l.id,
  type: l.kind,
  statut: l.status,
  clientId: l.client_id,
  clientNom: l.client_name,
  prospectId: l.prospect_id,
  prospectNom: l.prospect_name,
  rangRelance: l.followup_rank === null ? null : Number(l.followup_rank),
  contactId: l.contact_id,
  periodeId: l.period_id,
  rappelId: l.reminder_id,
  renvoiDe: l.resend_of,
  destinataire: l.to_email,
  nomDestinataire: l.to_name,
  objet: l.subject,
  source: l.body_source,
  format: l.body_format,
  modeleId: l.template_id,
  html: l.body_html,
  texte: l.body_text,
  environnement: l.environment,
  envoyeA: l.delivered_to,
  copieCachee: l.bcc_email,
  copie: l.cc_email,
  palier: l.auto_step === null ? null : Number(l.auto_step),
  reponseSmtp: l.smtp_response,
  erreur: l.error,
  tenteLe: l.attempted_at,
  envoyeLe: l.sent_at,
  creeLe: l.created_at,
  modifieLe: l.updated_at,
});

/**
 * Un envoi resté « en cours » plus de 10 minutes (serveur redémarré pendant l'envoi, par exemple) passe « à vérifier » :
 * il n'est jamais retenté automatiquement.
 */
async function signalerEnvoisInterrompus(base: Requetable): Promise<void> {
  await executer(
    base,
    `UPDATE outbound_emails SET status = 'a_verifier', error = 'Envoi interrompu : vérifiez dans votre messagerie (copie cachée) s''il est parti.',
            updated_at = UTC_TIMESTAMP(3)
      WHERE status = 'envoi_en_cours' AND attempted_at < UTC_TIMESTAMP(3) - INTERVAL 10 MINUTE`,
  );
}

export async function lireEmail(base: Requetable, id: string): Promise<Email | null> {
  if (!estUuid(id)) return null;
  await signalerEnvoisInterrompus(base);
  const [l] = await lignes<LigneEmail>(base, `${SELECTION} WHERE e.id = ?`, [id]);
  return l ? versEmail(l) : null;
}

export const VUES_EMAILS = { tous: "Tous", envoyes: "Envoyés", brouillons: "Brouillons", problemes: "À vérifier / erreurs" } as const;
export type VueEmails = keyof typeof VUES_EMAILS;
const CONDITIONS_VUE: Record<VueEmails, string> = {
  tous: "e.status <> 'annule'",
  envoyes: "e.status = 'envoye'",
  brouillons: "e.status = 'brouillon'",
  problemes: "e.status IN ('erreur', 'a_verifier', 'envoi_en_cours')",
};

export const LIMITE_EMAILS = 300;

/** Liste des e-mails (les plus récents d'abord) : tous, ou ceux d'un client. */
export async function listerEmails(
  base: Requetable,
  filtres: { vue?: VueEmails; recherche?: string; clientId?: string; prospectId?: string; avecEssais?: boolean } = {},
): Promise<Email[]> {
  await signalerEnvoisInterrompus(base);
  const conditions = [CONDITIONS_VUE[filtres.vue ?? "tous"]];
  const valeurs: string[] = [];
  if (filtres.clientId) {
    conditions.push("e.client_id = ?");
    valeurs.push(filtres.clientId);
  }
  if (filtres.prospectId) {
    conditions.push("e.prospect_id = ?");
    valeurs.push(filtres.prospectId);
  }
  if (!filtres.avecEssais) conditions.push("e.kind <> 'essai'");
  if (filtres.recherche?.trim()) {
    conditions.push("(e.to_email LIKE ? OR e.to_name LIKE ? OR e.subject LIKE ? OR c.name LIKE ? OR pr.company_name LIKE ?)");
    const motif = motifRecherche(filtres.recherche);
    valeurs.push(motif, motif, motif, motif, motif);
  }
  const resultat = await lignes<LigneEmail>(
    base,
    `${SELECTION} WHERE ${conditions.join(" AND ")} ORDER BY COALESCE(e.sent_at, e.attempted_at, e.created_at) DESC LIMIT ${LIMITE_EMAILS}`,
    valeurs,
  );
  return resultat.map(versEmail);
}

/** Renvois d'un e-mail (du plus ancien au plus récent). */
export async function listerRenvois(base: Requetable, id: string): Promise<Email[]> {
  return (await lignes<LigneEmail>(base, `${SELECTION} WHERE e.resend_of = ? ORDER BY e.created_at`, [id])).map(versEmail);
}

export async function compterEmails(base: Requetable): Promise<{ brouillons: number; problemes: number; envoyes30j: number }> {
  await signalerEnvoisInterrompus(base);
  const [l] = await lignes<{ brouillons: number | null; problemes: number | null; envoyes: number | null }>(
    base,
    `SELECT SUM(status = 'brouillon') AS brouillons,
            SUM(status IN ('erreur', 'a_verifier')) AS problemes,
            SUM(status = 'envoye' AND sent_at >= UTC_TIMESTAMP(3) - INTERVAL 30 DAY) AS envoyes
       FROM outbound_emails WHERE kind NOT IN ('essai', 'rapport', 'alerte')`,
  );
  return { brouillons: Number(l?.brouillons ?? 0), problemes: Number(l?.problemes ?? 0), envoyes30j: Number(l?.envoyes ?? 0) };
}

/** Adresses proposées pour un client : e-mails de ses contacts actifs. */
export async function adressesClient(base: Requetable, clientId: string): Promise<{ email: string; nom: string; contactId: string }[]> {
  if (!estUuid(clientId)) return [];
  const contacts = await lignes<{ id: string; first_name: string | null; last_name: string; email: string | null; email_secondary: string | null }>(
    base,
    "SELECT id, first_name, last_name, email, email_secondary FROM contacts WHERE client_id = ? AND archived_at IS NULL ORDER BY last_name, first_name",
    [clientId],
  );
  return contacts.flatMap((c) => {
    const nom = [c.first_name, c.last_name].filter(Boolean).join(" ");
    return [c.email, c.email_secondary].filter((e): e is string => Boolean(e)).map((e) => ({ email: e, nom, contactId: c.id }));
  });
}

// ── Brouillons ──────────────────────────────────────────────────────────────

const schemaBrouillon = z.object({
  client: z.string().trim().refine((v) => v === "" || estUuid(v), "Client invalide."),
  destinataire: email("Adresse du destinataire invalide."),
  objet: sansRetourLigne(250, "Indiquez l'objet."),
  message: z.string().trim().min(1, "Écrivez le message.").max(20_000, "20 000 caractères au maximum."),
});
const schemaBrouillonHtml = schemaBrouillon.extend({ message: z.string().trim().min(1).max(TAILLE_MAX_HTML) });

export type ValeursBrouillon = z.output<typeof schemaBrouillon>;

/** Message en texte simple suivi de la signature HTML actuelle (ou tel quel pour un modèle HTML). */
async function mettreEnPage(base: Requetable, objet: string, corps: string, type: TypeEmail, format: FormatEmail = "texte") {
  if (format === "html") {
    // Modèle HTML de Hugo : sa propre mise en page et sa signature ; la phrase d'opposition est ajoutée en bas pour la prospection.
    const html = estProspection(type)
      ? ajouterAvantFinCorps(corps, `<p style="margin:16px auto;max-width:560px;padding:0 16px;font-family:Arial,Helvetica,sans-serif;font-size:13px;color:#4A3A55">${echapperHtml(PHRASE_OPPOSITION)}</p>`)
      : corps;
    return { html, texte: htmlVersTexte(html) };
  }
  // Prospection : la phrase d'opposition est ajoutée d'office (obligation légale), après le texte de Hugo.
  const texte = estProspection(type) ? `${corps.trim()}\n\n${PHRASE_OPPOSITION}` : corps;
  return composerMessage({ objet, corps: texte, signature: (await lireSignature(base)).html });
}

const estProspection = (type: TypeEmail) => type === "prospection" || type === "relance";

async function controlerClient(base: Requetable, clientId: string | null, destinataire: string) {
  if (!clientId) return { ok: true as const, contactId: null, nom: null };
  const [client] = await lignes<{ id: string }>(base, "SELECT id FROM clients WHERE id = ?", [clientId]);
  if (!client) return { ok: false as const };
  const adresse = (await adressesClient(base, clientId)).find((a) => a.email === destinataire);
  return { ok: true as const, contactId: adresse?.contactId ?? null, nom: adresse?.nom || null };
}

/** Crée un brouillon d'e-mail libre (rien n'est envoyé). */
export async function creerBrouillon(
  base: Requetable,
  donnees: Record<string, unknown>,
  auteur: Auteur,
  lien: {
    periodeId?: string | null;
    rappelId?: string | null;
    modeleId?: string | null;
    type?: TypeEmail;
    prospectId?: string | null;
    rangRelance?: number | null;
    format?: FormatEmail;
    /** Envoi automatique de fin de contrat : palier (anti-doublon en base) et copie visible à Hugo. */
    palier?: number | null;
    copie?: string | null;
  } = {},
): Promise<ResultatMetier<{ id: string }>> {
  const format = lien.format ?? "texte";
  const analyse = analyser(format === "html" ? schemaBrouillonHtml : schemaBrouillon, donnees);
  if (!analyse.ok) return analyse;
  const v = analyse.valeurs;
  const client = await controlerClient(base, v.client || null, v.destinataire);
  if (!client.ok) return echec("Client introuvable.", { client: "Client introuvable." });
  let nom = client.nom;
  let type: TypeEmail = lien.type ?? "libre";
  if (lien.prospectId) {
    const prospect = await lireProspect(base, lien.prospectId);
    if (!prospect) return echec("Prospect introuvable.");
    if (prospect.statut === "opposition") return echec("Ce prospect s'est opposé à être contacté.");
    if (prospect.email === v.destinataire) nom = nomContact(prospect) || null;
    if (type === "libre") type = "prospection";
  }
  if (await oppositionPour(base, v.destinataire))
    return echec("Certains champs sont à corriger.", { destinataire: "Cette adresse est sur la liste d'opposition : elle ne doit plus être contactée." });
  const message = await mettreEnPage(base, v.objet, v.message, type, format);
  const id = randomUUID();
  await executer(
    base,
    `INSERT INTO outbound_emails (id, kind, client_id, prospect_id, contact_id, period_id, reminder_id, auto_step, followup_rank, template_id, to_email, to_name,
                                  cc_email, subject, body_source, body_format, body_html, body_text, status, created_by, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'brouillon', ?, UTC_TIMESTAMP(3), UTC_TIMESTAMP(3))`,
    [id, type, v.client || null, lien.prospectId ?? null, client.contactId, lien.periodeId ?? null, lien.rappelId ?? null, lien.palier ?? null, lien.rangRelance ?? null,
      lien.modeleId ?? null, v.destinataire, nom, lien.copie ?? null, v.objet, v.message, format, message.html, message.texte, auteur.userId],
  );
  await journaliser(base, {
    ...auteur,
    action: "email_brouillon",
    entite: { type: "email", id },
    details: { libelle: `${v.objet} → ${v.destinataire}`, client_id: v.client || null, prospect_id: lien.prospectId ?? null },
  });
  return { ok: true, id };
}

/** Modifie un brouillon (ou un e-mail en erreur, avant de réessayer). */
export async function modifierBrouillon(base: Requetable, id: string, donnees: Record<string, unknown>, auteur: Auteur): Promise<ResultatMetier> {
  const actuel = await lireEmail(base, id);
  if (!actuel) return echec("E-mail introuvable.");
  if (actuel.statut !== "brouillon" && actuel.statut !== "erreur") return echec("Cet e-mail ne peut plus être modifié.");
  // Modèle HTML : seuls le destinataire et l'objet se modifient ; le corps reste celui du modèle.
  const html = actuel.format === "html";
  const analyse = analyser(html ? schemaBrouillonHtml : schemaBrouillon, { ...donnees, client: actuel.clientId ?? "", ...(html && { message: actuel.source }) });
  if (!analyse.ok) return analyse;
  const v = analyse.valeurs;
  const client = await controlerClient(base, actuel.clientId, v.destinataire);
  if (!client.ok) return echec("Client introuvable.");
  if (await oppositionPour(base, v.destinataire))
    return echec("Certains champs sont à corriger.", { destinataire: "Cette adresse est sur la liste d'opposition : elle ne doit plus être contactée." });
  const message = await mettreEnPage(base, v.objet, v.message, actuel.type, actuel.format);
  const maj = await executer(
    base,
    `UPDATE outbound_emails SET to_email = ?, to_name = ?, contact_id = ?, subject = ?, body_source = ?, body_html = ?, body_text = ?,
            updated_at = UTC_TIMESTAMP(3)
      WHERE id = ? AND status IN ('brouillon', 'erreur')`,
    [v.destinataire, actuel.prospectId ? actuel.nomDestinataire : client.nom, client.contactId, v.objet, v.message, message.html, message.texte, id],
  );
  if (maj.affectedRows !== 1) return echec("Cet e-mail ne peut plus être modifié.");
  await journaliser(base, {
    ...auteur,
    action: "email_modifie",
    entite: { type: "email", id },
    details: { libelle: `${v.objet} → ${v.destinataire}`, client_id: actuel.clientId, prospect_id: actuel.prospectId },
  });
  return { ok: true };
}

export async function annulerBrouillon(base: Requetable, id: string, auteur: Auteur): Promise<ResultatMetier> {
  const actuel = await lireEmail(base, id);
  if (!actuel) return echec("E-mail introuvable.");
  const maj = await executer(base, "UPDATE outbound_emails SET status = 'annule', updated_at = UTC_TIMESTAMP(3) WHERE id = ? AND status IN ('brouillon', 'erreur')", [id]);
  if (maj.affectedRows !== 1) return echec("Cet e-mail ne peut plus être annulé.");
  await journaliser(base, {
    ...auteur,
    action: "email_annule",
    entite: { type: "email", id },
    details: { libelle: `${actuel.objet} → ${actuel.destinataire}`, client_id: actuel.clientId },
  });
  return { ok: true };
}

// ── Rappels → brouillon ─────────────────────────────────────────────────────

/** Variables d'un rappel : client, contact principal du site, prestation, dates, montants. */
async function contexteRappel(base: Requetable, rappelId: string) {
  if (!estUuid(rappelId)) return null;
  const [r] = await lignes<{ period_id: string }>(base, "SELECT period_id FROM reminders WHERE id = ?", [rappelId]);
  return r ? contextePeriode(base, r.period_id) : null;
}

/** « Votre contrat {{contrat}} » : la bonne préposition selon le type de prestation. */
export function libelleContrat(type: TypePrestation, intitule: string | null): string {
  switch (type) {
    case "maintenance": return "de maintenance";
    case "hebergement": return "d'hébergement";
    case "hebergement_domaine": return "d'hébergement et de nom de domaine";
    case "hebergement_domaine_maintenance": return "d'hébergement, de nom de domaine et de maintenance";
    default: return intitule ? `« ${intitule} »` : "";
  }
}

/** Variables d'une période de prestation (rappel ou envoi automatique de fin de contrat). */
export async function contextePeriode(base: Requetable, periodeId: string) {
  if (!estUuid(periodeId)) return null;
  const [l] = await lignes<{
    period_id: string; quote_deadline: string; ends_on: string; price_ht_cents: number; price_ttc_cents: number;
    kind: TypePrestation; label: string | null; plan_id: string | null; plan_name: string | null; plan_site_type: string | null; plan_size: string | null;
    site_name: string; url: string; client_id: string; client_name: string; main_contact_id: string | null;
  }>(
    base,
    `SELECT p.id AS period_id, p.quote_deadline, p.ends_on, p.price_ht_cents, p.price_ttc_cents, sv.kind, sv.label,
            sv.plan_id, mp.name AS plan_name, mp.site_type AS plan_site_type, mp.size AS plan_size, s.name AS site_name, s.url, s.main_contact_id, c.id AS client_id, c.name AS client_name
       FROM service_periods p
       JOIN services sv ON sv.id = p.service_id
       LEFT JOIN maintenance_plans mp ON mp.id = sv.plan_id
       JOIN sites s ON s.id = sv.site_id
       JOIN clients c ON c.id = s.client_id
      WHERE p.id = ?`,
    [periodeId],
  );
  if (!l) return null;
  const adresses = await adressesClient(base, l.client_id);
  const contact = adresses.find((a) => a.contactId === l.main_contact_id) ?? adresses[0] ?? null;
  const [prenom] = contact
    ? await lignes<{ first_name: string | null }>(base, "SELECT first_name FROM contacts WHERE id = ?", [contact.contactId])
    : [];
  // Formules proposées : celles de la même taille de site que la formule actuelle (n°1, n°2, n°3).
  const formules = l.plan_id
    ? (await lignes<{ id: string; level: number; email_summary: string | null }>(
        base,
        "SELECT id, level, email_summary FROM maintenance_plans WHERE site_type = ? AND size = ? ORDER BY level",
        [l.plan_site_type, l.plan_size],
      )).map((f) => ({ id: f.id, niveau: Number(f.level), resume: f.email_summary }))
    : [];
  const variables: Variables = {
    prenom: prenom?.first_name ?? null,
    nom_contact: contact?.nom ?? null,
    client: l.client_name,
    site: l.site_name,
    adresse_site: l.url,
    prestation: l.kind === "autre" && l.label ? l.label : TYPES_PRESTATION[l.kind].toLowerCase(),
    contrat: libelleContrat(l.kind, l.label),
    formule: l.plan_name,
    echeance: formaterDate(l.ends_on),
    delai_echeance: delaiEcheance(joursEntre(aujourdhuiParis(), l.ends_on)),
    date_limite: formaterDate(l.quote_deadline),
    jours_restants: String(Math.max(joursEntre(aujourdhuiParis(), l.quote_deadline), 0)),
    montant_ht: formaterMontant(Number(l.price_ht_cents)),
    montant_ttc: formaterMontant(Number(l.price_ttc_cents)),
    offre_renouvellement: offreRenouvellement({
      type: l.kind,
      libelle: l.label,
      formuleActuelle: l.plan_id,
      formules: l.kind === "maintenance" || l.kind === "hebergement_domaine_maintenance" ? formules : [],
    }),
  };
  return { ligne: l, contact, variables };
}

/** Objet et corps d'un modèle remplis pour un rappel (valeurs échappées dans un modèle HTML). */
export function remplirModele(modele: Modele, variables: Variables) {
  return {
    objet: remplirVariables(modele.objet, variables),
    message: modele.format === "html" ? rendreModeleHtml(modele.corps, variables) : remplirVariables(modele.corps, variables),
  };
}

/**
 * Prépare le brouillon d'un rappel avec le modèle choisi par Hugo (à défaut, celui proposé pour le type de prestation). Rien n'est envoyé.
 * Un seul brouillon par rappel : s'il existe déjà avec ce modèle, il est rouvert ; préparé avec un autre modèle, l'ancien brouillon est annulé.
 */
export async function preparerEmailRappel(
  base: Requetable,
  rappelId: string,
  auteur: Auteur,
  modeleChoisi: string | null = null,
): Promise<ResultatMetier<{ id: string }>> {
  if (!estUuid(rappelId)) return echec("Rappel introuvable.");
  const contexte = await contexteRappel(base, rappelId);
  if (!contexte) return echec("Rappel introuvable.");
  const modele = modeleChoisi ? await lireModele(base, modeleChoisi) : await modeleRappelParDefaut(base, contexte.ligne.kind);
  if (!modele) return echec(modeleChoisi ? "Modèle introuvable." : "Le modèle « Rappel de renouvellement » est introuvable.");
  const [existant] = await lignes<{ id: string; template_id: string | null }>(
    base,
    "SELECT id, template_id FROM outbound_emails WHERE reminder_id = ? AND status IN ('brouillon', 'erreur') ORDER BY created_at DESC LIMIT 1",
    [rappelId],
  );
  if (existant && (existant.template_id === modele.id || !modeleChoisi)) {
    await actualiserBrouillon(base, existant.id);
    return { ok: true, id: existant.id };
  }
  if (!contexte.contact)
    return echec("Ce client n'a aucun contact avec une adresse e-mail : ajoutez-en un sur sa fiche, ou écrivez un e-mail libre.");
  if (existant) {
    const annule = await annulerBrouillon(base, existant.id, auteur);
    if (!annule.ok) return annule;
  }
  return creerBrouillon(
    base,
    { client: contexte.ligne.client_id, destinataire: contexte.contact.email, ...remplirModele(modele, contexte.variables) },
    auteur,
    { type: "rappel", periodeId: contexte.ligne.period_id, rappelId, modeleId: modele.id, format: modele.format },
  );
}

/**
 * Remet à jour un brouillon (ou un e-mail en erreur) juste avant de l'afficher et de l'envoyer, pour que l'aperçu
 * corresponde exactement à ce qui part :
 * - e-mail texte : signature et présentation actuelles (une signature modifiée s'applique aux brouillons déjà préparés) ;
 * - rappel fait avec un modèle HTML : corps recalculé à partir du modèle (le « dans 30 jours » suit la date du jour).
 * Les renvois et les essais ne sont pas touchés : un renvoi reste la copie exacte du message d'origine.
 */
export async function actualiserBrouillon(base: Requetable, id: string): Promise<void> {
  const email = await lireEmail(base, id);
  if (!email || (email.statut !== "brouillon" && email.statut !== "erreur")) return;
  if (email.type === "renvoi" || email.type === "essai" || email.type === "rapport" || email.type === "alerte") return;
  let corps = email.source;
  let objet = email.objet;
  if (email.format === "html") {
    if (!email.periodeId || !email.modeleId) return;
    const [modele, contexte] = await Promise.all([lireModele(base, email.modeleId), contextePeriode(base, email.periodeId)]);
    if (!modele || modele.format !== "html" || !contexte) return;
    corps = rendreModeleHtml(modele.corps, contexte.variables);
    // Envoi automatique : l'objet suit aussi le modèle.
    if (email.type === "fin_contrat") objet = remplirVariables(modele.objet, contexte.variables);
  }
  const message = await mettreEnPage(base, objet, corps, email.type, email.format);
  if (objet === email.objet && corps === email.source && message.html === email.html && message.texte === email.texte) return;
  await executer(
    base,
    `UPDATE outbound_emails SET subject = ?, body_source = ?, body_html = ?, body_text = ?, updated_at = UTC_TIMESTAMP(3)
      WHERE id = ? AND status IN ('brouillon', 'erreur')`,
    [objet.slice(0, 250), corps, message.html, message.texte, id],
  );
}

/** Texte d'un modèle rempli pour un client (e-mail libre à partir d'un modèle, sans rappel). */
export async function appliquerModele(
  base: Requetable,
  modeleId: string,
  clientId: string | null,
  prospectId: string | null = null,
  periodeId: string | null = null,
  /** Site précis (onglet « Envoyer un e-mail au client » de la fiche du site) : son contact principal, son nom, son adresse. */
  siteId: string | null = null,
): Promise<{ objet: string; message: string } | null> {
  const modele = await lireModele(base, modeleId);
  // Les modèles HTML servent aux rappels ; un e-mail libre part d'un modèle texte.
  if (!modele || modele.format === "html") return null;
  const variables: Variables = {};
  if (prospectId) {
    const p = await lireProspect(base, prospectId);
    if (p) Object.assign(variables, variablesProspect(p));
  }
  // Contrat précis (bouton « Envoyer un e-mail » de la fiche du site) : site, échéance, prestation…
  const contexte = periodeId ? await contextePeriode(base, periodeId) : null;
  if (contexte && (!clientId || contexte.ligne.client_id === clientId)) {
    Object.assign(variables, contexte.variables);
  } else if (clientId && estUuid(clientId)) {
    const [c] = await lignes<{ name: string }>(base, "SELECT name FROM clients WHERE id = ?", [clientId]);
    variables.client = c?.name;
    const [site] = siteId && estUuid(siteId)
      ? await lignes<{ name: string; url: string; main_contact_id: string | null }>(base, "SELECT name, url, main_contact_id FROM sites WHERE id = ? AND client_id = ?", [siteId, clientId])
      : [];
    // Contact principal du site s'il a une adresse, sinon le premier contact du client qui en a une.
    const [contact] = await lignes<{ first_name: string | null; last_name: string }>(
      base,
      "SELECT first_name, last_name FROM contacts WHERE client_id = ? AND archived_at IS NULL AND email IS NOT NULL ORDER BY id = ? DESC, created_at LIMIT 1",
      [clientId, site?.main_contact_id ?? ""],
    );
    variables.prenom = contact?.first_name;
    variables.nom_contact = contact ? [contact.first_name, contact.last_name].filter(Boolean).join(" ") : null;
    // Sites du client : leurs noms (« Site A et Site B ») ; l'adresse seulement s'il n'y en a qu'un.
    const sites = site ? [site] : await lignes<{ name: string; url: string }>(base, "SELECT name, url FROM sites WHERE client_id = ? AND archived_at IS NULL ORDER BY name", [clientId]);
    if (sites.length) {
      const noms = sites.map((x) => x.name);
      variables.site = noms.length === 1 ? noms[0] : `${noms.slice(0, -1).join(", ")} et ${noms.at(-1)}`;
      if (sites.length === 1) variables.adresse_site = sites[0].url;
    }
  }
  return { objet: remplirVariables(modele.objet, variables), message: remplirVariables(modele.corps, variables) };
}

/**
 * Prépare le brouillon d'un modèle (texte ou HTML) pour un contrat précis, depuis la page des modèles (« Envoyer »).
 * Destinataire : le contact principal du site, sinon le premier contact du client. Rien n'est envoyé.
 */
export async function preparerEmailModele(base: Requetable, periodeId: string, modeleId: string, auteur: Auteur): Promise<ResultatMetier<{ id: string }>> {
  const [modele, contexte] = await Promise.all([lireModele(base, modeleId), contextePeriode(base, periodeId)]);
  if (!modele) return echec("Modèle introuvable.");
  if (!contexte) return echec("Contrat introuvable.");
  if (!contexte.contact)
    return echec("Ce client n'a aucun contact avec une adresse e-mail : ajoutez-en un sur sa fiche.");
  return creerBrouillon(
    base,
    { client: contexte.ligne.client_id, destinataire: contexte.contact.email, ...remplirModele(modele, contexte.variables) },
    auteur,
    { type: "libre", periodeId: contexte.ligne.period_id, modeleId: modele.id, format: modele.format },
  );
}

// ── Envoi ───────────────────────────────────────────────────────────────────

export type OptionsEnvoi = {
  /** Pour les tests uniquement : connexion SMTP simulée. */
  transport?: Transporter;
  environnement?: string;
  redirection?: string;
};

export type ResultatEnvoi = ResultatMetier<{ statut: StatutEmail; id: string }>;

/**
 * Envoie un brouillon (ou réessaie un e-mail en erreur) — sur action de Hugo, ou par la tâche du matin pour un envoi
 * automatique de fin de contrat (relances-auto.ts, seulement si Hugo l'a activé dans Règles).
 * Le passage à « envoi en cours » est conditionnel : deux clics simultanés ne peuvent pas envoyer deux fois.
 */
export async function envoyerEmail(base: Requetable, id: string, auteur: Auteur, options: OptionsEnvoi = {}): Promise<ResultatEnvoi> {
  await actualiserBrouillon(base, id);
  const email = await lireEmail(base, id);
  if (!email) return echec("E-mail introuvable.");
  if (email.statut !== "brouillon" && email.statut !== "erreur") return echec(`Cet e-mail ne peut pas être envoyé : il est « ${STATUTS_EMAIL[email.statut]} ».`);
  const smtp = await ligneSmtp(base);
  if (!smtp?.password_encrypted) return echec("Réglez d'abord la messagerie d'envoi (E-mails › Réglages d'envoi).");

  const destination = destinationEnvoi({
    environnement: options.environnement ?? process.env.APP_ENV,
    redirection: options.redirection ?? process.env.EMAIL_REDIRECTION,
    destinataire: email.destinataire,
    copieCachee: smtp.bcc_email,
  });
  if (!destination.ok) return echec(destination.raison);
  if (email.type !== "essai") {
    const opposition = await oppositionPour(base, email.destinataire);
    if (opposition)
      return echec(`Envoi bloqué : ${opposition.kind === "email" ? "cette adresse" : `le domaine ${opposition.value}`} est sur la liste d'opposition (Prospection › Oppositions).`);
  }

  const prise = await executer(
    base,
    `UPDATE outbound_emails SET status = 'envoi_en_cours', environment = ?, delivered_to = ?, bcc_email = ?, error = NULL,
            sent_by = ?, attempted_at = UTC_TIMESTAMP(3), updated_at = UTC_TIMESTAMP(3)
      WHERE id = ? AND status IN ('brouillon', 'erreur')`,
    [options.environnement ?? process.env.APP_ENV ?? null, destination.a, destination.cci, auteur.userId, id],
  );
  if (prise.affectedRows !== 1) return echec("Cet e-mail est déjà en cours d'envoi.");

  const message = destination.redirige ? ajouterBandeauPreproduction({ html: email.html, texte: email.texte }, email.destinataire) : { html: email.html, texte: email.texte };
  const domaine = smtp.from_email.split("@")[1] ?? "comhugo.local";
  const messageId = `<${id}.${Date.now()}@${domaine}>`;
  const transport = options.transport ?? creerTransport({
    hote: smtp.host,
    port: Number(smtp.port),
    chiffre: Boolean(smtp.secure),
    utilisateur: smtp.username,
    motDePasse: dechiffrer(smtp.password_encrypted),
  });
  const libelle = `${email.objet} → ${destination.a}${destination.redirige ? ` (prévu : ${email.destinataire})` : ""}`;

  try {
    const info = await transport.sendMail({
      from: { name: smtp.from_name, address: smtp.from_email },
      to: destination.redirige ? destination.a : { name: email.nomDestinataire ?? "", address: destination.a },
      // Copie visible (Hugo) seulement en production : en préproduction, tout part à l'adresse de test et à elle seule.
      cc: !destination.redirige && email.copie && email.copie !== destination.a ? email.copie : undefined,
      bcc: destination.cci && !(email.copie ?? "").split(/,\s*/).includes(destination.cci) ? destination.cci : undefined,
      replyTo: smtp.reply_to ?? undefined,
      subject: destination.prefixeObjet + email.objet,
      html: message.html,
      text: message.texte,
      messageId,
    });
    const refuses = (info.rejected ?? []).map(String);
    if (refuses.includes(destination.a)) throw Object.assign(new Error(`adresse refusée : ${destination.a}`), { code: "EENVELOPE" });
    await executer(
      base,
      `UPDATE outbound_emails SET status = 'envoye', message_id = ?, smtp_response = ?, sent_at = UTC_TIMESTAMP(3), updated_at = UTC_TIMESTAMP(3)
        WHERE id = ?`,
      [String(info.messageId ?? messageId).slice(0, 255), String(info.response ?? "").slice(0, 500), id],
    );
    await journaliser(base, {
      ...auteur,
      action: email.type === "renvoi" ? "email_renvoye" : "email_envoye",
      entite: { type: "email", id },
      details: { libelle, client_id: email.clientId, prospect_id: email.prospectId },
    });
    if (email.rappelId) await marquerRappelTraite(base, email.rappelId, auteur);
    if (email.prospectId) await apresEnvoiProspect(base, { id, prospectId: email.prospectId, type: email.type, rangRelance: email.rangRelance }, auteur);
    return { ok: true, statut: "envoye", id };
  } catch (erreur) {
    const statut = issueEchec(erreur);
    const texte = messageEchec(erreur);
    await executer(base, "UPDATE outbound_emails SET status = ?, error = ?, updated_at = UTC_TIMESTAMP(3) WHERE id = ?", [statut, texte, id]);
    await journaliser(base, { ...auteur, action: statut === "erreur" ? "email_erreur" : "email_a_verifier", entite: { type: "email", id }, details: { libelle, client_id: email.clientId, prospect_id: email.prospectId, erreur: texte } });
    return echec(
      statut === "erreur"
        ? `L'e-mail n'est pas parti : ${texte}. Vous pouvez corriger et réessayer.`
        : `Envoi incertain : ${texte}. Vérifiez dans votre messagerie (copie cachée) avant de renvoyer.`,
    );
  } finally {
    if (!options.transport) transport.close();
  }
}

/** Le rappel d'origine passe « traité » quand son e-mail est parti (s'il était encore à traiter). */
async function marquerRappelTraite(base: Requetable, rappelId: string, auteur: Auteur) {
  const maj = await executer(
    base,
    `UPDATE reminders SET status = 'traite', note = 'E-mail envoyé', handled_by = ?, handled_at = UTC_TIMESTAMP(3), updated_at = UTC_TIMESTAMP(3)
      WHERE id = ? AND status = 'a_traiter'`,
    [auteur.userId, rappelId],
  );
  if (maj.affectedRows !== 1) return;
  const contexte = await contexteRappel(base, rappelId);
  const [r] = await lignes<{ offset_days: number; service_id: string }>(
    base,
    "SELECT r.offset_days, p.service_id FROM reminders r JOIN service_periods p ON p.id = r.period_id WHERE r.id = ?",
    [rappelId],
  );
  await journaliser(base, {
    ...auteur,
    action: "rappel_traite",
    entite: { type: "rappel", id: rappelId },
    details: { libelle: `J-${r?.offset_days} · ${contexte?.variables.prestation ?? ""}`, client_id: contexte?.ligne.client_id, service_id: r?.service_id, note: "E-mail envoyé" },
  });
}

/**
 * « Renvoyer » : copie identique d'un e-mail déjà parti, à la même adresse ou à une autre. Le renvoi est un nouvel e-mail,
 * relié à l'original dans l'historique.
 */
export async function renvoyerEmail(
  base: Requetable,
  id: string,
  donnees: Record<string, unknown>,
  auteur: Auteur,
  options: OptionsEnvoi = {},
): Promise<ResultatEnvoi> {
  const original = await lireEmail(base, id);
  if (!original) return echec("E-mail introuvable.");
  if (original.statut !== "envoye" && original.statut !== "a_verifier") return echec("Seul un e-mail déjà envoyé (ou à vérifier) peut être renvoyé.");
  const adresse = email("Adresse invalide.").safeParse(donnees.destinataire ?? "");
  if (!adresse.success) return echec("Certains champs sont à corriger.", { destinataire: "Adresse invalide." });
  const smtp = await ligneSmtp(base);
  if (!smtp?.password_encrypted) return echec("Réglez d'abord la messagerie d'envoi (E-mails › Réglages d'envoi).");
  const destination = destinationEnvoi({
    environnement: options.environnement ?? process.env.APP_ENV,
    redirection: options.redirection ?? process.env.EMAIL_REDIRECTION,
    destinataire: adresse.data,
    copieCachee: null,
  });
  if (!destination.ok) return echec(destination.raison);
  if (await oppositionPour(base, adresse.data)) return echec("Envoi bloqué : cette adresse est sur la liste d'opposition.");
  const client = await controlerClient(base, original.clientId, adresse.data);
  const nouveau = randomUUID();
  await executer(
    base,
    `INSERT INTO outbound_emails (id, kind, client_id, prospect_id, contact_id, period_id, reminder_id, template_id, resend_of, to_email, to_name,
                                  subject, body_source, body_format, body_html, body_text, status, created_by, created_at, updated_at)
     SELECT ?, 'renvoi', client_id, prospect_id, ?, period_id, NULL, template_id, id, ?, ?, subject, body_source, body_format, body_html, body_text,
            'brouillon', ?,
            UTC_TIMESTAMP(3), UTC_TIMESTAMP(3)
       FROM outbound_emails WHERE id = ?`,
    [nouveau, client.ok ? client.contactId : null, adresse.data,
      (client.ok ? client.nom : null) ?? (adresse.data === original.destinataire ? original.nomDestinataire : null), auteur.userId, id],
  );
  return envoyerEmail(base, nouveau, auteur, options);
}

/**
 * E-mail « à vérifier » : après avoir regardé dans sa messagerie, Hugo indique s'il est bien parti
 * (→ envoyé) ou non (→ erreur, il peut alors être renvoyé avec « Envoyer »).
 */
export async function confirmerVerification(base: Requetable, id: string, parti: boolean, auteur: Auteur): Promise<ResultatMetier> {
  const actuel = await lireEmail(base, id);
  if (!actuel) return echec("E-mail introuvable.");
  const maj = await executer(
    base,
    parti
      ? "UPDATE outbound_emails SET status = 'envoye', sent_at = attempted_at, updated_at = UTC_TIMESTAMP(3) WHERE id = ? AND status = 'a_verifier'"
      : "UPDATE outbound_emails SET status = 'erreur', updated_at = UTC_TIMESTAMP(3) WHERE id = ? AND status = 'a_verifier'",
    [id],
  );
  if (maj.affectedRows !== 1) return echec("Cet e-mail n'est plus à vérifier.");
  await journaliser(base, {
    ...auteur,
    action: parti ? "email_verifie_parti" : "email_verifie_non_parti",
    entite: { type: "email", id },
    details: { libelle: `${actuel.objet} → ${actuel.envoyeA ?? actuel.destinataire}`, client_id: actuel.clientId },
  });
  if (parti && actuel.rappelId) await marquerRappelTraite(base, actuel.rappelId, auteur);
  if (parti && actuel.prospectId)
    await apresEnvoiProspect(base, { id, prospectId: actuel.prospectId, type: actuel.type, rangRelance: actuel.rangRelance }, auteur);
  return { ok: true };
}

/** E-mail d'essai des réglages, envoyé à l'adresse de copie (ou de l'expéditeur) : jamais à un client. */
export async function envoyerEssai(base: Requetable, auteur: Auteur, options: OptionsEnvoi = {}): Promise<ResultatEnvoi> {
  const smtp = await ligneSmtp(base);
  if (!smtp?.password_encrypted) return echec("Enregistrez d'abord les réglages d'envoi.");
  const a = smtp.bcc_email ?? smtp.from_email;
  const objet = "Essai d'envoi — COM'HUGO GESTION WEB";
  const corps = "Bonjour,\n\nCe message confirme que l'application peut envoyer des e-mails avec vos réglages.\n\nAucune action n'est nécessaire.";
  const message = composerMessage({ objet, corps, signature: (await lireSignature(base)).html });
  const id = randomUUID();
  await executer(
    base,
    `INSERT INTO outbound_emails (id, kind, to_email, subject, body_source, body_html, body_text, status, created_by, created_at, updated_at)
     VALUES (?, 'essai', ?, ?, ?, ?, ?, 'brouillon', ?, UTC_TIMESTAMP(3), UTC_TIMESTAMP(3))`,
    [id, a, objet, corps, message.html, message.texte, auteur.userId],
  );
  return envoyerEmail(base, id, auteur, options);
}

// ── Prospection ─────────────────────────────────────────────────────────────

export const CODE_MODELE_PROSPECTION = "prospection_contact";
export const CODE_MODELE_RELANCE = "prospection_relance";

function variablesProspect(p: NonNullable<Awaited<ReturnType<typeof lireProspect>>>): Variables {
  return { prenom: p.prenom, nom_contact: nomContact(p) || null, entreprise: p.entreprise, client: p.entreprise, adresse_site: p.site, site: p.site };
}

/** Identifiant d'un modèle par son code (pour préremplir « Écrire un e-mail »). */
export async function idModele(base: Requetable, code: string): Promise<string | null> {
  const [l] = await lignes<{ id: string }>(base, "SELECT id FROM email_templates WHERE code = ?", [code]);
  return l?.id ?? null;
}

/**
 * Prépare le brouillon de la relance due (modèle « Prospection — relance »). Rien n'est envoyé.
 * Un seul brouillon de relance ouvert par prospect : s'il existe déjà, il est rouvert.
 */
export async function preparerRelance(base: Requetable, prospectId: string, auteur: Auteur): Promise<ResultatMetier<{ id: string }>> {
  const p = await lireProspect(base, prospectId);
  if (!p) return echec("Prospect introuvable.");
  const [existant] = await lignes<{ id: string }>(
    base,
    "SELECT id FROM outbound_emails WHERE prospect_id = ? AND kind = 'relance' AND status IN ('brouillon', 'erreur') ORDER BY created_at DESC LIMIT 1",
    [prospectId],
  );
  if (existant) return { ok: true, id: existant.id };
  const { relancesProspection } = await lireReglages(base);
  const relance = prochaineRelance(p, relancesProspection, aujourdhuiParis());
  if (relance.etat !== "a_faire") return echec("Aucune relance n'est à faire pour ce prospect.");
  if (!p.email) return echec("Ce prospect n'a pas d'adresse e-mail : relancez-le par téléphone, puis « Passer cette relance ».");
  const [modele] = await lignes<LigneModele>(base, "SELECT * FROM email_templates WHERE code = ?", [CODE_MODELE_RELANCE]);
  if (!modele) return echec("Le modèle « Prospection — relance » est introuvable.");
  const variables = variablesProspect(p);
  return creerBrouillon(
    base,
    { client: "", destinataire: p.email, objet: remplirVariables(modele.subject, variables), message: remplirVariables(modele.body, variables) },
    auteur,
    { type: "relance", prospectId, rangRelance: relance.rang, modeleId: modele.id },
  );
}
