"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { EtatFormulaire } from "@/components/formulaire";
import { contexteRequete, exigerSession } from "@/lib/auth/requete";
import { db } from "@/lib/db";
import { creerDevis, lireDevis, modifierDevis } from "@/lib/metier/devis";
import { modifierFormule } from "@/lib/metier/formules";
import {
  archiverPrestation,
  changerEtape,
  creerPrestation,
  lirePeriode,
  modifierPeriode,
  modifierPrestation,
  renouveler,
  restaurerPrestation,
  lirePrestation,
} from "@/lib/metier/prestations";
import type { Auteur, ResultatMetier } from "@/lib/metier/validation";

/** Actions des prestations, périodes, devis et formules. Chacune vérifie d'abord la session. */

const CHAMPS_PRESTATION = ["type", "intitule", "formule", "description", "debut_contrat", "statut", "notes"];
const CHAMPS_PERIODE = ["debut", "echeance", "limite_devis", "ht", "tva", "notes_periode"];
const CHAMPS_DEVIS = ["numero", "ht", "envoye_le", "signe_le", "notes"];
const CHAMPS_FORMULE = ["description", "prix", "inclus", "conditions", "resume"];

async function auteur(): Promise<Auteur> {
  const session = await exigerSession();
  return { userId: session.userId, contexte: await contexteRequete() };
}

function lire(donnees: FormData, champs: string[]): Record<string, string> {
  return Object.fromEntries(
    champs.map((champ) => {
      const valeur = donnees.get(champ);
      return [champ, typeof valeur === "string" ? valeur.slice(0, 12000) : ""];
    }),
  );
}

function fichier(donnees: FormData, champ: string): File | null {
  const valeur = donnees.get(champ);
  return valeur instanceof File && valeur.size > 0 ? valeur : null;
}

function etatErreur(resultat: ResultatMetier & { ok: false }, valeurs: Record<string, string>): EtatFormulaire {
  return { erreur: resultat.erreur, champs: resultat.champs, valeurs, tentative: Date.now() };
}

function rafraichir(prestationId: string) {
  revalidatePath(`/prestations/${prestationId}`);
  revalidatePath("/sites/[id]", "page");
  revalidatePath("/clients/[id]", "page");
  revalidatePath("/calendrier");
  revalidatePath("/prestations");
}

/** Après l'enregistrement : fiche du site si l'on en vient (champ caché « retour »), sinon la prestation. */
async function apres(donnees: FormData, prestationId: string, ancre = ""): Promise<never> {
  if (donnees.get("retour") === "site") {
    const p = await lirePrestation(db(), prestationId);
    if (p) redirect(`/sites/${p.siteId}#maintenance`);
  }
  redirect(`/prestations/${prestationId}${ancre}`);
}

export async function actionCreerPrestation(siteId: string, _: EtatFormulaire, donnees: FormData): Promise<EtatFormulaire> {
  const a = await auteur();
  const valeurs = lire(donnees, [...CHAMPS_PRESTATION, ...CHAMPS_PERIODE, "etape"]);
  const resultat = await creerPrestation(db(), siteId, valeurs, a);
  if (!resultat.ok) return etatErreur(resultat, valeurs);
  rafraichir(resultat.id);
  return apres(donnees, resultat.id);
}

export async function actionModifierPrestation(id: string, _: EtatFormulaire, donnees: FormData): Promise<EtatFormulaire> {
  const a = await auteur();
  const valeurs = lire(donnees, CHAMPS_PRESTATION);
  const resultat = await modifierPrestation(db(), id, valeurs, a);
  if (!resultat.ok) return etatErreur(resultat, valeurs);
  rafraichir(id);
  return apres(donnees, id);
}

export async function actionArchivagePrestation(id: string, archiver: boolean): Promise<EtatFormulaire> {
  const a = await auteur();
  const resultat = archiver ? await archiverPrestation(db(), id, a) : await restaurerPrestation(db(), id, a);
  if (!resultat.ok) return { erreur: resultat.erreur, tentative: Date.now() };
  rafraichir(id);
  return {};
}

export async function actionModifierPeriode(
  prestationId: string,
  periodeId: string,
  _: EtatFormulaire,
  donnees: FormData,
): Promise<EtatFormulaire> {
  const a = await auteur();
  const valeurs = lire(donnees, CHAMPS_PERIODE);
  const periode = await lirePeriode(db(), periodeId);
  if (periode?.prestationId !== prestationId) return { erreur: "Période introuvable.", tentative: Date.now() };
  const resultat = await modifierPeriode(db(), periodeId, valeurs, a);
  if (!resultat.ok) return etatErreur(resultat, valeurs);
  rafraichir(prestationId);
  return apres(donnees, prestationId, "#periodes");
}

export async function actionChangerEtape(
  prestationId: string,
  periodeId: string,
  _: EtatFormulaire,
  donnees: FormData,
): Promise<EtatFormulaire> {
  const a = await auteur();
  const etape = String(donnees.get("etape") ?? "");
  const periode = await lirePeriode(db(), periodeId);
  if (periode?.prestationId !== prestationId) return { erreur: "Période introuvable.", tentative: Date.now() };
  const resultat = await changerEtape(db(), periodeId, etape, a);
  if (!resultat.ok) return { erreur: resultat.erreur, valeurs: { etape }, tentative: Date.now() };
  rafraichir(prestationId);
  return { tentative: Date.now() };
}

export async function actionRenouveler(prestationId: string, _: EtatFormulaire, donnees: FormData): Promise<EtatFormulaire> {
  const a = await auteur();
  const valeurs = lire(donnees, CHAMPS_PERIODE);
  const resultat = await renouveler(db(), prestationId, valeurs, a);
  if (!resultat.ok) return etatErreur(resultat, valeurs);
  rafraichir(prestationId);
  return apres(donnees, prestationId, "#periodes");
}

export async function actionCreerDevis(
  prestationId: string,
  periodeId: string,
  _: EtatFormulaire,
  donnees: FormData,
): Promise<EtatFormulaire> {
  const a = await auteur();
  const valeurs = lire(donnees, CHAMPS_DEVIS);
  const periode = await lirePeriode(db(), periodeId);
  if (periode?.prestationId !== prestationId) return { erreur: "Période introuvable.", tentative: Date.now() };
  const resultat = await creerDevis(db(), periodeId, valeurs, fichier(donnees, "piece"), a);
  if (!resultat.ok) return etatErreur(resultat, valeurs);
  rafraichir(prestationId);
  return apres(donnees, prestationId, "#devis");
}

export async function actionModifierDevis(
  prestationId: string,
  devisId: string,
  _: EtatFormulaire,
  donnees: FormData,
): Promise<EtatFormulaire> {
  const a = await auteur();
  const valeurs = lire(donnees, CHAMPS_DEVIS);
  const devis = await lireDevis(db(), devisId);
  const periode = devis && (await lirePeriode(db(), devis.periodeId));
  if (periode?.prestationId !== prestationId) return { erreur: "Devis introuvable.", tentative: Date.now() };
  const resultat = await modifierDevis(db(), devisId, valeurs, fichier(donnees, "piece"), a);
  if (!resultat.ok) return etatErreur(resultat, valeurs);
  rafraichir(prestationId);
  return apres(donnees, prestationId, "#devis");
}

export async function actionModifierFormule(id: string, _: EtatFormulaire, donnees: FormData): Promise<EtatFormulaire> {
  const a = await auteur();
  const valeurs = lire(donnees, CHAMPS_FORMULE);
  const resultat = await modifierFormule(db(), id, valeurs, a);
  if (!resultat.ok) return etatErreur(resultat, valeurs);
  revalidatePath("/formules");
  redirect("/formules");
}
