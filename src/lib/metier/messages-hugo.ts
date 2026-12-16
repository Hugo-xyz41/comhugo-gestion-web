import { randomUUID } from "node:crypto";
import { executer, type Requetable } from "@/lib/db";
import { destinationEnvoi } from "@/lib/emails/envoi";
import { composerMessage } from "@/lib/emails/format";
import { envoyerEmail, lireReglagesSmtp, type OptionsEnvoi } from "./emails";
import { lireReglages } from "./reglages";
import type { Auteur } from "./validation";

/**
 * Messages automatiques adressés à Hugo SEUL (résumé du rapport quotidien, alertes de surveillance) — jamais à un client.
 * Adresse : celle réglée dans Règles, sinon l'adresse de copie cachée (ou d'expédition) des réglages d'envoi.
 * Les règles d'envoi de l'application s'appliquent : préproduction → adresse de test uniquement ; développement → rien.
 */

/** Auteur des envois faits par une tâche planifiée (aucun utilisateur connecté). */
export const TACHE_PLANIFIEE = { userId: null, contexte: undefined } as unknown as Auteur;

export type OptionsMessage = OptionsEnvoi & { adresseApp?: string };

export type ResultatMessage = { ok: true; emailId: string } | { ok: false; erreur: string; emailId: string | null };

export async function adresseHugo(base: Requetable): Promise<string | null> {
  const [reglages, smtp] = await Promise.all([lireReglages(base), lireReglagesSmtp(base)]);
  return reglages.destinataireRapport || smtp?.copieCachee || smtp?.emailExpediteur || null;
}

export async function envoyerAHugo(
  base: Requetable,
  /** `html` : version mise en page (sinon le texte est mis en forme simplement) ; `corps` reste la version texte. */
  message: { type: "rapport" | "alerte"; objet: string; corps: string; html?: string },
  auteur: Auteur | null,
  options: OptionsMessage & {
    /** Appelée après la création de l'e-mail, avant l'envoi : renvoie false pour renoncer (déjà envoyé par ailleurs). */
    reserver?: (emailId: string) => Promise<boolean>;
  } = {},
): Promise<ResultatMessage> {
  const smtp = await lireReglagesSmtp(base);
  if (!smtp?.motDePasseEnregistre) return { ok: false, erreur: "la messagerie d'envoi n'est pas réglée (E-mails › Réglages d'envoi)", emailId: null };
  const destinataire = (await adresseHugo(base))!;
  const destination = destinationEnvoi({
    environnement: options.environnement ?? process.env.APP_ENV,
    redirection: options.redirection ?? process.env.EMAIL_REDIRECTION,
    destinataire,
    copieCachee: null,
  });
  if (!destination.ok) return { ok: false, erreur: destination.raison, emailId: null };

  const simple = composerMessage({ objet: message.objet, corps: message.corps, signature: null });
  const mise = message.html ? { html: message.html, texte: simple.texte } : simple;
  const id = randomUUID();
  await executer(
    base,
    `INSERT INTO outbound_emails (id, kind, to_email, to_name, subject, body_source, body_html, body_text, status, created_by, created_at, updated_at)
     VALUES (?, ?, ?, 'Hugo Leroy', ?, ?, ?, ?, 'brouillon', ?, UTC_TIMESTAMP(3), UTC_TIMESTAMP(3))`,
    [id, message.type, destinataire, message.objet.slice(0, 250), message.corps, mise.html, mise.texte, auteur?.userId ?? null],
  );
  if (options.reserver && !(await options.reserver(id))) {
    await executer(base, "UPDATE outbound_emails SET status = 'annule', error = 'Déjà envoyé', updated_at = UTC_TIMESTAMP(3) WHERE id = ?", [id]);
    return { ok: false, erreur: "déjà envoyé", emailId: null };
  }
  const envoi = await envoyerEmail(base, id, auteur ?? TACHE_PLANIFIEE, options);
  if (!envoi.ok) {
    // Refus avant toute tentative : le brouillon est annulé pour ne pas encombrer la liste des e-mails à envoyer.
    await executer(base, "UPDATE outbound_emails SET status = 'annule', error = ?, updated_at = UTC_TIMESTAMP(3) WHERE id = ? AND status = 'brouillon'", [envoi.erreur.slice(0, 500), id]);
    return { ok: false, erreur: envoi.erreur, emailId: id };
  }
  return { ok: true, emailId: id };
}
