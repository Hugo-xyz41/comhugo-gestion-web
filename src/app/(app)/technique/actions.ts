"use server";

import { revalidatePath } from "next/cache";
import type { EtatFormulaire } from "@/components/formulaire";
import { contexteRequete, exigerSession } from "@/lib/auth/requete";
import { db } from "@/lib/db";
import { enregistrerCleWordfence, retirerCleWordfence } from "@/lib/metier/technique";
import type { Auteur } from "@/lib/metier/validation";

async function auteur(): Promise<Auteur> {
  const session = await exigerSession();
  return { userId: session.userId, contexte: await contexteRequete() };
}

/** Clé Wordfence (failles connues des extensions) : chiffrée, jamais réaffichée. */
export async function actionCleWordfence(_: EtatFormulaire, donnees: FormData): Promise<EtatFormulaire> {
  const a = await auteur();
  const r = await enregistrerCleWordfence(db(), String(donnees.get("cle") ?? "").slice(0, 300), a);
  if (!r.ok) return { erreur: r.erreur, champs: r.champs, tentative: Date.now() };
  revalidatePath("/technique");
  return { message: "Clé enregistrée (chiffrée). Les failles connues seront relevées au prochain contrôle de nuit.", tentative: Date.now() };
}

export async function actionRetirerCleWordfence(_: EtatFormulaire): Promise<EtatFormulaire> {
  const a = await auteur();
  await retirerCleWordfence(db(), a);
  revalidatePath("/technique");
  return { message: "Clé retirée : plus aucun relevé des failles.", tentative: Date.now() };
}
