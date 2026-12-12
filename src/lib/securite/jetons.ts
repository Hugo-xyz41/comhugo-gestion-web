import { createHash, createHmac, randomBytes, randomInt } from "node:crypto";

/** Jeton aléatoire de 256 bits (cookie de session, lien d'installation). */
export function genererJeton(): string {
  return randomBytes(32).toString("base64url");
}

/** Empreinte stockée en base à la place du jeton (identique à SHA2(jeton, 256) de MariaDB). */
export function hacherJeton(jeton: string): string {
  return createHash("sha256").update(jeton, "utf8").digest("hex");
}

// Sans caractères ambigus (0/o, 1/l/i) pour une recopie à la main sans erreur.
const ALPHABET_CODES = "23456789abcdefghjkmnpqrstuvwxyz";
export const NOMBRE_CODES_SECOURS = 10;

/** Codes de secours affichés une seule fois, au format « abcde-fghij ». */
export function genererCodesSecours(nombre = NOMBRE_CODES_SECOURS): string[] {
  return Array.from({ length: nombre }, () => {
    const brut = Array.from({ length: 10 }, () => ALPHABET_CODES[randomInt(ALPHABET_CODES.length)]).join("");
    return `${brut.slice(0, 5)}-${brut.slice(5)}`;
  });
}

/** Accepte majuscules, espaces et tirets ; renvoie null si la saisie n'a pas le format d'un code de secours. */
export function normaliserCodeSecours(saisie: string): string | null {
  const code = saisie.toLowerCase().replace(/[\s-]/g, "");
  return new RegExp(`^[${ALPHABET_CODES}]{10}$`).test(code) ? code : null;
}

function secretAuthentification(): string {
  const secret = process.env.AUTH_SECRET ?? "";
  if (secret.length < 32) throw new Error("AUTH_SECRET manquant ou trop court.");
  return secret;
}

/** Empreinte d'un code de secours, liée au secret du serveur : inutilisable si seule la base fuite. */
export function hacherCodeSecours(codeNormalise: string): string {
  return createHmac("sha256", secretAuthentification()).update(codeNormalise).digest("hex");
}
