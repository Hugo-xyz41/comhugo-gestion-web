import { randomUUID } from "node:crypto";
import { executer, lignes, transaction, type Requetable } from "@/lib/db";
import type { Pool } from "mysql2/promise";
import { chiffrer, dechiffrer } from "@/lib/securite/chiffrement";
import { hacherJeton } from "@/lib/securite/jetons";
import { controlerNouveauMotDePasse, hacherMotDePasse } from "@/lib/securite/mots-de-passe";
import { genererSecretTotp, verifierTotp } from "@/lib/securite/totp";
import {
  emailValide,
  journaliser,
  MESSAGES,
  normaliserEmail,
  noterTentative,
  remplacerCodesSecours,
  tentativesBloquees,
  type Contexte,
  type Resultat,
} from "./commun";

/**
 * Création (ou réinitialisation) du compte administrateur à partir d'un lien à usage unique
 * généré sur le serveur par bin/creer-lien-admin.sh. Il n'existe aucune inscription publique.
 *   1. Hugo choisit son e-mail et son mot de passe (enregistrés « en attente » sur le lien) ;
 *   2. il scanne le QR code et saisit un code : le compte n'est créé qu'à ce moment-là ;
 *   3. ses codes de secours lui sont affichés une seule fois ; il se connecte ensuite normalement
 *      (ce qui confirme que mot de passe et application d'authentification fonctionnent).
 */

export type LienInstallation = {
  id: string;
  type: "creation" | "reset";
  emailEnAttente: string | null;
  identifiantsSaisis: boolean;
  emailActuel: string | null;
};

const CONDITION_VALIDE = "token_hash = ? AND used_at IS NULL AND expires_at > UTC_TIMESTAMP(3)";

export async function lireLienInstallation(base: Requetable, jeton: string | undefined): Promise<LienInstallation | null> {
  if (!jeton || jeton.length > 100) return null;
  const [lien] = await lignes<{ id: string; purpose: "creation" | "reset"; pending_email: string | null; saisis: number }>(
    base,
    `SELECT id, purpose, pending_email, pending_password_hash IS NOT NULL AS saisis FROM setup_tokens WHERE ${CONDITION_VALIDE}`,
    [hacherJeton(jeton)],
  );
  if (!lien) return null;
  const comptes = await lignes<{ email: string }>(base, "SELECT email FROM users");
  if (lien.purpose === "creation" && comptes.length > 0) return null;
  if (lien.purpose === "reset" && comptes.length !== 1) return null;
  return {
    id: lien.id,
    type: lien.purpose,
    emailEnAttente: lien.pending_email,
    identifiantsSaisis: Boolean(lien.saisis),
    emailActuel: comptes[0]?.email ?? null,
  };
}

/** Étape 1 : enregistre l'e-mail et le mot de passe choisis, et prépare le secret du QR code. */
export async function enregistrerIdentifiants(
  base: Requetable,
  jeton: string,
  emailSaisi: string,
  motDePasse: string,
  confirmation: string,
  contexte: Contexte,
): Promise<Resultat> {
  const lien = await lireLienInstallation(base, jeton);
  if (!lien) return { ok: false, erreur: MESSAGES.lienInvalide };
  if (await tentativesBloquees(base, contexte.ip, null)) return { ok: false, erreur: MESSAGES.bloque };

  const email = normaliserEmail(emailSaisi);
  if (!emailValide(email)) return { ok: false, erreur: "Adresse e-mail invalide." };
  if (motDePasse !== confirmation) return { ok: false, erreur: "Les deux mots de passe ne sont pas identiques." };
  const probleme = controlerNouveauMotDePasse(motDePasse, email);
  if (probleme) return { ok: false, erreur: probleme };

  await executer(
    base,
    `UPDATE setup_tokens SET pending_email = ?, pending_password_hash = ?, pending_totp_secret_enc = ?
      WHERE id = ? AND used_at IS NULL`,
    [email, await hacherMotDePasse(motDePasse), chiffrer(genererSecretTotp()), lien.id],
  );
  return { ok: true };
}

/** Revient à l'étape 1 (changer d'e-mail ou de mot de passe avant d'avoir scanné le QR code). */
export async function effacerIdentifiants(base: Requetable, jeton: string): Promise<void> {
  await executer(
    base,
    `UPDATE setup_tokens SET pending_email = NULL, pending_password_hash = NULL, pending_totp_secret_enc = NULL
      WHERE ${CONDITION_VALIDE}`,
    [hacherJeton(jeton)],
  );
}

/** Secret à afficher en QR code à l'étape 2. */
export async function secretEnAttente(base: Requetable, jeton: string): Promise<{ secret: string; email: string } | null> {
  const [lien] = await lignes<{ pending_email: string | null; pending_totp_secret_enc: string | null }>(
    base,
    `SELECT pending_email, pending_totp_secret_enc FROM setup_tokens WHERE ${CONDITION_VALIDE}`,
    [hacherJeton(jeton)],
  );
  if (!lien?.pending_email || !lien.pending_totp_secret_enc) return null;
  return { secret: dechiffrer(lien.pending_totp_secret_enc), email: lien.pending_email };
}

/** Étape 2 : vérifie le code et crée (ou réinitialise) le compte. Tout ou rien. */
export async function finaliserInstallation(
  pool: Pool,
  jeton: string,
  saisieCode: string,
  maintenantMs: number,
  contexte: Contexte,
): Promise<Resultat<{ codesSecours: string[] }>> {
  if (await tentativesBloquees(pool, contexte.ip, null)) return { ok: false, erreur: MESSAGES.bloque };

  return transaction(pool, async (cx) => {
    const [lien] = await lignes<{
      id: string;
      purpose: "creation" | "reset";
      pending_email: string | null;
      pending_password_hash: string | null;
      pending_totp_secret_enc: string | null;
    }>(
      cx,
      `SELECT id, purpose, pending_email, pending_password_hash, pending_totp_secret_enc
         FROM setup_tokens WHERE ${CONDITION_VALIDE} FOR UPDATE`,
      [hacherJeton(jeton)],
    );
    if (!lien?.pending_email || !lien.pending_password_hash || !lien.pending_totp_secret_enc)
      return { ok: false as const, erreur: MESSAGES.lienInvalide };

    const pas = verifierTotp(
      dechiffrer(lien.pending_totp_secret_enc),
      saisieCode.replace(/\s/g, ""),
      maintenantMs,
      null,
    );
    if (pas === null) {
      await noterTentative(cx, contexte, null, "setup", false);
      return { ok: false as const, erreur: MESSAGES.code };
    }

    const comptes = await lignes<{ id: string }>(cx, "SELECT id FROM users FOR UPDATE");
    let userId: string;
    if (lien.purpose === "creation") {
      if (comptes.length > 0) return { ok: false as const, erreur: MESSAGES.lienInvalide };
      userId = randomUUID();
      await executer(
        cx,
        `INSERT INTO users (id, email, password_hash, totp_secret_enc, totp_last_step, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, UTC_TIMESTAMP(3), UTC_TIMESTAMP(3))`,
        [userId, lien.pending_email, lien.pending_password_hash, lien.pending_totp_secret_enc, pas],
      );
    } else {
      if (comptes.length !== 1) return { ok: false as const, erreur: MESSAGES.lienInvalide };
      userId = comptes[0].id;
      await executer(
        cx,
        `UPDATE users SET email = ?, password_hash = ?, totp_secret_enc = ?, totp_last_step = ?, updated_at = UTC_TIMESTAMP(3)
          WHERE id = ?`,
        [lien.pending_email, lien.pending_password_hash, lien.pending_totp_secret_enc, pas, userId],
      );
      await executer(cx, "DELETE FROM sessions WHERE user_id = ?", [userId]);
    }

    const codesSecours = await remplacerCodesSecours(cx, userId);
    await executer(
      cx,
      `UPDATE setup_tokens SET used_at = UTC_TIMESTAMP(3), pending_password_hash = NULL, pending_totp_secret_enc = NULL
        WHERE id = ?`,
      [lien.id],
    );
    await noterTentative(cx, contexte, lien.pending_email, "setup", true);
    await journaliser(cx, {
      userId,
      action: lien.purpose === "creation" ? "compte_cree" : "compte_reinitialise",
      contexte,
    });
    return { ok: true as const, codesSecours };
  });
}
