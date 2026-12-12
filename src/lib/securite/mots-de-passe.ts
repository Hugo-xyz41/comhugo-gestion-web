import { randomBytes, scrypt as scryptRappel, timingSafeEqual, type ScryptOptions } from "node:crypto";

/**
 * Empreintes de mots de passe avec scrypt (intégré à Node.js, aucune dépendance externe).
 * Format stocké : scrypt$N$r$p$sel$empreinte (sel et empreinte en base64). Le mot de passe n'est jamais stocké.
 */

const N = 32768;
const R = 8;
const P = 1;
const LONGUEUR = 64;
const MEMOIRE_MAX = 64 * 1024 * 1024;

export const LONGUEUR_MIN_MOT_DE_PASSE = 12;
export const LONGUEUR_MAX_MOT_DE_PASSE = 128;

function scrypt(motDePasse: string, sel: Buffer, longueur: number, options: ScryptOptions): Promise<Buffer> {
  return new Promise((resoudre, rejeter) =>
    scryptRappel(motDePasse.normalize("NFKC"), sel, longueur, options, (erreur, cle) =>
      erreur ? rejeter(erreur) : resoudre(cle),
    ),
  );
}

export async function hacherMotDePasse(motDePasse: string): Promise<string> {
  const sel = randomBytes(16);
  const cle = await scrypt(motDePasse, sel, LONGUEUR, { N, r: R, p: P, maxmem: MEMOIRE_MAX });
  return ["scrypt", N, R, P, sel.toString("base64"), cle.toString("base64")].join("$");
}

export async function verifierMotDePasse(motDePasse: string, empreinte: string): Promise<boolean> {
  const parties = empreinte.split("$");
  if (parties.length !== 6 || parties[0] !== "scrypt") return false;
  const [n, r, p] = parties.slice(1, 4).map(Number);
  if (![n, r, p].every(Number.isInteger)) return false;
  const sel = Buffer.from(parties[4], "base64");
  const attendue = Buffer.from(parties[5], "base64");
  const calculee = await scrypt(motDePasse, sel, attendue.length, { N: n, r, p, maxmem: MEMOIRE_MAX });
  return calculee.length === attendue.length && timingSafeEqual(calculee, attendue);
}

let empreinteFactice: Promise<string> | undefined;

/**
 * Vérification « à vide » quand l'e-mail est inconnu : même durée de calcul,
 * pour qu'on ne puisse pas deviner si une adresse correspond à un compte.
 */
export async function verificationFactice(motDePasse: string): Promise<false> {
  empreinteFactice ??= hacherMotDePasse(randomBytes(16).toString("hex"));
  await verifierMotDePasse(motDePasse, await empreinteFactice);
  return false;
}

/** Renvoie un message d'erreur en français, ou null si le mot de passe est acceptable. */
export function controlerNouveauMotDePasse(motDePasse: string, email: string): string | null {
  if (motDePasse.length < LONGUEUR_MIN_MOT_DE_PASSE)
    return `Le mot de passe doit contenir au moins ${LONGUEUR_MIN_MOT_DE_PASSE} caractères.`;
  if (motDePasse.length > LONGUEUR_MAX_MOT_DE_PASSE)
    return `Le mot de passe ne doit pas dépasser ${LONGUEUR_MAX_MOT_DE_PASSE} caractères.`;
  if (motDePasse.trim().toLowerCase() === email.trim().toLowerCase())
    return "Le mot de passe ne doit pas être votre adresse e-mail.";
  if (new Set(motDePasse).size < 5) return "Ce mot de passe est trop simple : variez les caractères.";
  return null;
}
