import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

/**
 * Chiffrement des secrets stockés en base (AES-256-GCM) avec la clé APP_ENCRYPTION_KEY,
 * qui n'existe que dans le fichier .env du serveur. Format : v1:base64(iv | étiquette | texte chiffré).
 */

const PREFIXE = "v1:";

export function cleChiffrement(valeur = process.env.APP_ENCRYPTION_KEY): Buffer {
  const cle = Buffer.from(valeur ?? "", "base64");
  if (cle.length !== 32) throw new Error("APP_ENCRYPTION_KEY doit contenir 32 octets encodés en base64.");
  return cle;
}

export function chiffrer(texte: string, cle: Buffer = cleChiffrement()): string {
  const iv = randomBytes(12);
  const chiffreur = createCipheriv("aes-256-gcm", cle, iv);
  const chiffre = Buffer.concat([chiffreur.update(texte, "utf8"), chiffreur.final()]);
  return PREFIXE + Buffer.concat([iv, chiffreur.getAuthTag(), chiffre]).toString("base64");
}

/** Lève une erreur si la valeur a été modifiée ou si la clé ne correspond pas. */
export function dechiffrer(valeur: string, cle: Buffer = cleChiffrement()): string {
  if (!valeur.startsWith(PREFIXE)) throw new Error("Format de valeur chiffrée inconnu.");
  const octets = Buffer.from(valeur.slice(PREFIXE.length), "base64");
  if (octets.length < 28) throw new Error("Valeur chiffrée tronquée.");
  const dechiffreur = createDecipheriv("aes-256-gcm", cle, octets.subarray(0, 12));
  dechiffreur.setAuthTag(octets.subarray(12, 28));
  return Buffer.concat([dechiffreur.update(octets.subarray(28)), dechiffreur.final()]).toString("utf8");
}
