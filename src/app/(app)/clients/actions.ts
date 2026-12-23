"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { EtatFormulaire } from "@/components/formulaire";
import { contexteRequete, exigerSession } from "@/lib/auth/requete";
import { db } from "@/lib/db";
import { archiverClient, creerClient, modifierClient, restaurerClient } from "@/lib/metier/clients";
import { archiverContact, creerContact, lireContact, modifierContact, restaurerContact } from "@/lib/metier/contacts";
import { archiverSite, creerSite, lireSite, modifierSite, restaurerSite } from "@/lib/metier/sites";
import type { Auteur, ResultatMetier } from "@/lib/metier/validation";

/** Actions des fiches clients, contacts et sites. Chacune vérifie d'abord la session. */

const CHAMPS_CLIENT = ["nom", "statut", "notes"];
const CHAMPS_CONTACT = [
  "prenom",
  "nom",
  "fonction",
  "email",
  "email_secondaire",
  "telephone",
  "adresse",
  "code_postal",
  "ville",
  "pays",
  "notes",
];
const CHAMPS_SITE = ["nom", "url", "type_site", "contact_principal", "date_debut", "type_debut", "notes", "reseau"];

async function auteur(): Promise<Auteur> {
  const session = await exigerSession();
  return { userId: session.userId, contexte: await contexteRequete() };
}

function lire(donnees: FormData, champs: string[]): Record<string, string> {
  return Object.fromEntries(
    champs.map((champ) => {
      const valeur = donnees.get(champ);
      return [champ, typeof valeur === "string" ? valeur.slice(0, 6000) : ""];
    }),
  );
}

function etatErreur(resultat: ResultatMetier & { ok: false }, valeurs: Record<string, string>): EtatFormulaire {
  return { erreur: resultat.erreur, champs: resultat.champs, valeurs, tentative: Date.now() };
}

// ── Clients ─────────────────────────────────────────────────────────────────

export async function actionCreerClient(_: EtatFormulaire, donnees: FormData): Promise<EtatFormulaire> {
  const a = await auteur();
  const valeurs = lire(donnees, CHAMPS_CLIENT);
  const resultat = await creerClient(db(), valeurs, a);
  if (!resultat.ok) return etatErreur(resultat, valeurs);
  redirect(`/clients/${resultat.id}`);
}

export async function actionModifierClient(id: string, _: EtatFormulaire, donnees: FormData): Promise<EtatFormulaire> {
  const a = await auteur();
  const valeurs = lire(donnees, CHAMPS_CLIENT);
  const resultat = await modifierClient(db(), id, valeurs, a);
  if (!resultat.ok) return etatErreur(resultat, valeurs);
  redirect(`/clients/${id}`);
}

export async function actionArchivageClient(id: string, archiver: boolean): Promise<EtatFormulaire> {
  const a = await auteur();
  const resultat = archiver ? await archiverClient(db(), id, a) : await restaurerClient(db(), id, a);
  if (!resultat.ok) return { erreur: resultat.erreur, tentative: Date.now() };
  revalidatePath(`/clients/${id}`);
  return {};
}

// ── Contacts ────────────────────────────────────────────────────────────────

export async function actionCreerContact(clientId: string, _: EtatFormulaire, donnees: FormData): Promise<EtatFormulaire> {
  const a = await auteur();
  const valeurs = lire(donnees, CHAMPS_CONTACT);
  const resultat = await creerContact(db(), clientId, valeurs, a);
  if (!resultat.ok) return etatErreur(resultat, valeurs);
  redirect(`/clients/${clientId}#contacts`);
}

export async function actionModifierContact(id: string, _: EtatFormulaire, donnees: FormData): Promise<EtatFormulaire> {
  const a = await auteur();
  const valeurs = lire(donnees, CHAMPS_CONTACT);
  const resultat = await modifierContact(db(), id, valeurs, a);
  if (!resultat.ok) return etatErreur(resultat, valeurs);
  const contact = await lireContact(db(), id);
  redirect(`/clients/${contact?.clientId}#contacts`);
}

export async function actionArchivageContact(id: string, archiver: boolean): Promise<EtatFormulaire> {
  const a = await auteur();
  const resultat = archiver ? await archiverContact(db(), id, a) : await restaurerContact(db(), id, a);
  if (!resultat.ok) return { erreur: resultat.erreur, tentative: Date.now() };
  const contact = await lireContact(db(), id);
  revalidatePath(`/clients/${contact?.clientId}`);
  return {};
}

// ── Sites ───────────────────────────────────────────────────────────────────

export async function actionCreerSite(clientId: string, _: EtatFormulaire, donnees: FormData): Promise<EtatFormulaire> {
  const a = await auteur();
  const valeurs = lire(donnees, CHAMPS_SITE);
  const resultat = await creerSite(db(), clientId, valeurs, a);
  if (!resultat.ok) return etatErreur(resultat, valeurs);
  revalidatePath(`/clients/${clientId}`);
  // Le nouveau site s'ouvre sur sa fiche : on peut y ajouter tout de suite la maintenance.
  redirect(`/sites/${resultat.id}`);
}

export async function actionModifierSite(id: string, _: EtatFormulaire, donnees: FormData): Promise<EtatFormulaire> {
  const a = await auteur();
  const valeurs = lire(donnees, CHAMPS_SITE);
  const resultat = await modifierSite(db(), id, valeurs, a);
  if (!resultat.ok) return etatErreur(resultat, valeurs);
  revalidatePath(`/sites/${id}`);
  redirect(`/sites/${id}`);
}

export async function actionArchivageSite(id: string, archiver: boolean): Promise<EtatFormulaire> {
  const a = await auteur();
  const resultat = archiver ? await archiverSite(db(), id, a) : await restaurerSite(db(), id, a);
  if (!resultat.ok) return { erreur: resultat.erreur, tentative: Date.now() };
  const site = await lireSite(db(), id);
  revalidatePath(`/clients/${site?.clientId}`);
  revalidatePath("/sites");
  return {};
}
