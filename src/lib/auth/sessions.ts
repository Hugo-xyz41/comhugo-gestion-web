import { randomUUID } from "node:crypto";
import { executer, lignes, type Requetable } from "@/lib/db";
import { genererJeton, hacherJeton } from "@/lib/securite/jetons";
import type { Contexte } from "./commun";

/**
 * Sessions stockées en base. Le navigateur ne détient qu'un jeton aléatoire (cookie HttpOnly) ;
 * la base n'en garde que l'empreinte.
 *  - « second_factor » : mot de passe validé, code de double authentification attendu (5 minutes) ;
 *  - « complete » : connecté, 12 heures au plus, fermée après 2 heures sans activité.
 */

export const DUREES = { secondFacteurMinutes: 5, sessionHeures: 12, inactiviteMinutes: 120 } as const;

export type EtapeSession = "second_factor" | "complete";
export type Session = { id: string; userId: string; email: string; etape: EtapeSession };

export async function creerSession(
  base: Requetable,
  userId: string,
  etape: EtapeSession,
  contexte: Contexte,
): Promise<string> {
  const jeton = genererJeton();
  const duree =
    etape === "complete" ? `INTERVAL ${DUREES.sessionHeures} HOUR` : `INTERVAL ${DUREES.secondFacteurMinutes} MINUTE`;
  await executer(
    base,
    `INSERT INTO sessions (id, user_id, token_hash, stage, created_at, last_seen_at, expires_at, ip, user_agent)
     VALUES (?, ?, ?, ?, UTC_TIMESTAMP(3), UTC_TIMESTAMP(3), UTC_TIMESTAMP(3) + ${duree}, ?, ?)`,
    [randomUUID(), userId, hacherJeton(jeton), etape, contexte.ip, contexte.userAgent?.slice(0, 255) ?? null],
  );
  return jeton;
}

/** Renvoie la session valide correspondant au jeton du cookie, ou null. Prolonge l'activité. */
export async function lireSession(base: Requetable, jeton: string | undefined): Promise<Session | null> {
  if (!jeton || jeton.length > 100) return null;
  const [ligne] = await lignes<{ id: string; user_id: string; stage: EtapeSession; email: string; inactif: number }>(
    base,
    `SELECT s.id, s.user_id, s.stage, u.email, TIMESTAMPDIFF(SECOND, s.last_seen_at, UTC_TIMESTAMP(3)) AS inactif
       FROM sessions s JOIN users u ON u.id = s.user_id
      WHERE s.token_hash = ? AND s.expires_at > UTC_TIMESTAMP(3)`,
    [hacherJeton(jeton)],
  );
  if (!ligne) return null;
  if (ligne.stage === "complete" && ligne.inactif > DUREES.inactiviteMinutes * 60) {
    await executer(base, "DELETE FROM sessions WHERE id = ?", [ligne.id]);
    return null;
  }
  if (ligne.inactif > 60) {
    await executer(base, "UPDATE sessions SET last_seen_at = UTC_TIMESTAMP(3) WHERE id = ?", [ligne.id]);
  }
  return { id: ligne.id, userId: ligne.user_id, email: ligne.email, etape: ligne.stage };
}

export async function supprimerSession(base: Requetable, jeton: string | undefined): Promise<void> {
  if (!jeton) return;
  await executer(base, "DELETE FROM sessions WHERE token_hash = ?", [hacherJeton(jeton)]);
}

/** Ferme les sessions de l'utilisateur, sauf éventuellement celle en cours. Renvoie le nombre fermé. */
export async function supprimerSessionsUtilisateur(
  base: Requetable,
  userId: string,
  saufSessionId: string | null = null,
): Promise<number> {
  const resultat = await executer(base, "DELETE FROM sessions WHERE user_id = ? AND id <> ?", [userId, saufSessionId ?? ""]);
  return resultat.affectedRows;
}

/** Ménage : sessions expirées et anciennes tentatives de connexion. */
export async function nettoyer(base: Requetable): Promise<void> {
  await executer(base, "DELETE FROM sessions WHERE expires_at < UTC_TIMESTAMP(3)");
  await executer(base, "DELETE FROM login_attempts WHERE created_at < UTC_TIMESTAMP(3) - INTERVAL 30 DAY");
}
