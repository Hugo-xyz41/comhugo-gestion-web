import { lignes, type Requetable } from "@/lib/db";
import { verificationFactice, verifierMotDePasse } from "@/lib/securite/mots-de-passe";
import {
  journaliser,
  MESSAGES,
  normaliserEmail,
  noterTentative,
  tentativesBloquees,
  utiliserCodeSecours,
  verifierCodeUtilisateur,
  type Contexte,
  type Resultat,
} from "./commun";
import { creerSession, lireSession, nettoyer, supprimerSession } from "./sessions";

/** Étape 1 de la connexion : e-mail et mot de passe. Ouvre une session « en attente du code ». */
export async function connexionMotDePasse(
  base: Requetable,
  emailSaisi: string,
  motDePasse: string,
  contexte: Contexte,
): Promise<Resultat<{ jetonSession: string }>> {
  const email = normaliserEmail(emailSaisi);
  if (await tentativesBloquees(base, contexte.ip, email)) return { ok: false, erreur: MESSAGES.bloque };

  const [utilisateur] = await lignes<{ id: string; password_hash: string }>(
    base,
    "SELECT id, password_hash FROM users WHERE email = ?",
    [email],
  );
  const valide = utilisateur
    ? await verifierMotDePasse(motDePasse, utilisateur.password_hash)
    : await verificationFactice(motDePasse);

  if (!utilisateur || !valide) {
    await noterTentative(base, contexte, email, "password", false);
    await journaliser(base, { action: "connexion_refusee", contexte, details: { etape: "mot_de_passe" } });
    return { ok: false, erreur: MESSAGES.identifiants };
  }

  await noterTentative(base, contexte, email, "password", true);
  await nettoyer(base);
  return { ok: true, jetonSession: await creerSession(base, utilisateur.id, "second_factor", contexte) };
}

export type ResultatSecondFacteur =
  | { ok: true; jetonSession: string }
  | { ok: false; erreur: string; recommencer: boolean };

/**
 * Étape 2 : code à 6 chiffres de l'application d'authentification, ou code de secours.
 * En cas de succès, la session d'attente est remplacée par une session neuve (nouveau jeton).
 */
export async function connexionSecondFacteur(
  base: Requetable,
  jetonAttente: string | undefined,
  saisie: string,
  maintenantMs: number,
  contexte: Contexte,
): Promise<ResultatSecondFacteur> {
  const session = await lireSession(base, jetonAttente);
  if (!session || session.etape !== "second_factor")
    return { ok: false, erreur: MESSAGES.sessionExpiree, recommencer: true };

  if (await tentativesBloquees(base, contexte.ip, session.email)) {
    await supprimerSession(base, jetonAttente);
    return { ok: false, erreur: MESSAGES.bloque, recommencer: true };
  }

  const methode = /^\d{6}$/.test(saisie.replace(/\s/g, "")) ? "code" : "code_secours";
  const valide =
    methode === "code"
      ? await verifierCodeUtilisateur(base, session.userId, saisie, maintenantMs)
      : await utiliserCodeSecours(base, session.userId, saisie);

  if (!valide) {
    await noterTentative(base, contexte, session.email, "second_factor", false);
    await journaliser(base, { userId: session.userId, action: "connexion_refusee", contexte, details: { etape: methode } });
    if (await tentativesBloquees(base, contexte.ip, session.email)) {
      await supprimerSession(base, jetonAttente);
      return { ok: false, erreur: MESSAGES.bloque, recommencer: true };
    }
    return { ok: false, erreur: MESSAGES.code, recommencer: false };
  }

  await noterTentative(base, contexte, session.email, "second_factor", true);
  await supprimerSession(base, jetonAttente);
  const jetonSession = await creerSession(base, session.userId, "complete", contexte);
  const details: Record<string, unknown> = { methode };
  if (methode === "code_secours") {
    const [reste] = await lignes<{ n: number }>(
      base,
      "SELECT COUNT(*) AS n FROM recovery_codes WHERE user_id = ? AND used_at IS NULL",
      [session.userId],
    );
    details.codes_restants = Number(reste?.n ?? 0);
  }
  await journaliser(base, { userId: session.userId, action: "connexion", contexte, details });
  return { ok: true, jetonSession };
}
