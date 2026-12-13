"use server";

import { revalidatePath } from "next/cache";
import type { EtatFormulaire } from "@/components/formulaire";
import { contexteRequete, exigerSession } from "@/lib/auth/requete";
import { db } from "@/lib/db";
import { modifierReglagesSeo } from "@/lib/metier/reglages";
import { demanderAudit, demanderCampagne, enregistrerClePagespeed, retirerClePagespeed, traiterFile } from "@/lib/metier/seo";
import type { Auteur } from "@/lib/metier/validation";

/** Actions des audits SEO (étape 6). Aucune n'envoie d'e-mail. */

async function auteur(): Promise<Auteur> {
  const session = await exigerSession();
  return { userId: session.userId, contexte: await contexteRequete() };
}

/** Lance le traitement de la file en arrière-plan (sans attendre la fin : un audit dure une à deux minutes). */
function demarrer() {
  void traiterFile(db()).catch((erreur) => console.error("Audits SEO :", erreur));
}

function rafraichir(siteId?: string) {
  revalidatePath("/seo");
  if (siteId) revalidatePath(`/sites/${siteId}`);
}

export async function actionAuditer(siteId: string, _: EtatFormulaire): Promise<EtatFormulaire> {
  const a = await auteur();
  const r = await demanderAudit(db(), siteId, a);
  if (!r.ok) return { erreur: r.erreur, tentative: Date.now() };
  demarrer();
  rafraichir(siteId);
  return { message: "Audit lancé : il prend une à deux minutes. Rechargez la page pour voir le résultat.", tentative: Date.now() };
}

export async function actionCampagne(_: EtatFormulaire): Promise<EtatFormulaire> {
  const a = await auteur();
  const n = await demanderCampagne(db(), a);
  if (n === 0) return { message: "Tous les sites actifs sont déjà en attente ou en cours d'audit.", tentative: Date.now() };
  demarrer();
  rafraichir();
  return { message: `${n} site${n > 1 ? "s" : ""} ajouté${n > 1 ? "s" : ""} à la file : un audit après l'autre, une à deux minutes chacun.`, tentative: Date.now() };
}

export async function actionClePagespeed(_: EtatFormulaire, donnees: FormData): Promise<EtatFormulaire> {
  const a = await auteur();
  const r = await enregistrerClePagespeed(db(), String(donnees.get("cle") ?? "").slice(0, 200), a);
  if (!r.ok) return { erreur: r.erreur, champs: r.champs, tentative: Date.now() };
  rafraichir();
  return { message: "Clé enregistrée (chiffrée). Elle servira dès le prochain audit.", tentative: Date.now() };
}

export async function actionRetirerCle(_: EtatFormulaire): Promise<EtatFormulaire> {
  const a = await auteur();
  await retirerClePagespeed(db(), a);
  rafraichir();
  return { message: "Clé retirée.", tentative: Date.now() };
}

export async function actionReglagesSeo(_: EtatFormulaire, donnees: FormData): Promise<EtatFormulaire> {
  const a = await auteur();
  const valeurs = { campagne: String(donnees.get("campagne") ?? "") };
  const r = await modifierReglagesSeo(db(), valeurs, a);
  if (!r.ok) return { erreur: r.erreur, champs: r.champs, valeurs, tentative: Date.now() };
  revalidatePath("/regles");
  rafraichir();
  return { message: r.modifies.length ? "Réglage enregistré." : "Aucun changement.", tentative: Date.now() };
}
