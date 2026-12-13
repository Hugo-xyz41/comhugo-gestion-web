import nodemailer, { type Transporter } from "nodemailer";
import type { Environnement } from "@/lib/env";

/**
 * Règles de sécurité de l'envoi, vérifiées AVANT chaque message (voir docs/02-environnements.md) :
 *   - production    : envoi réel au destinataire choisi, copie cachée à Hugo ;
 *   - préproduction : le message part UNIQUEMENT à l'adresse de test EMAIL_REDIRECTION (objet préfixé), sans copie ;
 *   - développement, environnement inconnu ou adresse de test absente : rien ne part.
 */

export type Destination =
  | { ok: true; a: string; cci: string | null; prefixeObjet: string; redirige: boolean }
  | { ok: false; raison: string };

export function destinationEnvoi(p: {
  environnement: string | undefined;
  redirection: string | undefined;
  destinataire: string;
  copieCachee: string | null;
}): Destination {
  const env = p.environnement as Environnement | undefined;
  if (env === "production") {
    const cci = p.copieCachee && p.copieCachee !== p.destinataire ? p.copieCachee : null;
    return { ok: true, a: p.destinataire, cci, prefixeObjet: "", redirige: false };
  }
  if (env === "preproduction") {
    if (!p.redirection) return { ok: false, raison: "Préproduction : aucune adresse de test n'est configurée (EMAIL_REDIRECTION), rien n'est envoyé." };
    return { ok: true, a: p.redirection, cci: null, prefixeObjet: "[PRÉPROD] ", redirige: true };
  }
  if (env === "development") return { ok: false, raison: "Environnement de développement : aucun e-mail n'est jamais envoyé." };
  return { ok: false, raison: "Environnement inconnu : aucun e-mail n'est envoyé." };
}

export type ParametresSmtp = {
  hote: string;
  port: number;
  chiffre: boolean;
  utilisateur: string;
  motDePasse: string;
};

/** Connexion au serveur SMTP. Chiffrement obligatoire : TLS dès la connexion (465) ou STARTTLS exigé (587). */
export function creerTransport(p: ParametresSmtp): Transporter {
  return nodemailer.createTransport({
    host: p.hote,
    port: p.port,
    secure: p.chiffre,
    requireTLS: !p.chiffre,
    auth: { user: p.utilisateur, pass: p.motDePasse },
    connectionTimeout: 15_000,
    greetingTimeout: 15_000,
    socketTimeout: 45_000,
    tls: { minVersion: "TLSv1.3", servername: p.hote }, // le serveur de Com'Hugo accepte TLS 1.3 (vérifié le 13/12/2026)
  });
}

/**
 * Issue d'un échec SMTP :
 *   - « erreur »     : le message n'a certainement pas été accepté (connexion, identifiants, adresse refusée) → on peut réessayer ;
 *   - « a_verifier » : l'échec est survenu pendant ou après la transmission du message ; il est peut-être parti.
 *     Aucune nouvelle tentative automatique : Hugo vérifie dans sa messagerie (copie cachée) avant de renvoyer.
 */
export function issueEchec(erreur: unknown): "erreur" | "a_verifier" {
  const e = (erreur ?? {}) as { code?: string; command?: string };
  const avantMessage = ["EAUTH", "ECONNECTION", "EDNS", "ETLS", "EENVELOPE", "ECONFIG", "EMESSAGE", "ENOAUTH"];
  if (e.code && avantMessage.includes(e.code)) return "erreur";
  const commande = (e.command ?? "").toUpperCase();
  if (/^(CONN|EHLO|HELO|LHLO|STARTTLS|AUTH|MAIL FROM|RCPT TO)/.test(commande)) return "erreur";
  return "a_verifier";
}

/** Message d'erreur lisible, sans jamais reprendre un mot de passe. */
export function messageEchec(erreur: unknown): string {
  const e = (erreur ?? {}) as { code?: string; responseCode?: number; response?: string; message?: string };
  const explications: Record<string, string> = {
    EAUTH: "identifiant ou mot de passe SMTP refusé",
    ENOAUTH: "identifiants SMTP manquants",
    ECONNECTION: "connexion au serveur SMTP impossible",
    EDNS: "serveur SMTP introuvable",
    ETLS: "échec du chiffrement de la connexion",
    ETIMEDOUT: "le serveur SMTP n'a pas répondu à temps",
    EENVELOPE: "adresse refusée",
  };
  const base = (e.code && explications[e.code]) || "échec de l'envoi";
  const detail = (e.response ?? e.message ?? "").replace(/\s+/g, " ").trim().slice(0, 300);
  return `${base}${detail ? ` (${detail})` : ""}`.slice(0, 500);
}
