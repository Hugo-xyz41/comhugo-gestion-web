import { randomUUID } from "node:crypto";
import { z } from "zod";
import { journaliser } from "@/lib/auth/commun";
import { executer, lignes, type Requetable } from "@/lib/db";
import { lireClient } from "./clients";
import {
  analyser,
  champsModifies,
  echec,
  emailFacultatif,
  estUuid,
  telephoneFacultatif,
  texteLibre,
  texteObligatoire,
  type Auteur,
  type ResultatMetier,
} from "./validation";

const schemaContact = z
  .object({
    prenom: texteLibre(100),
    nom: texteObligatoire(100, "Indiquez le nom du contact."),
    fonction: texteLibre(100),
    email: emailFacultatif,
    email_secondaire: emailFacultatif,
    telephone: telephoneFacultatif,
    adresse: texteLibre(255),
    code_postal: texteLibre(10),
    ville: texteLibre(100),
    pays: texteLibre(100),
    notes: texteLibre(5000),
  })
  .superRefine((v, ctx) => {
    if (v.email_secondaire && v.email_secondaire === v.email)
      ctx.addIssue({ code: "custom", path: ["email_secondaire"], message: "Identique à l'e-mail principal." });
  });

export type ValeursContact = z.output<typeof schemaContact>;

export type Contact = ValeursContact & {
  id: string;
  clientId: string;
  archiveLe: Date | null;
  creeLe: Date;
  modifieLe: Date;
};

type LigneContact = {
  id: string;
  client_id: string;
  first_name: string | null;
  last_name: string;
  job_title: string | null;
  email: string | null;
  email_secondary: string | null;
  phone: string | null;
  address: string | null;
  postal_code: string | null;
  city: string | null;
  country: string | null;
  notes: string | null;
  archived_at: Date | null;
  created_at: Date;
  updated_at: Date;
};

const versContact = (l: LigneContact): Contact => ({
  id: l.id,
  clientId: l.client_id,
  prenom: l.first_name,
  nom: l.last_name,
  fonction: l.job_title,
  email: l.email,
  email_secondaire: l.email_secondary,
  telephone: l.phone,
  adresse: l.address,
  code_postal: l.postal_code,
  ville: l.city,
  pays: l.country,
  notes: l.notes,
  archiveLe: l.archived_at,
  creeLe: l.created_at,
  modifieLe: l.updated_at,
});

export function nomComplet(contact: { prenom: string | null; nom: string }): string {
  return [contact.prenom, contact.nom].filter(Boolean).join(" ");
}

const colonnes = (v: ValeursContact) => [
  v.prenom,
  v.nom,
  v.fonction,
  v.email,
  v.email_secondaire,
  v.telephone,
  v.adresse,
  v.code_postal,
  v.ville,
  v.pays,
  v.notes,
];

export async function lireContact(base: Requetable, id: string): Promise<Contact | null> {
  if (!estUuid(id)) return null;
  const [ligne] = await lignes<LigneContact>(base, "SELECT * FROM contacts WHERE id = ?", [id]);
  return ligne ? versContact(ligne) : null;
}

export async function listerContactsClient(base: Requetable, clientId: string): Promise<Contact[]> {
  const resultat = await lignes<LigneContact>(
    base,
    "SELECT * FROM contacts WHERE client_id = ? ORDER BY archived_at IS NOT NULL, last_name, first_name",
    [clientId],
  );
  return resultat.map(versContact);
}

/** Même adresse e-mail déjà utilisée par un autre contact actif du même client ? */
async function doublonEmail(base: Requetable, clientId: string, email: string | null, saufId: string | null) {
  if (!email) return null;
  const [ligne] = await lignes<{ first_name: string | null; last_name: string }>(
    base,
    `SELECT first_name, last_name FROM contacts
      WHERE client_id = ? AND archived_at IS NULL AND id <> ? AND (email = ? OR email_secondary = ?) LIMIT 1`,
    [clientId, saufId ?? "", email, email],
  );
  return ligne ? `Ce client a déjà un contact avec cette adresse : ${nomComplet({ prenom: ligne.first_name, nom: ligne.last_name })}.` : null;
}

/** Message d'erreur si le client n'existe pas ou est archivé, sinon null. */
export async function clientNonModifiable(base: Requetable, clientId: string): Promise<string | null> {
  const client = await lireClient(base, clientId);
  if (!client) return "Client introuvable.";
  if (client.archiveLe) return "Ce client est archivé : restaurez-le pour le modifier.";
  return null;
}

export async function creerContact(
  base: Requetable,
  clientId: string,
  donnees: Record<string, unknown>,
  auteur: Auteur,
): Promise<ResultatMetier<{ id: string }>> {
  const erreur = await clientNonModifiable(base, clientId);
  if (erreur) return echec(erreur);
  const analyse = analyser(schemaContact, donnees);
  if (!analyse.ok) return analyse;
  const v = analyse.valeurs;
  const doublon = await doublonEmail(base, clientId, v.email, null);
  if (doublon) return echec(doublon, { email: doublon });

  const id = randomUUID();
  await executer(
    base,
    `INSERT INTO contacts (id, client_id, first_name, last_name, job_title, email, email_secondary, phone,
                           address, postal_code, city, country, notes, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, UTC_TIMESTAMP(3), UTC_TIMESTAMP(3))`,
    [id, clientId, ...colonnes(v)],
  );
  await executer(base, "UPDATE clients SET updated_at = UTC_TIMESTAMP(3) WHERE id = ?", [clientId]);
  await journaliser(base, {
    ...auteur,
    action: "contact_cree",
    entite: { type: "contact", id },
    details: { libelle: nomComplet(v), client_id: clientId },
  });
  return { ok: true, id };
}

export async function modifierContact(
  base: Requetable,
  id: string,
  donnees: Record<string, unknown>,
  auteur: Auteur,
): Promise<ResultatMetier> {
  const contact = await lireContact(base, id);
  if (!contact) return echec("Contact introuvable.");
  if (contact.archiveLe) return echec("Ce contact est archivé : restaurez-le pour le modifier.");
  const erreur = await clientNonModifiable(base, contact.clientId);
  if (erreur) return echec(erreur);
  const analyse = analyser(schemaContact, donnees);
  if (!analyse.ok) return analyse;
  const v = analyse.valeurs;
  const doublon = await doublonEmail(base, contact.clientId, v.email, id);
  if (doublon) return echec(doublon, { email: doublon });

  const modifies = champsModifies(contact, v);
  if (modifies.length === 0) return { ok: true };
  await executer(
    base,
    `UPDATE contacts SET first_name = ?, last_name = ?, job_title = ?, email = ?, email_secondary = ?, phone = ?,
            address = ?, postal_code = ?, city = ?, country = ?, notes = ?, updated_at = UTC_TIMESTAMP(3)
      WHERE id = ?`,
    [...colonnes(v), id],
  );
  await journaliser(base, {
    ...auteur,
    action: "contact_modifie",
    entite: { type: "contact", id },
    details: { libelle: nomComplet(v), client_id: contact.clientId, champs: modifies },
  });
  return { ok: true };
}

async function changerArchivage(base: Requetable, id: string, archiver: boolean, auteur: Auteur): Promise<ResultatMetier> {
  const contact = await lireContact(base, id);
  if (!contact) return echec("Contact introuvable.");
  const erreur = await clientNonModifiable(base, contact.clientId);
  if (erreur) return echec(erreur);
  if (!archiver) {
    const doublon = await doublonEmail(base, contact.clientId, contact.email, id);
    if (doublon) return echec(`Impossible de restaurer : ${doublon.charAt(0).toLowerCase()}${doublon.slice(1)}`);
  }
  const maj = await executer(
    base,
    archiver
      ? "UPDATE contacts SET archived_at = UTC_TIMESTAMP(3), updated_at = UTC_TIMESTAMP(3) WHERE id = ? AND archived_at IS NULL"
      : "UPDATE contacts SET archived_at = NULL, updated_at = UTC_TIMESTAMP(3) WHERE id = ? AND archived_at IS NOT NULL",
    [id],
  );
  if (maj.affectedRows === 1)
    await journaliser(base, {
      ...auteur,
      action: archiver ? "contact_archive" : "contact_restaure",
      entite: { type: "contact", id },
      details: { libelle: nomComplet(contact), client_id: contact.clientId },
    });
  return { ok: true };
}

export const archiverContact = (base: Requetable, id: string, auteur: Auteur) => changerArchivage(base, id, true, auteur);
export const restaurerContact = (base: Requetable, id: string, auteur: Auteur) => changerArchivage(base, id, false, auteur);
