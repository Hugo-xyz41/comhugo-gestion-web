import { z } from "zod";
import type { Contexte } from "@/lib/auth/commun";

/** Outils communs aux fiches métier : contrôle des saisies, doublons, dates, adresses de sites. */

export type ErreursChamps = Record<string, string>;
export type ResultatMetier<T = object> = ({ ok: true } & T) | { ok: false; erreur: string; champs: ErreursChamps };

/** Qui fait l'opération (pour le journal). */
export type Auteur = { userId: string; contexte: Contexte };

export const MESSAGE_CORRECTIONS = "Certains champs sont à corriger.";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function estUuid(valeur: unknown): valeur is string {
  return typeof valeur === "string" && UUID.test(valeur);
}

export function echec(erreur: string, champs: ErreursChamps = {}): { ok: false; erreur: string; champs: ErreursChamps } {
  return { ok: false, erreur, champs };
}

// ── Champs ──────────────────────────────────────────────────────────────────

const maximum = (n: number) => `${n} caractères au maximum.`;

/** Texte facultatif : vide → null. */
export const texteLibre = (max: number) =>
  z
    .string()
    .trim()
    .max(max, maximum(max))
    .transform((v) => (v === "" ? null : v));

export const texteObligatoire = (max: number, message: string) => z.string().trim().min(1, message).max(max, maximum(max));

const FORMAT_EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const emailFacultatif = z
  .string()
  .trim()
  .toLowerCase()
  .max(254, maximum(254))
  .refine((v) => v === "" || FORMAT_EMAIL.test(v), "Adresse e-mail invalide.")
  .transform((v) => (v === "" ? null : v));

export const telephoneFacultatif = z
  .string()
  .trim()
  .max(30, maximum(30))
  .refine((v) => v === "" || (/^[0-9+().\s-]+$/.test(v) && v.replace(/\D/g, "").length >= 6), "Numéro de téléphone invalide.")
  .transform((v) => (v === "" ? null : v.replace(/\s+/g, " ")));

/** Date réelle au format AAAA-MM-JJ (champ de type date), sans heure ni fuseau. */
export function dateValide(valeur: string): boolean {
  const morceaux = /^(\d{4})-(\d{2})-(\d{2})$/.exec(valeur);
  if (!morceaux) return false;
  const [annee, mois, jour] = morceaux.slice(1).map(Number);
  if (annee < 1990 || annee > 2100) return false;
  const date = new Date(Date.UTC(annee, mois - 1, jour));
  return date.getUTCFullYear() === annee && date.getUTCMonth() === mois - 1 && date.getUTCDate() === jour;
}

export const dateFacultative = z
  .string()
  .trim()
  .refine((v) => v === "" || dateValide(v), "Date invalide.")
  .transform((v) => (v === "" ? null : v));

/** « 2024-03-01 » → « 1 mars 2024 », sans passer par un objet Date (aucun décalage de fuseau possible). */
export function formaterDate(valeur: string | null): string {
  if (!valeur || !dateValide(valeur)) return "";
  const [annee, mois, jour] = valeur.split("-").map(Number);
  const noms = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
  return `${jour === 1 ? "1er" : jour} ${noms[mois - 1]} ${annee}`;
}

/** Horodatage (UTC en base) affiché à l'heure de Paris. */
export function formaterHorodatage(date: Date): string {
  return new Intl.DateTimeFormat("fr-FR", { dateStyle: "medium", timeStyle: "short", timeZone: "Europe/Paris" }).format(date);
}

/** Lit un formulaire et renvoie soit les valeurs contrôlées, soit les erreurs par champ. */
export function analyser<S extends z.ZodTypeAny>(
  schema: S,
  donnees: Record<string, unknown>,
): { ok: true; valeurs: z.output<S> } | { ok: false; erreur: string; champs: ErreursChamps } {
  const resultat = schema.safeParse(donnees);
  if (resultat.success) return { ok: true, valeurs: resultat.data };
  const champs: ErreursChamps = {};
  for (const probleme of resultat.error.issues) {
    const champ = String(probleme.path[0] ?? "formulaire");
    champs[champ] ??= probleme.message;
  }
  return echec(MESSAGE_CORRECTIONS, champs);
}

// ── Doublons ────────────────────────────────────────────────────────────────

/** « Boulangerie   Martin & Fils » et « boulangerie martin et fils » donnent la même clé. */
export function cleNom(nom: string): string {
  return nom
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/&/g, " et ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .slice(0, 200);
}

/** Adresse de site complétée et nettoyée : « Exemple.fr » → « https://exemple.fr ». null si invalide. */
export function normaliserUrl(saisie: string): string | null {
  const texte = saisie.trim();
  if (!texte || /\s/.test(texte)) return null;
  let url: URL;
  try {
    url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(texte) ? texte : `https://${texte}`);
  } catch {
    return null;
  }
  if (!["http:", "https:"].includes(url.protocol) || !url.hostname.includes(".") || url.username || url.password) return null;
  url.hash = "";
  const resultat = url.toString();
  return url.pathname === "/" && !url.search ? resultat.replace(/\/$/, "") : resultat;
}

/** Clé de doublon : sans protocole, sans « www. », sans « / » final. */
export function cleUrl(urlNormalisee: string): string {
  const url = new URL(urlNormalisee);
  const hote = url.hostname.replace(/^www\./, "");
  const chemin = url.pathname.replace(/\/+$/, "");
  return `${hote}${url.port ? `:${url.port}` : ""}${chemin}${url.search}`.slice(0, 500);
}

/** Pour une recherche LIKE : les caractères % et _ saisis sont cherchés tels quels. */
export function motifRecherche(texte: string): string {
  return `%${texte.trim().replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
}

/** Noms des champs modifiés entre l'ancienne et la nouvelle version d'une fiche. */
export function champsModifies(avant: Record<string, unknown>, apres: Record<string, unknown>): string[] {
  return Object.keys(apres).filter((cle) => String(avant[cle] ?? "") !== String(apres[cle] ?? ""));
}
