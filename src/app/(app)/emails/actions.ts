"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { EtatFormulaire } from "@/components/formulaire";
import { contexteRequete, exigerSession } from "@/lib/auth/requete";
import { db } from "@/lib/db";
import {
  annulerBrouillon,
  confirmerVerification,
  contextePeriode,
  creerBrouillon,
  preparerEmailModele,
  enregistrerModele,
  envoyerEmail,
  envoyerEssai,
  modifierBrouillon,
  modifierReglagesSmtp,
  preparerEmailRappel,
  modifierSignature,
  renvoyerEmail,
  retablirSignature,
  TAILLE_MAX_HTML,
  TAILLE_MAX_SIGNATURE,
} from "@/lib/metier/emails";
import { estUuid, type Auteur } from "@/lib/metier/validation";

/**
 * Actions des e-mails. Seules « Envoyer », « Renvoyer » et « Envoyer un essai » font partir un message,
 * et seulement après la confirmation de Hugo (champ « confirmation » vérifié ici, côté serveur).
 */

async function auteur(): Promise<Auteur> {
  const session = await exigerSession();
  return { userId: session.userId, contexte: await contexteRequete() };
}

const lire = (donnees: FormData, champs: string[], max = 20_500) =>
  Object.fromEntries(champs.map((c) => [c, String(donnees.get(c) ?? "").slice(0, max)]));

function rafraichir(clientId?: string | null) {
  revalidatePath("/emails");
  revalidatePath("/prospection", "layout");
  revalidatePath("/rappels");
  revalidatePath("/");
  if (clientId) revalidatePath(`/clients/${clientId}`);
}

const confirme = (donnees: FormData) => donnees.get("confirmation") === "oui";

export async function actionCreerBrouillon(_: EtatFormulaire, donnees: FormData): Promise<EtatFormulaire> {
  const a = await auteur();
  const valeurs = lire(donnees, ["client", "destinataire", "objet", "message"]);
  const prospect = String(donnees.get("prospect") ?? "");
  // Contrat d'où vient l'e-mail (fiche du site) : rattaché seulement s'il appartient bien au client choisi.
  const periode = String(donnees.get("periode") ?? "");
  const contexte = estUuid(periode) && valeurs.client ? await contextePeriode(db(), periode) : null;
  const periodeId = contexte && contexte.ligne.client_id === valeurs.client ? periode : null;
  const resultat = await creerBrouillon(db(), valeurs, a, { prospectId: estUuid(prospect) ? prospect : null, periodeId });
  if (!resultat.ok) return { erreur: resultat.erreur, champs: resultat.champs, valeurs, tentative: Date.now() };
  rafraichir(valeurs.client);
  if (estUuid(prospect)) revalidatePath(`/prospection/${prospect}`);
  if (periodeId) revalidatePath("/sites/[id]", "page");
  redirect(`/emails/${resultat.id}`);
}

/** Brouillon d'un modèle (texte ou HTML) pour un contrat, depuis « Envoyer » de la page des modèles. Rien n'est envoyé. */
export async function actionPreparerModele(modeleId: string, periodeId: string, _: EtatFormulaire): Promise<EtatFormulaire> {
  const a = await auteur();
  const resultat = await preparerEmailModele(db(), periodeId, modeleId, a);
  if (!resultat.ok) return { erreur: resultat.erreur, tentative: Date.now() };
  rafraichir();
  revalidatePath("/sites/[id]", "page");
  redirect(`/emails/${resultat.id}`);
}

export async function actionModifierBrouillon(id: string, _: EtatFormulaire, donnees: FormData): Promise<EtatFormulaire> {
  const a = await auteur();
  const valeurs = lire(donnees, ["destinataire", "objet", "message"]);
  const resultat = await modifierBrouillon(db(), id, valeurs, a);
  if (!resultat.ok) return { erreur: resultat.erreur, champs: resultat.champs, valeurs, tentative: Date.now() };
  rafraichir();
  redirect(`/emails/${id}`);
}

export async function actionEnvoyer(id: string, clientId: string | null, _: EtatFormulaire, donnees: FormData): Promise<EtatFormulaire> {
  const a = await auteur();
  if (!confirme(donnees)) return { erreur: "Confirmez l'envoi.", tentative: Date.now() };
  const resultat = await envoyerEmail(db(), id, a);
  rafraichir(clientId);
  if (!resultat.ok) return { erreur: resultat.erreur, tentative: Date.now() };
  return { message: "E-mail envoyé.", tentative: Date.now() };
}

export async function actionRenvoyer(id: string, clientId: string | null, _: EtatFormulaire, donnees: FormData): Promise<EtatFormulaire> {
  const a = await auteur();
  const valeurs = lire(donnees, ["destinataire"], 300);
  if (!confirme(donnees)) return { erreur: "Confirmez le renvoi.", valeurs, tentative: Date.now() };
  const resultat = await renvoyerEmail(db(), id, valeurs, a);
  rafraichir(clientId);
  if (!resultat.ok) return { erreur: resultat.erreur, champs: resultat.champs, valeurs, tentative: Date.now() };
  redirect(`/emails/${resultat.id}`);
}

export async function actionAnnuler(id: string, clientId: string | null): Promise<EtatFormulaire> {
  const a = await auteur();
  const resultat = await annulerBrouillon(db(), id, a);
  rafraichir(clientId);
  if (!resultat.ok) return { erreur: resultat.erreur };
  redirect("/emails");
}

export async function actionVerification(id: string, clientId: string | null, _: EtatFormulaire, donnees: FormData): Promise<EtatFormulaire> {
  const a = await auteur();
  const choix = donnees.get("parti");
  if (choix !== "oui" && choix !== "non") return { erreur: "Choix invalide.", tentative: Date.now() };
  const resultat = await confirmerVerification(db(), id, choix === "oui", a);
  rafraichir(clientId);
  if (!resultat.ok) return { erreur: resultat.erreur, tentative: Date.now() };
  return { tentative: Date.now() };
}

export async function actionPreparerRappel(rappelId: string, _: EtatFormulaire, donnees: FormData): Promise<EtatFormulaire> {
  const a = await auteur();
  const modele = String(donnees.get("modele") ?? "");
  const resultat = await preparerEmailRappel(db(), rappelId, a, estUuid(modele) ? modele : null);
  if (!resultat.ok) return { erreur: resultat.erreur, tentative: Date.now() };
  rafraichir();
  redirect(`/emails/${resultat.id}`);
}

export async function actionReglagesSmtp(_: EtatFormulaire, donnees: FormData): Promise<EtatFormulaire> {
  const a = await auteur();
  const champs = ["hote", "port", "chiffrement", "utilisateur", "nom_expediteur", "email_expediteur", "repondre_a", "copie_cachee"];
  const valeurs = lire(donnees, champs, 2100);
  // Le mot de passe n'est jamais renvoyé au navigateur, même après une erreur.
  const resultat = await modifierReglagesSmtp(db(), { ...valeurs, mot_de_passe: String(donnees.get("mot_de_passe") ?? "").slice(0, 500) }, a);
  if (!resultat.ok) return { erreur: resultat.erreur, champs: resultat.champs, valeurs, tentative: Date.now() };
  revalidatePath("/emails/reglages");
  return { message: "Réglages enregistrés. Envoyez-vous un essai pour les vérifier.", tentative: Date.now() };
}

export async function actionEssai(_: EtatFormulaire, donnees: FormData): Promise<EtatFormulaire> {
  const a = await auteur();
  if (!confirme(donnees)) return { erreur: "Confirmez l'envoi de l'essai.", tentative: Date.now() };
  const resultat = await envoyerEssai(db(), a);
  revalidatePath("/emails/reglages");
  if (!resultat.ok) return { erreur: resultat.erreur, tentative: Date.now() };
  return { message: "Essai envoyé : vérifiez votre boîte de réception.", tentative: Date.now() };
}

export async function actionSignature(_: EtatFormulaire, donnees: FormData): Promise<EtatFormulaire> {
  const a = await auteur();
  const valeurs = lire(donnees, ["signature"], TAILLE_MAX_SIGNATURE + 1);
  const resultat = await modifierSignature(db(), valeurs, a);
  if (!resultat.ok) return { erreur: resultat.erreur, champs: resultat.champs, valeurs, tentative: Date.now() };
  revalidatePath("/emails/modeles");
  return { message: "Signature enregistrée : elle s'applique aux prochains e-mails et aux brouillons pas encore envoyés.", tentative: Date.now() };
}

export async function actionRetablirSignature(_: EtatFormulaire, donnees: FormData): Promise<EtatFormulaire> {
  const a = await auteur();
  if (!confirme(donnees)) return { erreur: "Confirmez le retour à la signature d'origine.", tentative: Date.now() };
  await retablirSignature(db(), a);
  revalidatePath("/emails/modeles");
  return { message: "Signature d'origine rétablie.", tentative: Date.now() };
}

export async function actionModele(id: string | null, _: EtatFormulaire, donnees: FormData): Promise<EtatFormulaire> {
  const a = await auteur();
  const valeurs = lire(donnees, ["nom", "format", "type_prestation", "objet", "corps"], TAILLE_MAX_HTML + 1);
  const resultat = await enregistrerModele(db(), id, valeurs, a);
  if (!resultat.ok) return { erreur: resultat.erreur, champs: resultat.champs, valeurs, tentative: Date.now() };
  revalidatePath("/emails/modeles");
  redirect("/emails/modeles");
}

/** Recherche instantanée de la page « E-mails automatiques » (sans recharger la page). */
export async function actionSuiviEnvoisAuto(recherche: string) {
  await exigerSession();
  const { suiviEnvoisAuto } = await import("@/lib/metier/relances-auto");
  return suiviEnvoisAuto(db(), String(recherche ?? "").slice(0, 100));
}
