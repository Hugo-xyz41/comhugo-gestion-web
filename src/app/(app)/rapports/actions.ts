"use server";

import { revalidatePath } from "next/cache";
import type { EtatFormulaire } from "@/components/formulaire";
import { contexteRequete, exigerSession } from "@/lib/auth/requete";
import { db } from "@/lib/db";
import { envoyerResume, lancerRapport } from "@/lib/metier/rapport";
import { modifierReglagesRapport } from "@/lib/metier/reglages";
import type { Auteur } from "@/lib/metier/validation";

/** Actions des rapports quotidiens. Aucune n'écrit à un client. */

async function auteur(): Promise<Auteur> {
  const session = await exigerSession();
  return { userId: session.userId, contexte: await contexteRequete() };
}

function rafraichir() {
  revalidatePath("/rapports", "layout");
  revalidatePath("/");
}

/** Recalcule le rapport du jour (sans e-mail). */
export async function actionActualiserRapport(): Promise<EtatFormulaire> {
  const a = await auteur();
  const r = await lancerRapport(db(), { declenchement: "manuel", auteur: a });
  rafraichir();
  if (!r.lance) return { erreur: "Un calcul du rapport est déjà en cours, réessayez dans un instant.", tentative: Date.now() };
  return { message: `Rapport du jour actualisé : ${r.urgents} urgent${r.urgents > 1 ? "s" : ""}, ${r.aPrevoir} à prévoir.`, tentative: Date.now() };
}

/** Envoie le résumé d'un rapport à Hugo (adresse réglée dans Règles), jamais à un client. */
export async function actionEnvoyerResume(jour: string): Promise<EtatFormulaire> {
  const a = await auteur();
  const r = await envoyerResume(db(), jour, a);
  rafraichir();
  revalidatePath("/emails");
  if (!r.ok) return { erreur: r.erreur, tentative: Date.now() };
  return { message: "Résumé envoyé à votre adresse.", tentative: Date.now() };
}

export async function actionReglagesRapport(_: EtatFormulaire, donnees: FormData): Promise<EtatFormulaire> {
  const a = await auteur();
  const valeurs = {
    heure: String(donnees.get("heure") ?? "").slice(0, 10),
    email: String(donnees.get("email") ?? "").slice(0, 10),
    destinataire: String(donnees.get("destinataire") ?? "").slice(0, 300),
  };
  const r = await modifierReglagesRapport(db(), valeurs, a);
  if (!r.ok) return { erreur: r.erreur, champs: r.champs, valeurs, tentative: Date.now() };
  revalidatePath("/regles");
  rafraichir();
  return { message: r.modifies.length ? "Réglages du rapport enregistrés." : "Aucun changement.", tentative: Date.now() };
}
