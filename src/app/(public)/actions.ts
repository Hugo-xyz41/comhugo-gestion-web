"use server";

import { redirect } from "next/navigation";
import type { EtatFormulaire } from "@/components/formulaire";
import { connexionMotDePasse, connexionSecondFacteur } from "@/lib/auth/connexion";
import { effacerIdentifiants, enregistrerIdentifiants, finaliserInstallation } from "@/lib/auth/installation";
import { contexteRequete, effacerCookieSession, jetonCookie, poserCookieSession } from "@/lib/auth/requete";
import { db } from "@/lib/db";

function texte(donnees: FormData, champ: string): string {
  const valeur = donnees.get(champ);
  return typeof valeur === "string" ? valeur.slice(0, 500) : "";
}

function urlInstallation(jeton: string): string {
  return `/premiere-connexion?jeton=${encodeURIComponent(jeton)}`;
}

export async function actionConnexion(_: EtatFormulaire, donnees: FormData): Promise<EtatFormulaire> {
  const resultat = await connexionMotDePasse(
    db(),
    texte(donnees, "email"),
    texte(donnees, "mot_de_passe"),
    await contexteRequete(),
  );
  if (!resultat.ok) return { erreur: resultat.erreur, valeurs: { email: texte(donnees, "email") }, tentative: Date.now() };
  await poserCookieSession(resultat.jetonSession, "second_factor");
  redirect("/connexion/code");
}

export async function actionCode(_: EtatFormulaire, donnees: FormData): Promise<EtatFormulaire> {
  const resultat = await connexionSecondFacteur(
    db(),
    await jetonCookie(),
    texte(donnees, "code"),
    Date.now(),
    await contexteRequete(),
  );
  if (!resultat.ok) {
    if (resultat.recommencer) await effacerCookieSession();
    return { erreur: resultat.erreur, recommencer: resultat.recommencer };
  }
  await poserCookieSession(resultat.jetonSession, "complete");
  redirect("/");
}

export async function actionInstallationIdentifiants(_: EtatFormulaire, donnees: FormData): Promise<EtatFormulaire> {
  const jeton = texte(donnees, "jeton");
  const resultat = await enregistrerIdentifiants(
    db(),
    jeton,
    texte(donnees, "email"),
    texte(donnees, "mot_de_passe"),
    texte(donnees, "confirmation"),
    await contexteRequete(),
  );
  if (!resultat.ok) return { erreur: resultat.erreur };
  redirect(urlInstallation(jeton));
}

export async function actionInstallationRetour(donnees: FormData): Promise<void> {
  const jeton = texte(donnees, "jeton");
  await effacerIdentifiants(db(), jeton);
  redirect(urlInstallation(jeton));
}

export async function actionInstallationActivation(_: EtatFormulaire, donnees: FormData): Promise<EtatFormulaire> {
  const resultat = await finaliserInstallation(
    db(),
    texte(donnees, "jeton"),
    texte(donnees, "code"),
    Date.now(),
    await contexteRequete(),
  );
  if (!resultat.ok) return { erreur: resultat.erreur };
  return { codes: resultat.codesSecours };
}
