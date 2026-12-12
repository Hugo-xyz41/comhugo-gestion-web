import { randomUUID } from "node:crypto";
import { executer, lignes, type Requetable } from "@/lib/db";
import { dechiffrer } from "@/lib/securite/chiffrement";
import { genererCodesSecours, hacherCodeSecours, normaliserCodeSecours } from "@/lib/securite/jetons";
import { verifierTotp } from "@/lib/securite/totp";

/** Informations sur la requête, enregistrées dans les journaux. */
export type Contexte = { ip: string; userAgent: string | null };

export type Resultat<T = object> = ({ ok: true } & T) | { ok: false; erreur: string };

export const MESSAGES = {
  bloque: "Trop de tentatives. Pour votre sécurité, réessayez dans 15 minutes.",
  identifiants: "E-mail ou mot de passe incorrect.",
  code: "Code incorrect ou déjà utilisé. Vérifiez l'heure de votre téléphone et réessayez.",
  sessionExpiree: "Votre session a expiré. Reconnectez-vous.",
  lienInvalide: "Ce lien n'est plus valable (déjà utilisé, expiré ou remplacé).",
} as const;

export function normaliserEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function emailValide(email: string): boolean {
  return email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

// ── Limitation des tentatives ───────────────────────────────────────────────

export const LIMITES = { fenetreMinutes: 15, parIp: 5, parCompte: 10 } as const;
type Etape = "password" | "second_factor" | "setup" | "account";

/** Vrai si l'adresse IP ou le compte a dépassé le nombre d'échecs autorisés sur 15 minutes. */
export async function tentativesBloquees(base: Requetable, ip: string, email: string | null): Promise<boolean> {
  const [compte] = await lignes<{ par_ip: string | null; par_compte: string | null }>(
    base,
    `SELECT SUM(ip = ?) AS par_ip, SUM(email IS NOT NULL AND email = ?) AS par_compte
       FROM login_attempts
      WHERE succeeded = 0 AND created_at > UTC_TIMESTAMP(3) - INTERVAL ${LIMITES.fenetreMinutes} MINUTE`,
    [ip, email ?? ""],
  );
  return Number(compte?.par_ip ?? 0) >= LIMITES.parIp || Number(compte?.par_compte ?? 0) >= LIMITES.parCompte;
}

export async function noterTentative(
  base: Requetable,
  contexte: Contexte,
  email: string | null,
  etape: Etape,
  reussie: boolean,
): Promise<void> {
  await executer(
    base,
    "INSERT INTO login_attempts (ip, email, step, succeeded, created_at) VALUES (?, ?, ?, ?, UTC_TIMESTAMP(3))",
    [contexte.ip, email, etape, reussie ? 1 : 0],
  );
}

// ── Journal des opérations sensibles ────────────────────────────────────────

export async function journaliser(
  base: Requetable,
  entree: {
    userId?: string | null;
    action: string;
    contexte?: Contexte;
    entite?: { type: string; id: string };
    details?: Record<string, unknown>;
  },
): Promise<void> {
  await executer(
    base,
    `INSERT INTO activity_log (user_id, action, entity_type, entity_id, details, ip, created_at)
     VALUES (?, ?, ?, ?, ?, ?, UTC_TIMESTAMP(3))`,
    [
      entree.userId ?? null,
      entree.action,
      entree.entite?.type ?? null,
      entree.entite?.id ?? null,
      entree.details ? JSON.stringify(entree.details) : null,
      entree.contexte?.ip ?? null,
    ],
  );
}

// ── Double authentification ─────────────────────────────────────────────────

/**
 * Vérifie un code à 6 chiffres de l'application d'authentification et le marque comme utilisé
 * (mise à jour conditionnelle : deux requêtes simultanées ne peuvent pas accepter le même code).
 */
export async function verifierCodeUtilisateur(
  base: Requetable,
  userId: string,
  saisie: string,
  maintenantMs: number,
): Promise<boolean> {
  const code = saisie.replace(/\s/g, "");
  const [utilisateur] = await lignes<{ totp_secret_enc: string; totp_last_step: number | null }>(
    base,
    "SELECT totp_secret_enc, totp_last_step FROM users WHERE id = ?",
    [userId],
  );
  if (!utilisateur) return false;
  const pas = verifierTotp(dechiffrer(utilisateur.totp_secret_enc), code, maintenantMs, utilisateur.totp_last_step);
  if (pas === null) return false;
  const maj = await executer(
    base,
    "UPDATE users SET totp_last_step = ?, updated_at = UTC_TIMESTAMP(3) WHERE id = ? AND (totp_last_step IS NULL OR totp_last_step < ?)",
    [pas, userId, pas],
  );
  return maj.affectedRows === 1;
}

/** Utilise un code de secours (une seule fois). */
export async function utiliserCodeSecours(base: Requetable, userId: string, saisie: string): Promise<boolean> {
  const code = normaliserCodeSecours(saisie);
  if (!code) return false;
  const maj = await executer(
    base,
    "UPDATE recovery_codes SET used_at = UTC_TIMESTAMP(3) WHERE user_id = ? AND code_hash = ? AND used_at IS NULL",
    [userId, hacherCodeSecours(code)],
  );
  return maj.affectedRows === 1;
}

/** Remplace tous les codes de secours de l'utilisateur ; renvoie les nouveaux codes, à afficher une seule fois. */
export async function remplacerCodesSecours(base: Requetable, userId: string): Promise<string[]> {
  const codes = genererCodesSecours();
  await executer(base, "DELETE FROM recovery_codes WHERE user_id = ?", [userId]);
  for (const code of codes) {
    await executer(
      base,
      "INSERT INTO recovery_codes (id, user_id, code_hash, created_at) VALUES (?, ?, ?, UTC_TIMESTAMP(3))",
      [randomUUID(), userId, hacherCodeSecours(normaliserCodeSecours(code)!)],
    );
  }
  return codes;
}
