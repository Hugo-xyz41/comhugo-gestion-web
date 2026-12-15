"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { EtatFormulaire } from "@/components/formulaire";
import { journaliser } from "@/lib/auth/commun";
import { changerMotDePasse, deconnecterAutresSessions, regenererCodesSecours } from "@/lib/auth/compte";
import { contexteRequete, effacerCookieSession, exigerSession, jetonCookie } from "@/lib/auth/requete";
import { supprimerSession } from "@/lib/auth/sessions";
import { db } from "@/lib/db";
import { rechercher, type ResultatRecherche } from "@/lib/metier/recherche";

function texte(donnees: FormData, champ: string): string {
  const valeur = donnees.get(champ);
  return typeof valeur === "string" ? valeur.slice(0, 500) : "";
}

export async function actionDeconnexion(): Promise<void> {
  const session = await exigerSession();
  await supprimerSession(db(), await jetonCookie());
  await journaliser(db(), { userId: session.userId, action: "deconnexion", contexte: await contexteRequete() });
  await effacerCookieSession();
  redirect("/connexion");
}

export async function actionChangerMotDePasse(_: EtatFormulaire, donnees: FormData): Promise<EtatFormulaire> {
  const session = await exigerSession();
  const resultat = await changerMotDePasse(
    db(),
    session,
    {
      actuel: texte(donnees, "actuel"),
      nouveau: texte(donnees, "nouveau"),
      confirmation: texte(donnees, "confirmation"),
      code: texte(donnees, "code"),
    },
    Date.now(),
    await contexteRequete(),
  );
  if (!resultat.ok) return { erreur: resultat.erreur };
  return { message: "Mot de passe modifié. Les autres sessions ouvertes ont été fermées." };
}

export async function actionRegenererCodes(_: EtatFormulaire, donnees: FormData): Promise<EtatFormulaire> {
  const session = await exigerSession();
  const resultat = await regenererCodesSecours(db(), session, texte(donnees, "code"), Date.now(), await contexteRequete());
  if (!resultat.ok) return { erreur: resultat.erreur };
  return { codes: resultat.codesSecours };
}

export async function actionDeconnecterAutres(): Promise<void> {
  const session = await exigerSession();
  await deconnecterAutresSessions(db(), session, await contexteRequete());
  revalidatePath("/securite");
}

/** Recherche rapide (⌘K) : lecture seule, réservée à une session connectée. */
export async function actionRechercher(saisie: string): Promise<ResultatRecherche[]> {
  await exigerSession();
  return rechercher(db(), String(saisie ?? "").slice(0, 100));
}
