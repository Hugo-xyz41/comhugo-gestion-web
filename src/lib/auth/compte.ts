import type { Pool } from "mysql2/promise";
import { executer, lignes, transaction, type Requetable } from "@/lib/db";
import { controlerNouveauMotDePasse, hacherMotDePasse, verifierMotDePasse } from "@/lib/securite/mots-de-passe";
import {
  journaliser,
  MESSAGES,
  noterTentative,
  remplacerCodesSecours,
  tentativesBloquees,
  verifierCodeUtilisateur,
  type Contexte,
  type Resultat,
} from "./commun";
import { supprimerSessionsUtilisateur, type Session } from "./sessions";

/** Page « Sécurité » : mot de passe, codes de secours, sessions ouvertes. */

export type EtatCompte = { email: string; codesRestants: number; autresSessions: number; creeLe: Date };

export async function etatCompte(base: Requetable, session: Session): Promise<EtatCompte> {
  const [ligne] = await lignes<{ email: string; created_at: Date; codes: number; sessions: number }>(
    base,
    `SELECT u.email, u.created_at,
            (SELECT COUNT(*) FROM recovery_codes r WHERE r.user_id = u.id AND r.used_at IS NULL) AS codes,
            (SELECT COUNT(*) FROM sessions s WHERE s.user_id = u.id AND s.id <> ? AND s.stage = 'complete'
                AND s.expires_at > UTC_TIMESTAMP(3)) AS sessions
       FROM users u WHERE u.id = ?`,
    [session.id, session.userId],
  );
  return {
    email: ligne.email,
    creeLe: ligne.created_at,
    codesRestants: Number(ligne.codes),
    autresSessions: Number(ligne.sessions),
  };
}

/** Demande le mot de passe actuel ET un code de l'application ; ferme les autres sessions. */
export async function changerMotDePasse(
  base: Requetable,
  session: Session,
  saisies: { actuel: string; nouveau: string; confirmation: string; code: string },
  maintenantMs: number,
  contexte: Contexte,
): Promise<Resultat> {
  if (await tentativesBloquees(base, contexte.ip, session.email)) return { ok: false, erreur: MESSAGES.bloque };
  if (saisies.nouveau !== saisies.confirmation)
    return { ok: false, erreur: "Les deux nouveaux mots de passe ne sont pas identiques." };
  const probleme = controlerNouveauMotDePasse(saisies.nouveau, session.email);
  if (probleme) return { ok: false, erreur: probleme };

  const [utilisateur] = await lignes<{ password_hash: string }>(base, "SELECT password_hash FROM users WHERE id = ?", [
    session.userId,
  ]);
  if (!utilisateur || !(await verifierMotDePasse(saisies.actuel, utilisateur.password_hash))) {
    await noterTentative(base, contexte, session.email, "account", false);
    return { ok: false, erreur: "Mot de passe actuel incorrect." };
  }
  if (!(await verifierCodeUtilisateur(base, session.userId, saisies.code, maintenantMs))) {
    await noterTentative(base, contexte, session.email, "account", false);
    return { ok: false, erreur: MESSAGES.code };
  }

  await executer(base, "UPDATE users SET password_hash = ?, updated_at = UTC_TIMESTAMP(3) WHERE id = ?", [
    await hacherMotDePasse(saisies.nouveau),
    session.userId,
  ]);
  const fermees = await supprimerSessionsUtilisateur(base, session.userId, session.id);
  await journaliser(base, {
    userId: session.userId,
    action: "mot_de_passe_modifie",
    contexte,
    details: { sessions_fermees: fermees },
  });
  return { ok: true };
}

/** Nouveaux codes de secours (les anciens ne fonctionnent plus). Demande un code de l'application. */
export async function regenererCodesSecours(
  pool: Pool,
  session: Session,
  code: string,
  maintenantMs: number,
  contexte: Contexte,
): Promise<Resultat<{ codesSecours: string[] }>> {
  if (await tentativesBloquees(pool, contexte.ip, session.email)) return { ok: false, erreur: MESSAGES.bloque };
  if (!(await verifierCodeUtilisateur(pool, session.userId, code, maintenantMs))) {
    await noterTentative(pool, contexte, session.email, "account", false);
    return { ok: false, erreur: MESSAGES.code };
  }
  const codesSecours = await transaction(pool, async (cx) => {
    const codes = await remplacerCodesSecours(cx, session.userId);
    await journaliser(cx, { userId: session.userId, action: "codes_secours_regeneres", contexte });
    return codes;
  });
  return { ok: true, codesSecours };
}

export async function deconnecterAutresSessions(base: Requetable, session: Session, contexte: Contexte): Promise<number> {
  const fermees = await supprimerSessionsUtilisateur(base, session.userId, session.id);
  await journaliser(base, {
    userId: session.userId,
    action: "autres_sessions_fermees",
    contexte,
    details: { sessions_fermees: fermees },
  });
  return fermees;
}
