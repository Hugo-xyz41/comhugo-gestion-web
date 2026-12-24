"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { EtatFormulaire } from "@/components/formulaire";
import { contexteRequete, exigerSession } from "@/lib/auth/requete";
import { db } from "@/lib/db";
import { enregistrerLogo, noterEssaiFavicon, POIDS_MAX_LOGO, supprimerLogo } from "@/lib/metier/logos";
import { lireSite } from "@/lib/metier/sites";
import { chercherFavicon } from "@/lib/sites/favicon";
import { adresseEssai } from "@/lib/surveillance/lecture";
import { CHAMPS_HEBERGEMENT, modifierHebergement } from "@/lib/metier/hebergement";
import { analyserObservatoryManuel } from "@/lib/metier/observatory";
import { enregistrerMiseAJour, miseAJourAvecEmail } from "@/lib/metier/mises-a-jour";
import { noterArchive } from "@/lib/metier/archives-site";
import { modifierBurst } from "@/lib/metier/burst";
import type { LieuArchive, RapportsBurst } from "@/lib/metier/libelles";
import { cocherRelance } from "@/lib/metier/fil-contrat";
import { modifierReglagesTechnique } from "@/lib/metier/reglages";
import {
  apercuSante,
  appliquerSante,
  CHAMPS_FICHE,
  enregistrerExtension,
  lancerControles,
  marquerVerifiee,
  modifierProfil,
  supprimerExtension,
  viderSante,
  type Apercu,
} from "@/lib/metier/technique";
import { TAILLE_MAX_SANTE } from "@/lib/technique/sante-site";
import { estUuid, type Auteur } from "@/lib/metier/validation";

/** Actions de la fiche technique des sites (étape 5). Aucune n'envoie d'e-mail. */

async function auteur(): Promise<Auteur> {
  const session = await exigerSession();
  return { userId: session.userId, contexte: await contexteRequete() };
}

const lire = (donnees: FormData, champs: string[], max = 6000) =>
  Object.fromEntries(champs.map((c) => [c, String(donnees.get(c) ?? "").slice(0, max)]));

function rafraichir(siteId: string) {
  revalidatePath(`/sites/${siteId}`);
  revalidatePath("/technique");
  revalidatePath("/sites");
  revalidatePath("/");
}

export async function actionProfil(siteId: string, _: EtatFormulaire, donnees: FormData): Promise<EtatFormulaire> {
  const a = await auteur();
  const valeurs = lire(donnees, [...CHAMPS_FICHE, "verifiee"]);
  const resultat = await modifierProfil(db(), siteId, valeurs, a);
  if (!resultat.ok) return { erreur: resultat.erreur, champs: resultat.champs, valeurs, tentative: Date.now() };
  rafraichir(siteId);
  redirect(`/sites/${siteId}`);
}

/** Carte « Hébergement et nom de domaine » : fournisseurs, titulaires, serveur et lune o2switch. */
export async function actionHebergement(siteId: string, _: EtatFormulaire, donnees: FormData): Promise<EtatFormulaire> {
  const a = await auteur();
  const valeurs = lire(donnees, CHAMPS_HEBERGEMENT, 200);
  const resultat = await modifierHebergement(db(), siteId, valeurs, a);
  if (!resultat.ok) return { erreur: resultat.erreur, champs: resultat.champs, valeurs, tentative: Date.now() };
  rafraichir(siteId);
  return { message: "Hébergement et nom de domaine enregistrés.", tentative: Date.now() };
}

/** Haut de la fiche : fréquence des rapports Burst et client en copie. N'envoie rien. */
export async function actionBurst(siteId: string, v: RapportsBurst): Promise<{ erreur?: string }> {
  const a = await auteur();
  const resultat = await modifierBurst(db(), siteId, { frequence: v?.frequence ?? null, copieClient: v?.copieClient ?? null }, a);
  if (!resultat.ok) return { erreur: resultat.erreur };
  revalidatePath(`/sites/${siteId}`);
  return {};
}

/** Haut de la fiche : date de la dernière archive (serveur ou ordinateur), null pour l'effacer. */
export async function actionArchive(siteId: string, lieu: LieuArchive, date: string | null): Promise<{ erreur?: string }> {
  const a = await auteur();
  const resultat = await noterArchive(db(), siteId, lieu, date, a);
  if (!resultat.ok) return { erreur: resultat.erreur };
  revalidatePath("/sites/[id]", "page");
  return {};
}

/** « Analyser maintenant » : note de sécurité Mozilla Observatory (environ 10 à 30 secondes). */
export async function actionObservatory(siteId: string, _: EtatFormulaire): Promise<EtatFormulaire> {
  const a = await auteur();
  const r = await analyserObservatoryManuel(db(), siteId, a);
  rafraichir(siteId);
  if (!r.ok) return { erreur: r.erreur, tentative: Date.now() };
  return { message: `Analyse terminée : note ${r.note}.`, tentative: Date.now() };
}

export async function actionVerifiee(siteId: string, _: EtatFormulaire): Promise<EtatFormulaire> {
  const a = await auteur();
  const resultat = await marquerVerifiee(db(), siteId, a);
  if (!resultat.ok) return { erreur: resultat.erreur, tentative: Date.now() };
  rafraichir(siteId);
  return { message: "Fiche marquée vérifiée aujourd'hui.", tentative: Date.now() };
}

export type EtatSante = EtatFormulaire & { apercu?: Apercu; texte?: string };

/** « Santé du site » : 1er envoi = aperçu des changements ; « Appliquer » = enregistrement. */
export async function actionSante(siteId: string, _: EtatSante, donnees: FormData): Promise<EtatSante> {
  const a = await auteur();
  const texte = String(donnees.get("sante") ?? "").slice(0, TAILLE_MAX_SANTE);
  if (donnees.get("etape") === "appliquer") {
    const resultat = await appliquerSante(db(), siteId, texte, a, { autreSiteConfirme: donnees.get("autre_site") === "oui" });
    if (!resultat.ok) return { erreur: resultat.erreur, tentative: Date.now() };
    rafraichir(siteId);
    const { ajoutees, modifiees, retirees, champs } = resultat.apercu;
    return {
      message: `Fiche mise à jour : ${champs.length} information(s), ${ajoutees.length} extension(s) ajoutée(s), ${modifiees.length} mise(s) à jour, ${retirees.length} retirée(s).`,
      tentative: Date.now(),
    };
  }
  const resultat = await apercuSante(db(), siteId, texte);
  if (!resultat.ok) return { erreur: resultat.erreur, texte, tentative: Date.now() };
  return { apercu: resultat.apercu, texte, tentative: Date.now() };
}

/** Vide les extensions (et, si coché, les infos relevées par la « Santé du site »). Confirmation obligatoire. */
export async function actionViderExtensions(siteId: string, _: EtatFormulaire, donnees: FormData): Promise<EtatFormulaire> {
  const a = await auteur();
  if (donnees.get("confirmation") !== "oui") return { erreur: "Confirmez pour vider.", tentative: Date.now() };
  const infos = donnees.get("infos") === "oui";
  const resultat = await viderSante(db(), siteId, { infos }, a);
  if (!resultat.ok) return { erreur: resultat.erreur, tentative: Date.now() };
  rafraichir(siteId);
  return {
    message: `${resultat.extensions} extension(s) retirée(s)${infos ? ", et les infos WordPress, thème, PHP et serveur effacées" : ""}. Vous pouvez maintenant coller la bonne « Santé du site ».`,
    tentative: Date.now(),
  };
}

export async function actionExtension(siteId: string, id: string | null, _: EtatFormulaire, donnees: FormData): Promise<EtatFormulaire> {
  const a = await auteur();
  const valeurs = lire(donnees, ["nom", "version", "active", "verifiee_le", "commentaires", "identifiant"]);
  const resultat = await enregistrerExtension(db(), siteId, id, valeurs, a);
  if (!resultat.ok) return { erreur: resultat.erreur, champs: resultat.champs, valeurs, tentative: Date.now() };
  rafraichir(siteId);
  redirect(`/sites/${siteId}#extensions`);
}

export async function actionSupprimerExtension(siteId: string, id: string, _: EtatFormulaire, donnees: FormData): Promise<EtatFormulaire> {
  const a = await auteur();
  if (donnees.get("confirmation") !== "oui") return { erreur: "Confirmez le retrait.", tentative: Date.now() };
  const resultat = await supprimerExtension(db(), siteId, id, a);
  if (!resultat.ok) return { erreur: resultat.erreur, tentative: Date.now() };
  rafraichir(siteId);
  redirect(`/sites/${siteId}#extensions`);
}

/** « Contrôler maintenant » : versions officielles, extensions et certificat de ce site seulement. */
export async function actionControler(siteId: string, _: EtatFormulaire): Promise<EtatFormulaire> {
  await auteur();
  if (!estUuid(siteId)) return { erreur: "Site introuvable.", tentative: Date.now() };
  const r = await lancerControles(db(), { declenchement: "manuel", siteId });
  if (!r.lance) return { erreur: r.raison === "contrôle déjà en cours" ? "Un contrôle est déjà en cours : réessayez dans une minute." : "Contrôle impossible.", tentative: Date.now() };
  rafraichir(siteId);
  const sources = r.bilan.references ? "" : " Certaines sources publiques n'ont pas répondu : les valeurs précédentes sont conservées.";
  return { message: `Contrôle terminé.${sources}`, tentative: Date.now() };
}

export async function actionReglagesTechnique(_: EtatFormulaire, donnees: FormData): Promise<EtatFormulaire> {
  const a = await auteur();
  const valeurs = lire(donnees, ["reverification"]);
  const resultat = await modifierReglagesTechnique(db(), valeurs, a);
  if (!resultat.ok) return { erreur: resultat.erreur, champs: resultat.champs, valeurs, tentative: Date.now() };
  revalidatePath("/regles");
  revalidatePath("/technique");
  revalidatePath("/");
  return { message: resultat.modifies.length ? "Délai enregistré." : "Aucun changement.", tentative: Date.now() };
}

// ── Logo ────────────────────────────────────────────────────────────────────

export async function actionLogo(siteId: string, donnees: FormData): Promise<{ erreur?: string; message?: string }> {
  const a = await auteur();
  const fichier = donnees.get("logo");
  if (!(fichier instanceof Blob) || fichier.size > POIDS_MAX_LOGO) return { erreur: "Image non reconnue ou trop lourde." };
  const resultat = await enregistrerLogo(db(), siteId, Buffer.from(await fichier.arrayBuffer()), a);
  if (!resultat.ok) return { erreur: resultat.erreur };
  rafraichir(siteId);
  revalidatePath("/calendrier/fiches");
  return { message: "Logo enregistré." };
}

/**
 * Favicon du site (vignette automatique ou bouton « Récupérer le favicon ») : renvoyé tel quel au navigateur,
 * qui l'ajuste en carré de 256 pixels puis l'enregistre comme un logo choisi à la main (actionLogo).
 */
export async function actionChercherFavicon(siteId: string): Promise<{ image?: string; source?: string; erreur?: string }> {
  await auteur();
  const site = await lireSite(db(), siteId);
  if (!site) return { erreur: "Site introuvable." };
  // Essai noté d'abord : une adresse d'essai n'est pas redemandée à chaque affichage.
  await noterEssaiFavicon(db(), siteId);
  if (adresseEssai(site.url)) return { erreur: "Adresse d'essai : aucun favicon à récupérer." };
  const r = await chercherFavicon(site.url);
  if (!r.ok) return { erreur: r.erreur };
  return { image: `data:${r.type};base64,${r.image.toString("base64")}`, source: r.source };
}

export async function actionRetirerLogo(siteId: string): Promise<{ erreur?: string; message?: string }> {
  const a = await auteur();
  const resultat = await supprimerLogo(db(), siteId, a);
  if (!resultat.ok) return { erreur: resultat.erreur };
  rafraichir(siteId);
  revalidatePath("/calendrier/fiches");
  return { message: "Logo retiré." };
}

/** Bouton du haut de la fiche (confirmé par Hugo) : mise à jour notée aujourd'hui + e-mail HTML au client, Hugo en copie. */
export async function actionMiseAJourAvecEmail(siteId: string, autres: string[] = []): Promise<{ erreur?: string; message?: string; emailId?: string }> {
  const a = await auteur();
  const resultat = await miseAJourAvecEmail(db(), siteId, a, { autres: Array.isArray(autres) ? autres.slice(0, 20).map(String) : [] });
  if (!resultat.ok) {
    rafraichir(siteId);
    return { erreur: resultat.erreur };
  }
  rafraichir(siteId);
  revalidatePath("/emails");
  revalidatePath("/tournee");
  const copie = resultat.copie ? `, vous en copie (${resultat.copie})` : "";
  return resultat.envoye
    ? { message: `Site noté entièrement à jour aujourd'hui. E-mail envoyé à ${[resultat.destinataire, ...resultat.autres].join(", ")}${copie}.`, emailId: resultat.emailId }
    : { erreur: `Site noté entièrement à jour aujourd'hui, mais l'e-mail n'est pas parti : ${resultat.erreurEnvoi}. Il vous attend dans E-mails.`, emailId: resultat.emailId };
}

/** Tournée : noter la mise à jour d'aujourd'hui sans e-mail (client sans adresse e-mail). */
export async function actionMiseAJourSansEmail(siteId: string): Promise<{ erreur?: string; message?: string }> {
  const a = await auteur();
  const resultat = await enregistrerMiseAJour(db(), siteId, { confirme: "oui", date: "", note: "" }, a);
  if (!resultat.ok) return { erreur: resultat.erreur };
  rafraichir(siteId);
  revalidatePath("/tournee");
  return { message: "Mise à jour notée aujourd'hui (aucun e-mail envoyé)." };
}

/** « Site entièrement mis à jour » : date (aujourd'hui par défaut) et note facultative. Aucun e-mail. */
export async function actionMiseAJour(siteId: string, _: EtatFormulaire, donnees: FormData): Promise<EtatFormulaire> {
  const a = await auteur();
  const valeurs = lire(donnees, ["confirme", "date", "note"], 2100);
  const resultat = await enregistrerMiseAJour(db(), siteId, valeurs, a);
  if (!resultat.ok) return { erreur: resultat.erreur, champs: resultat.champs, valeurs, tentative: Date.now() };
  rafraichir(siteId);
  return { message: `Site noté entièrement à jour ${/^\d{4}-\d{2}-\d{2}$/.test(valeurs.date) ? `le ${valeurs.date.split("-").reverse().join("/")}` : "aujourd'hui"}.`, tentative: Date.now() };
}

/** Coche ou décoche une relance manuelle conseillée, depuis le fil du contrat (fiche du site). N'envoie rien. */
export async function actionCocherRelance(siteId: string, periodeId: string, delai: number, fait: boolean): Promise<{ erreur?: string }> {
  const a = await auteur();
  const resultat = await cocherRelance(db(), periodeId, delai, fait, a);
  if (!resultat.ok) return { erreur: resultat.erreur };
  revalidatePath(`/sites/${siteId}`);
  revalidatePath("/rappels");
  revalidatePath("/");
  return {};
}
