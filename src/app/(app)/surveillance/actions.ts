"use server";

import { revalidatePath } from "next/cache";
import type { EtatFormulaire } from "@/components/formulaire";
import { contexteRequete, exigerSession } from "@/lib/auth/requete";
import { db } from "@/lib/db";
import { modifierReglagesSurveillance } from "@/lib/metier/reglages";
import { lancerAnalyseSecurite, lancerSurveillance, marquerSiteVerifie } from "@/lib/metier/surveillance";
import type { Auteur } from "@/lib/metier/validation";

/** Actions de la surveillance des sites. Aucune n'écrit à un client ; seules les alertes vont à Hugo. */

async function auteur(): Promise<Auteur> {
  const session = await exigerSession();
  return { userId: session.userId, contexte: await contexteRequete() };
}

function rafraichir() {
  revalidatePath("/surveillance");
  revalidatePath("/");
}

/** Vérifie maintenant que les sites répondent (tous, ou un seul). */
export async function actionVerifierDisponibilite(siteId: string | null): Promise<EtatFormulaire> {
  await auteur();
  const r = await lancerSurveillance(db(), { declenchement: "manuel", siteId: siteId ?? undefined });
  rafraichir();
  if (!r.lance) return { erreur: "Une vérification est déjà en cours, réessayez dans un instant.", tentative: Date.now() };
  const b = r.bilan;
  if (!b.sites) return { erreur: "Aucun site à vérifier (les adresses d'essai, comme exemple.com, sont ignorées).", tentative: Date.now() };
  return {
    message: `${b.sites} site${b.sites > 1 ? "s" : ""} vérifié${b.sites > 1 ? "s" : ""} : ${b.enLigne + b.lents} en ligne${b.lents ? ` (dont ${b.lents} lent${b.lents > 1 ? "s" : ""})` : ""}, ${b.horsLigne} hors ligne.`,
    tentative: Date.now(),
  };
}

/** Analyse maintenant la page d'accueil d'un site (signes de piratage). */
export async function actionAnalyserSite(siteId: string): Promise<EtatFormulaire> {
  await auteur();
  const r = await lancerAnalyseSecurite(db(), { declenchement: "manuel", siteId });
  rafraichir();
  if (!r.lance) return { erreur: "Une analyse est déjà en cours, réessayez dans un instant.", tentative: Date.now() };
  if (!r.bilan.sites) return { erreur: "Ce site ne peut pas être analysé (adresse d'essai ou archivée).", tentative: Date.now() };
  return { message: r.bilan.suspects ? "Analyse terminée : signe de piratage possible." : r.bilan.aVerifier ? "Analyse terminée : un point à vérifier." : "Analyse terminée : aucun signe de piratage détecté.", tentative: Date.now() };
}

/** Hugo a vérifié le site : faux signal, les signes actuels ne seront plus signalés. */
export async function actionMarquerVerifie(siteId: string): Promise<EtatFormulaire> {
  const a = await auteur();
  const r = await marquerSiteVerifie(db(), siteId, a);
  rafraichir();
  if (!r.ok) return { erreur: r.erreur, tentative: Date.now() };
  return { message: "Noté : ces signes ne seront plus signalés pour ce site.", tentative: Date.now() };
}

export async function actionReglagesSurveillance(_: EtatFormulaire, donnees: FormData): Promise<EtatFormulaire> {
  const a = await auteur();
  const valeurs = { alertes: String(donnees.get("alertes") ?? "").slice(0, 10) };
  const r = await modifierReglagesSurveillance(db(), valeurs, a);
  if (!r.ok) return { erreur: r.erreur, champs: r.champs, valeurs, tentative: Date.now() };
  revalidatePath("/regles");
  rafraichir();
  return { message: r.modifies.length ? "Réglage enregistré." : "Aucun changement.", tentative: Date.now() };
}
