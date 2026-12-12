import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

/**
 * Double authentification par codes temporaires (TOTP, RFC 6238), compatible avec
 * Google Authenticator, 1Password, Bitwarden… : SHA-1, 6 chiffres, 30 secondes.
 */

const ALPHABET_BASE32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
export const PERIODE_SECONDES = 30;
const TOLERANCE_PAS = 1; // accepte le code précédent et le suivant (décalage d'horloge du téléphone)

export function base32Encoder(octets: Uint8Array): string {
  let sortie = "";
  let valeur = 0;
  let bits = 0;
  for (const octet of octets) {
    valeur = (valeur << 8) | octet;
    bits += 8;
    while (bits >= 5) {
      sortie += ALPHABET_BASE32[(valeur >>> (bits - 5)) & 31];
      bits -= 5;
    }
    valeur &= (1 << bits) - 1;
  }
  if (bits > 0) sortie += ALPHABET_BASE32[(valeur << (5 - bits)) & 31];
  return sortie;
}

export function base32Decoder(texte: string): Buffer {
  const propre = texte.toUpperCase().replace(/[\s=]/g, "");
  const octets: number[] = [];
  let valeur = 0;
  let bits = 0;
  for (const caractere of propre) {
    const indice = ALPHABET_BASE32.indexOf(caractere);
    if (indice === -1) throw new Error("Secret de double authentification invalide.");
    valeur = (valeur << 5) | indice;
    bits += 5;
    if (bits >= 8) {
      octets.push((valeur >>> (bits - 8)) & 255);
      bits -= 8;
    }
    valeur &= (1 << bits) - 1;
  }
  return Buffer.from(octets);
}

/** Nouveau secret aléatoire de 160 bits, encodé en base32 (32 caractères). */
export function genererSecretTotp(): string {
  return base32Encoder(randomBytes(20));
}

/** Code HOTP (RFC 4226) pour un compteur donné. */
export function codeHotp(secret: Uint8Array, compteur: number, chiffres = 6): string {
  const message = Buffer.alloc(8);
  message.writeBigUInt64BE(BigInt(compteur));
  const empreinte = createHmac("sha1", secret).update(message).digest();
  const decalage = empreinte[empreinte.length - 1] & 0x0f;
  const nombre =
    ((empreinte[decalage] & 0x7f) << 24) |
    (empreinte[decalage + 1] << 16) |
    (empreinte[decalage + 2] << 8) |
    empreinte[decalage + 3];
  return String(nombre % 10 ** chiffres).padStart(chiffres, "0");
}

export function pasTotp(maintenantMs: number): number {
  return Math.floor(maintenantMs / 1000 / PERIODE_SECONDES);
}

/** Code attendu à un instant donné (utile aux tests). */
export function codeTotp(secretBase32: string, maintenantMs: number): string {
  return codeHotp(base32Decoder(secretBase32), pasTotp(maintenantMs));
}

/**
 * Vérifie un code à 6 chiffres. Renvoie le « pas » de temps reconnu, ou null.
 * Un code déjà utilisé (pas inférieur ou égal à `dernierPas`) est refusé : pas de rejeu possible.
 */
export function verifierTotp(
  secretBase32: string,
  code: string,
  maintenantMs: number,
  dernierPas: number | null,
): number | null {
  if (!/^\d{6}$/.test(code)) return null;
  const secret = base32Decoder(secretBase32);
  const courant = pasTotp(maintenantMs);
  const saisi = Buffer.from(code);
  for (let ecart = -TOLERANCE_PAS; ecart <= TOLERANCE_PAS; ecart++) {
    const pas = courant + ecart;
    if (dernierPas !== null && pas <= dernierPas) continue;
    if (timingSafeEqual(Buffer.from(codeHotp(secret, pas)), saisi)) return pas;
  }
  return null;
}

/** Adresse à transformer en QR code pour l'application d'authentification. */
export function uriOtpauth(secretBase32: string, compte: string, emetteur: string): string {
  const libelle = `${encodeURIComponent(emetteur)}:${encodeURIComponent(compte)}`;
  const parametres = new URLSearchParams({
    secret: secretBase32,
    issuer: emetteur,
    algorithm: "SHA1",
    digits: "6",
    period: String(PERIODE_SECONDES),
  });
  return `otpauth://totp/${libelle}?${parametres.toString().replace(/\+/g, "%20")}`;
}

/** Secret affiché par groupes de 4 pour une saisie manuelle. */
export function secretLisible(secretBase32: string): string {
  return secretBase32.replace(/(.{4})/g, "$1 ").trim();
}
