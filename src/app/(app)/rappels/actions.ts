"use server";

import { revalidatePath } from "next/cache";
import type { EtatFormulaire } from "@/components/formulaire";
import { contexteRequete, exigerSession } from "@/lib/auth/requete";
import { db } from "@/lib/db";
import { lancerCalcul, traiterRappel } from "@/lib/metier/rappels";

/** Actions de la page « Rappels ». Aucune n'envoie d'e-mail. */

export async function actionTraiterRappel(id: string, _: EtatFormulaire, donnees: FormData): Promise<EtatFormulaire> {
  const session = await exigerSession();
  const note = String(donnees.get("note") ?? "").slice(0, 500);
  const resultat = await traiterRappel(db(), id, donnees.get("decision"), note, { userId: session.userId, contexte: await contexteRequete() });
  if (!resultat.ok) return { erreur: resultat.erreur, valeurs: { note }, tentative: Date.now() };
  revalidatePath("/rappels");
  revalidatePath("/");
  return { tentative: Date.now() };
}

export async function actionLancerCalcul(): Promise<EtatFormulaire> {
  await exigerSession();
  const resultat = await lancerCalcul(db(), { declenchement: "manuel" });
  revalidatePath("/rappels");
  revalidatePath("/regles");
  revalidatePath("/");
  if (!resultat.lance) return { erreur: "Un calcul est déjà en cours, réessayez dans un instant.", tentative: Date.now() };
  const { crees } = resultat.bilan;
  return { message: crees ? `${crees} nouveau${crees > 1 ? "x" : ""} rappel${crees > 1 ? "s" : ""}.` : "Aucun nouveau rappel.", tentative: Date.now() };
}
