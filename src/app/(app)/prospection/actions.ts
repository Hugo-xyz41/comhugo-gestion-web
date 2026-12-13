"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { EtatFormulaire } from "@/components/formulaire";
import { contexteRequete, exigerSession } from "@/lib/auth/requete";
import { db } from "@/lib/db";
import { preparerRelance } from "@/lib/metier/emails";
import {
  ajouterOpposition,
  changerStatutProspect,
  creerProspect,
  inscrireOpposition,
  modifierProspect,
  passerRelance,
  retirerOpposition,
  supprimerProspect,
  transformerEnClient,
} from "@/lib/metier/prospects";
import { modifierReglagesProspection } from "@/lib/metier/reglages";
import type { Auteur } from "@/lib/metier/validation";

/** Actions de la prospection. Aucune n'envoie d'e-mail : « Préparer la relance » crée seulement un brouillon. */

async function auteur(): Promise<Auteur> {
  const session = await exigerSession();
  return { userId: session.userId, contexte: await contexteRequete() };
}

const CHAMPS = ["entreprise", "prenom", "nom", "fonction", "email", "telephone", "site", "activite", "technologie", "ville", "statut",
  "provenance", "collecte", "base_legale", "premier_contact", "notes"];
const lire = (donnees: FormData, champs: string[]) => Object.fromEntries(champs.map((c) => [c, String(donnees.get(c) ?? "").slice(0, 5100)]));

function rafraichir(id?: string) {
  revalidatePath("/prospection");
  revalidatePath("/");
  if (id) revalidatePath(`/prospection/${id}`);
}

export async function actionCreerProspect(_: EtatFormulaire, donnees: FormData): Promise<EtatFormulaire> {
  const a = await auteur();
  const valeurs = lire(donnees, CHAMPS);
  const resultat = await creerProspect(db(), valeurs, a);
  if (!resultat.ok) return { erreur: resultat.erreur, champs: resultat.champs, valeurs, tentative: Date.now() };
  rafraichir();
  redirect(`/prospection/${resultat.id}`);
}

export async function actionModifierProspect(id: string, _: EtatFormulaire, donnees: FormData): Promise<EtatFormulaire> {
  const a = await auteur();
  const valeurs = lire(donnees, CHAMPS);
  const resultat = await modifierProspect(db(), id, valeurs, a);
  if (!resultat.ok) return { erreur: resultat.erreur, champs: resultat.champs, valeurs, tentative: Date.now() };
  rafraichir(id);
  redirect(`/prospection/${id}`);
}

export async function actionStatutProspect(id: string, _: EtatFormulaire, donnees: FormData): Promise<EtatFormulaire> {
  const a = await auteur();
  const resultat = await changerStatutProspect(db(), id, donnees.get("statut"), a);
  rafraichir(id);
  if (!resultat.ok) return { erreur: resultat.erreur, tentative: Date.now() };
  return { message: "Statut enregistré.", tentative: Date.now() };
}

export async function actionPreparerRelance(id: string): Promise<EtatFormulaire> {
  const a = await auteur();
  const resultat = await preparerRelance(db(), id, a);
  if (!resultat.ok) return { erreur: resultat.erreur, tentative: Date.now() };
  rafraichir(id);
  redirect(`/emails/${resultat.id}`);
}

export async function actionPasserRelance(id: string): Promise<EtatFormulaire> {
  const a = await auteur();
  const resultat = await passerRelance(db(), id, a);
  rafraichir(id);
  if (!resultat.ok) return { erreur: resultat.erreur, tentative: Date.now() };
  return { tentative: Date.now() };
}

export async function actionOppositionProspect(id: string, _: EtatFormulaire, donnees: FormData): Promise<EtatFormulaire> {
  const a = await auteur();
  if (donnees.get("confirmation") !== "oui") return { erreur: "Confirmez l'opposition.", tentative: Date.now() };
  const resultat = await inscrireOpposition(db(), id, lire(donnees, ["raison", "note", "domaine"]), a);
  rafraichir(id);
  revalidatePath("/prospection/oppositions");
  if (!resultat.ok) return { erreur: resultat.erreur, tentative: Date.now() };
  return { message: "Opposition enregistrée : plus aucun e-mail ne pourra lui être envoyé.", tentative: Date.now() };
}

export async function actionTransformer(id: string, _: EtatFormulaire, donnees: FormData): Promise<EtatFormulaire> {
  const a = await auteur();
  if (donnees.get("confirmation") !== "oui") return { erreur: "Confirmez la création de la fiche client.", tentative: Date.now() };
  const resultat = await transformerEnClient(db(), id, lire(donnees, ["type_site"]), a);
  if (!resultat.ok) return { erreur: resultat.erreur, champs: resultat.champs, tentative: Date.now() };
  rafraichir(id);
  revalidatePath("/clients");
  redirect(`/clients/${resultat.clientId}`);
}

export async function actionSupprimerProspect(id: string, _: EtatFormulaire, donnees: FormData): Promise<EtatFormulaire> {
  const a = await auteur();
  if (donnees.get("confirmation") !== "oui") return { erreur: "Confirmez la suppression.", tentative: Date.now() };
  const resultat = await supprimerProspect(db(), id, a);
  if (!resultat.ok) return { erreur: resultat.erreur, tentative: Date.now() };
  rafraichir();
  revalidatePath("/emails");
  redirect("/prospection?supprime=1");
}

export async function actionAjouterOpposition(_: EtatFormulaire, donnees: FormData): Promise<EtatFormulaire> {
  const a = await auteur();
  const valeurs = lire(donnees, ["valeur", "raison", "note"]);
  const resultat = await ajouterOpposition(db(), valeurs, a);
  if (!resultat.ok) return { erreur: resultat.erreur, champs: resultat.champs, valeurs, tentative: Date.now() };
  revalidatePath("/prospection/oppositions");
  return { message: resultat.deja ? "Déjà sur la liste." : "Ajouté à la liste d'opposition.", tentative: Date.now() };
}

export async function actionRetirerOpposition(id: string, _: EtatFormulaire, donnees: FormData): Promise<EtatFormulaire> {
  const a = await auteur();
  if (donnees.get("confirmation") !== "oui") return { erreur: "Confirmez le retrait.", tentative: Date.now() };
  const resultat = await retirerOpposition(db(), id, a);
  revalidatePath("/prospection/oppositions");
  if (!resultat.ok) return { erreur: resultat.erreur, tentative: Date.now() };
  return { tentative: Date.now() };
}

export async function actionReglagesProspection(_: EtatFormulaire, donnees: FormData): Promise<EtatFormulaire> {
  const a = await auteur();
  const valeurs = lire(donnees, ["relances"]);
  const resultat = await modifierReglagesProspection(db(), valeurs, a);
  if (!resultat.ok) return { erreur: resultat.erreur, champs: resultat.champs, valeurs, tentative: Date.now() };
  revalidatePath("/regles");
  rafraichir();
  return { message: resultat.modifies.length ? "Relances enregistrées." : "Aucun changement.", tentative: Date.now() };
}
