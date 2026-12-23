import { randomUUID } from "node:crypto";
import { z } from "zod";
import { journaliser } from "@/lib/auth/commun";
import { executer, lignes, type Requetable } from "@/lib/db";
import { aujourdhuiParis, joursEntre } from "./dates";
import { adressesClient, CODE_MODELE_MAJ, creerBrouillon, envoyerEmail, listerModeles, remplirModele, type OptionsEnvoi } from "./emails";
import { adresseHugo } from "./messages-hugo";
import { sitePrincipal } from "./reseau";
import { analyser, dateValide, echec, estUuid, texteLibre, type Auteur, type ResultatMetier } from "./validation";

/**
 * Réseau multisite : WordPress, thèmes et extensions sont communs, donc une mise à jour se note une seule fois, sur le site
 * principal, et vaut pour tous les sites du réseau (un seul e-mail au client).
 *
 * Mises à jour complètes d'un site, cochées à la main par Hugo (« Site entièrement mis à jour »).
 * Chaque mise à jour est conservée (date et note) : la fiche du site affiche la dernière et l'historique.
 */

export type MiseAJour = { id: string; faiteLe: string; note: string | null; enregistreeLe: Date };

const schema = (aujourdhui: string) =>
  z.object({
    confirme: z.literal("oui", { errorMap: () => ({ message: "Cochez « Site entièrement mis à jour » pour enregistrer." }) }),
    date: z
      .string()
      .trim()
      .refine((v) => v === "" || dateValide(v), "Date invalide.")
      .refine((v) => v === "" || v <= aujourdhui, "La date ne peut pas être dans le futur.")
      .refine((v) => v === "" || v >= "2000-01-01", "Date invalide.")
      .transform((v) => v || aujourdhui),
    note: texteLibre(2000),
  });

export async function enregistrerMiseAJour(
  base: Requetable,
  siteDemande: string,
  donnees: Record<string, unknown>,
  auteur: Auteur,
  aujourdhui = aujourdhuiParis(),
): Promise<ResultatMetier<{ id: string }>> {
  if (!estUuid(siteDemande)) return echec("Site introuvable.");
  const siteId = await sitePrincipal(base, siteDemande);
  const [site] = await lignes<{ name: string; client_id: string; archived_at: Date | null }>(base, "SELECT name, client_id, archived_at FROM sites WHERE id = ?", [siteId]);
  if (!site) return echec("Site introuvable.");
  if (site.archived_at) return echec("Ce site est archivé.");
  const analyse = analyser(schema(aujourdhui), donnees);
  if (!analyse.ok) return analyse;
  const v = analyse.valeurs;
  const id = randomUUID();
  await executer(base, "INSERT INTO site_updates (id, site_id, done_on, note, created_by, created_at) VALUES (?, ?, ?, ?, ?, UTC_TIMESTAMP(3))", [
    id, siteId, v.date, v.note, auteur.userId,
  ]);
  await journaliser(base, { ...auteur, action: "site_mis_a_jour", entite: { type: "site", id: siteId }, details: { libelle: `${site.name} entièrement mis à jour le ${v.date}`, client_id: site.client_id, date: v.date } });
  return { ok: true, id };
}

export async function listerMisesAJour(base: Requetable, siteId: string, limite = 20): Promise<MiseAJour[]> {
  if (!estUuid(siteId)) return [];
  const resultat = await lignes<{ id: string; done_on: string; note: string | null; created_at: Date }>(
    base,
    `SELECT id, DATE_FORMAT(done_on, '%Y-%m-%d') AS done_on, note, created_at FROM site_updates
      WHERE site_id = ? OR site_id = (SELECT network_id FROM sites WHERE id = ?)
      ORDER BY done_on DESC, created_at DESC LIMIT ${Math.max(1, Math.min(200, limite))}`,
    [siteId, siteId],
  );
  return resultat.map((l) => ({ id: l.id, faiteLe: l.done_on, note: l.note, enregistreeLe: l.created_at }));
}

// ── Fraîcheur de la dernière mise à jour (fiche d'un site et pastille de la liste des sites) ──

/** Jusqu'à 30 jours : à jour ; de 31 à 90 jours : à revoir bientôt ; au-delà : en retard. */
export const SEUIL_A_JOUR = 30;
export const SEUIL_RETARD = 90;

export type NiveauFraicheur = "ok" | "bientot" | "retard";
/** Filtre de la liste des sites : les trois niveaux, plus « jamais » (aucune mise à jour notée). */
export const FILTRES_FRAICHEUR = { ok: "À jour (30 jours ou moins)", bientot: "À revoir (31 à 90 jours)", retard: "En retard (plus de 90 jours)", jamais: "Jamais notée" } as const;
export type FiltreFraicheur = keyof typeof FILTRES_FRAICHEUR;
export const estFiltreFraicheur = (v: string): v is FiltreFraicheur => Object.hasOwn(FILTRES_FRAICHEUR, v);

export function fraicheur(faiteLe: string | null, aujourdhui = aujourdhuiParis()): { jours: number | null; niveau: NiveauFraicheur; filtre: FiltreFraicheur; libelle: string } {
  if (!faiteLe) return { jours: null, niveau: "retard", filtre: "jamais", libelle: "Jamais noté à jour" };
  const jours = Math.max(0, joursEntre(faiteLe, aujourdhui));
  if (jours <= SEUIL_A_JOUR) return { jours, niveau: "ok", filtre: "ok", libelle: "À jour" };
  if (jours <= SEUIL_RETARD) return { jours, niveau: "bientot", filtre: "bientot", libelle: "À revoir bientôt" };
  return { jours, niveau: "retard", filtre: "retard", libelle: "Mise à jour en retard" };
}

/** Date (AAAA-MM-JJ) de la dernière mise à jour complète de chaque site qui en a une (celles du réseau comprises). */
export async function dernieresMisesAJour(base: Requetable): Promise<Map<string, string>> {
  const resultat = await lignes<{ site_id: string; derniere: string }>(
    base,
    `SELECT s.id AS site_id, DATE_FORMAT(MAX(u.done_on), '%Y-%m-%d') AS derniere
       FROM sites s JOIN site_updates u ON u.site_id IN (s.id, s.network_id) GROUP BY s.id`,
  );
  return new Map(resultat.map((l) => [l.site_id, l.derniere]));
}

/** « aujourd'hui », « hier », « il y a 12 jours ». */
export function ancienneteMiseAJour(faiteLe: string, aujourdhui = aujourdhuiParis()): string {
  const jours = joursEntre(faiteLe, aujourdhui);
  return jours <= 0 ? "aujourd'hui" : jours === 1 ? "hier" : `il y a ${jours} jours`;
}

// ── Bouton « Site entièrement mis à jour » (haut de la fiche) : mise à jour notée + e-mail au client, Hugo en copie ──

/** Autre adresse du même client, que Hugo peut ajouter à l'envoi (adresse secondaire, autre contact). */
export type AutreAdresse = { email: string; libelle: string };

export type ApercuEmailMaj =
  | { pret: true; destinataire: string; nom: string; copie: string | null; autres: AutreAdresse[]; dejaAujourdhui: boolean }
  | { pret: false; raison: string; dejaAujourdhui: boolean };

type Destinataire = { email: string; nom: string; contactId: string; prenom: string | null };

async function destinataireSite(base: Requetable, siteId: string) {
  const [site] = await lignes<{ name: string; url: string; client_id: string; client_name: string; main_contact_id: string | null; archived_at: Date | null; client_archived: Date | null }>(
    base,
    "SELECT s.name, s.url, s.client_id, c.name AS client_name, s.main_contact_id, s.archived_at, c.archived_at AS client_archived FROM sites s JOIN clients c ON c.id = s.client_id WHERE s.id = ?",
    [siteId],
  );
  if (!site) return null;
  const adresses = await adressesClient(base, site.client_id);
  const choisi = adresses.find((a) => a.contactId === site.main_contact_id) ?? adresses[0] ?? null;
  let contact: Destinataire | null = null;
  if (choisi) {
    const [k] = await lignes<{ first_name: string | null }>(base, "SELECT first_name FROM contacts WHERE id = ?", [choisi.contactId]);
    contact = { ...choisi, prenom: k?.first_name ?? null };
  }
  const autres: AutreAdresse[] = [];
  for (const a of adresses) {
    if (a.email.toLowerCase() === contact?.email.toLowerCase() || autres.some((x) => x.email.toLowerCase() === a.email.toLowerCase())) continue;
    autres.push({ email: a.email, libelle: a.contactId === contact?.contactId ? `${a.nom || "Même contact"} (adresse secondaire)` : a.nom || a.email });
  }
  return { site, contact, autres };
}

/** E-mail déjà parti (ou préparé) avec une mise à jour de ce site aujourd'hui : jamais deux le même jour. */
async function emailDuJour(base: Requetable, siteId: string, aujourdhui: string) {
  const [l] = await lignes<{ email_id: string }>(
    base,
    `SELECT u.email_id FROM site_updates u JOIN outbound_emails e ON e.id = u.email_id
      WHERE u.site_id = ? AND u.done_on = ? AND e.status <> 'annule' LIMIT 1`,
    [siteId, aujourdhui],
  );
  return l?.email_id ?? null;
}

/** Ce que fera le bouton : à qui part l'e-mail, avec quelle copie (affiché avant de confirmer). */
export async function apercuEmailMiseAJour(base: Requetable, siteDemande: string, aujourdhui = aujourdhuiParis()): Promise<ApercuEmailMaj> {
  if (!estUuid(siteDemande)) return { pret: false, raison: "Site introuvable.", dejaAujourdhui: false };
  const siteId = await sitePrincipal(base, siteDemande);
  const [infos, deja, modeles, copie] = await Promise.all([destinataireSite(base, siteId), emailDuJour(base, siteId, aujourdhui), listerModeles(base), adresseHugo(base)]);
  const dejaAujourdhui = deja !== null;
  if (!infos) return { pret: false, raison: "Site introuvable.", dejaAujourdhui };
  if (!modeles.some((m) => m.code === CODE_MODELE_MAJ && m.format === "html"))
    return { pret: false, raison: "Le modèle « Site entièrement mis à jour (HTML) » est introuvable (E-mails › Modèles).", dejaAujourdhui };
  if (!infos.contact) return { pret: false, raison: "Ce client n'a aucun contact avec une adresse e-mail.", dejaAujourdhui };
  return { pret: true, destinataire: infos.contact.email, nom: infos.contact.nom, copie: copie && copie !== infos.contact.email ? copie : null, autres: infos.autres, dejaAujourdhui };
}

export type BilanMiseAJour = { envoye: boolean; destinataire: string; autres: string[]; copie: string | null; erreurEnvoi: string | null; emailId: string };

/**
 * Bouton du haut de la fiche, confirmé par Hugo : note le site « entièrement mis à jour » aujourd'hui, puis envoie le modèle HTML
 * « Site entièrement mis à jour » au contact principal du site (à défaut, au premier contact du client), Hugo en copie.
 * `autres` : adresses du même client cochées par Hugo dans la confirmation (adresse secondaire, autre contact), ajoutées en copie visible.
 * Rien n'est fait s'il manque le contact ou le modèle, ou si l'e-mail est déjà parti aujourd'hui pour ce site.
 * Préproduction : adresse de test uniquement ; développement : rien ne part (le brouillon reste dans E-mails).
 */
export async function miseAJourAvecEmail(
  base: Requetable,
  siteDemande: string,
  auteur: Auteur,
  options: OptionsEnvoi & { aujourdhui?: string; autres?: string[] } = {},
): Promise<ResultatMetier<BilanMiseAJour>> {
  const aujourdhui = options.aujourdhui ?? aujourdhuiParis();
  if (!estUuid(siteDemande)) return echec("Site introuvable.");
  const siteId = await sitePrincipal(base, siteDemande);
  const infos = await destinataireSite(base, siteId);
  if (!infos) return echec("Site introuvable.");
  if (infos.site.archived_at || infos.site.client_archived) return echec("Ce site est archivé.");
  if (await emailDuJour(base, siteId, aujourdhui)) return echec("L'e-mail de mise à jour est déjà parti aujourd'hui pour ce site.");
  const modele = (await listerModeles(base)).find((m) => m.code === CODE_MODELE_MAJ && m.format === "html");
  if (!modele) return echec("Le modèle « Site entièrement mis à jour (HTML) » est introuvable (E-mails › Modèles).");
  const contact = infos.contact;
  if (!contact) return echec("Ce client n'a aucun contact avec une adresse e-mail : ajoutez-en un, ou utilisez la case « Site entièrement mis à jour » plus bas (sans e-mail).");
  const demandees = [...new Set((options.autres ?? []).map((x) => x.trim().toLowerCase()).filter(Boolean))];
  const autres = infos.autres.filter((a) => demandees.includes(a.email.toLowerCase())).map((a) => a.email);
  if (autres.length !== demandees.length) return echec("Une adresse choisie n'appartient pas à ce client : rechargez la page et recommencez.");
  const copieHugo = await adresseHugo(base);
  const copieH = copieHugo && copieHugo !== contact.email && !autres.includes(copieHugo) ? copieHugo : null;
  const copie = [...autres, copieH].filter(Boolean).join(", ") || null;

  const maj = await enregistrerMiseAJour(base, siteId, { confirme: "oui", date: aujourdhui, note: "" }, auteur, aujourdhui);
  if (!maj.ok) return maj;
  const variables = { prenom: contact.prenom, nom_contact: contact.nom, client: infos.site.client_name, site: infos.site.name, adresse_site: infos.site.url };
  const brouillon = await creerBrouillon(
    base,
    { client: infos.site.client_id, destinataire: contact.email, ...remplirModele(modele, variables) },
    auteur,
    { type: "mise_a_jour", modeleId: modele.id, format: "html", copie },
  );
  if (!brouillon.ok) return echec(`Mise à jour notée, mais l'e-mail n'a pas pu être préparé : ${brouillon.champs?.destinataire ?? brouillon.erreur}`);
  await executer(base, "UPDATE site_updates SET email_id = ? WHERE id = ?", [brouillon.id, maj.id]);
  const envoi = await envoyerEmail(base, brouillon.id, auteur, options);
  return { ok: true, envoye: envoi.ok, destinataire: contact.email, autres, copie: copieH, erreurEnvoi: envoi.ok ? null : envoi.erreur, emailId: brouillon.id };
}
