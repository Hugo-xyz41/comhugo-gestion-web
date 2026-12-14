"use server";

import { revalidatePath } from "next/cache";
import type { EtatFormulaire } from "@/components/formulaire";
import { contexteRequete, exigerSession } from "@/lib/auth/requete";
import { db } from "@/lib/db";
import { lancerCalcul } from "@/lib/metier/rappels";
import { CHAMPS_COORDONNEES, modifierCoordonnees } from "@/lib/metier/entreprise";
import { modifierReglagesDevis, modifierReglagesFinContrat, modifierReglagesRappels } from "@/lib/metier/reglages";
import type { Auteur } from "@/lib/metier/validation";

/** Actions de la page « Règles ». Chacune vérifie d'abord la session. */

async function auteur(): Promise<Auteur> {
  const session = await exigerSession();
  return { userId: session.userId, contexte: await contexteRequete() };
}

const lire = (donnees: FormData, champs: string[]) =>
  Object.fromEntries(champs.map((c) => [c, String(donnees.get(c) ?? "").slice(0, 200)]));

function rafraichir() {
  revalidatePath("/regles");
  revalidatePath("/rappels");
  revalidatePath("/");
}

export async function actionReglagesRappels(_: EtatFormulaire, donnees: FormData): Promise<EtatFormulaire> {
  const a = await auteur();
  const valeurs = lire(donnees, ["delais", "rattrapage", "arret", "heure"]);
  const resultat = await modifierReglagesRappels(db(), valeurs, a);
  if (!resultat.ok) return { erreur: resultat.erreur, champs: resultat.champs, valeurs, tentative: Date.now() };
  if (resultat.modifies.length === 0) return { message: "Aucun changement.", tentative: Date.now() };
  // Nouvelles règles appliquées tout de suite aux rappels en attente (sans envoyer quoi que ce soit).
  const calcul = await lancerCalcul(db(), { declenchement: "manuel" });
  rafraichir();
  return {
    message: calcul.lance
      ? "Règles enregistrées et appliquées aux rappels en attente."
      : "Règles enregistrées. Un calcul est déjà en cours : elles s'appliqueront au prochain passage.",
    tentative: Date.now(),
  };
}

export async function actionReglagesDevis(_: EtatFormulaire, donnees: FormData): Promise<EtatFormulaire> {
  const a = await auteur();
  const valeurs = lire(donnees, ["delai_devis", "tva"]);
  const resultat = await modifierReglagesDevis(db(), valeurs, a);
  if (!resultat.ok) return { erreur: resultat.erreur, champs: resultat.champs, valeurs, tentative: Date.now() };
  rafraichir();
  return {
    message: resultat.modifies.length ? "Valeurs par défaut enregistrées (prestations existantes inchangées)." : "Aucun changement.",
    tentative: Date.now(),
  };
}

export async function actionCoordonnees(_: EtatFormulaire, donnees: FormData): Promise<EtatFormulaire> {
  const a = await auteur();
  const valeurs = Object.fromEntries(CHAMPS_COORDONNEES.map((c) => [c, String(donnees.get(c) ?? "").slice(0, 400)]));
  const resultat = await modifierCoordonnees(db(), valeurs, a);
  if (!resultat.ok) return { erreur: resultat.erreur, champs: resultat.champs, valeurs, tentative: Date.now() };
  revalidatePath("/regles");
  return { message: resultat.modifies.length ? "Coordonnées enregistrées." : "Aucun changement.", tentative: Date.now() };
}

export async function actionReglagesFinContrat(_: EtatFormulaire, donnees: FormData): Promise<EtatFormulaire> {
  const a = await auteur();
  const valeurs = lire(donnees, ["actif", "paliers", "expiree"]);
  const resultat = await modifierReglagesFinContrat(db(), valeurs, a);
  if (!resultat.ok) return { erreur: resultat.erreur, champs: resultat.champs, valeurs, tentative: Date.now() };
  rafraichir();
  if (resultat.modifies.length === 0) return { message: "Aucun changement.", tentative: Date.now() };
  return {
    message: valeurs.actif === "oui"
      ? "Envoi automatique activé : les e-mails de fin de contrat partiront chaque matin aux paliers réglés, avec vous en copie."
      : "Envoi automatique désactivé : plus aucun e-mail de fin de contrat ne partira tout seul.",
    tentative: Date.now(),
  };
}
