import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { ipInterne } from "@/lib/seo/robot";

/**
 * Lecture d'une page d'accueil pour la surveillance : une seule visite, redirections suivies (5 au plus),
 * corps limité, adresses du réseau interne refusées. Aucune protection n'est contournée.
 */

export type Visite =
  | { ok: true; statut: number; urlFinale: string; redirections: string[]; duree: number; corps: string }
  | { ok: false; erreur: string; duree: number; urlFinale: string; redirections: string[] };

export type Lecteur = (adresse: string, options: { agent: "surveillance" | "google" }) => Promise<Visite>;

export const AGENTS = {
  surveillance: "Mozilla/5.0 (compatible; ComHugoSurveillance/1.0; surveillance des sites clients de Com'Hugo)",
  // Comparaison avec ce que voit Google : certains piratages n'affichent leur contenu qu'au robot de Google.
  google: "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)",
} as const;

const DELAI_MS = 15_000;
const POIDS_MAX = 1_500_000;
const REDIRECTIONS_MAX = 5;

/** Adresses réservées aux essais : jamais interrogées (données de test de la préproduction). */
export function adresseEssai(adresse: string): boolean {
  try {
    const hote = new URL(adresse).hostname.toLowerCase();
    return /\.(example|test|invalid|localhost)$/.test(hote) || /(^|\.)example\.(com|net|org)$/.test(hote) || hote === "localhost";
  } catch {
    return true;
  }
}

async function hotePublic(hote: string): Promise<boolean> {
  try {
    const adresses = isIP(hote) ? [{ address: hote }] : await lookup(hote, { all: true });
    return adresses.length > 0 && adresses.every((a) => !ipInterne(a.address));
  } catch {
    return false;
  }
}

const ERREURS: Record<string, string> = {
  ENOTFOUND: "nom de domaine introuvable",
  EAI_AGAIN: "nom de domaine introuvable (DNS)",
  ECONNREFUSED: "connexion refusée par le serveur",
  ECONNRESET: "connexion coupée par le serveur",
  ETIMEDOUT: "pas de réponse du serveur",
  CERT_HAS_EXPIRED: "certificat SSL expiré",
  ERR_TLS_CERT_ALTNAME_INVALID: "certificat SSL établi pour une autre adresse",
  DEPTH_ZERO_SELF_SIGNED_CERT: "certificat SSL non reconnu (auto-signé)",
  SELF_SIGNED_CERT_IN_CHAIN: "certificat SSL non reconnu (auto-signé)",
  UNABLE_TO_VERIFY_LEAF_SIGNATURE: "chaîne de certificat SSL incomplète",
};

async function visiteReelle(adresse: string, options: { agent: "surveillance" | "google" }): Promise<Visite> {
  const debut = performance.now();
  const duree = () => Math.round(performance.now() - debut);
  const redirections: string[] = [];
  let courante = adresse;
  for (let saut = 0; saut <= REDIRECTIONS_MAX; saut++) {
    let url: URL;
    try {
      url = new URL(courante);
    } catch {
      return { ok: false, erreur: "adresse invalide", duree: duree(), urlFinale: courante, redirections };
    }
    if (url.protocol !== "http:" && url.protocol !== "https:") return { ok: false, erreur: "adresse invalide", duree: duree(), urlFinale: courante, redirections };
    if (!(await hotePublic(url.hostname))) return { ok: false, erreur: "nom de domaine introuvable", duree: duree(), urlFinale: courante, redirections };
    try {
      const reponse = await fetch(url, {
        redirect: "manual",
        signal: AbortSignal.timeout(DELAI_MS),
        headers: { "User-Agent": AGENTS[options.agent], Accept: "text/html,application/xhtml+xml;q=0.9,*/*;q=0.5", "Accept-Language": "fr-FR,fr;q=0.9" },
      });
      const emplacement = reponse.headers.get("location");
      if (reponse.status >= 300 && reponse.status < 400 && emplacement) {
        await reponse.body?.cancel().catch(() => undefined);
        courante = new URL(emplacement, url).href;
        redirections.push(courante);
        continue;
      }
      let corps = "";
      if (reponse.body) {
        const lecteur = reponse.body.getReader();
        const morceaux: Uint8Array[] = [];
        let total = 0;
        for (;;) {
          const { done, value } = await lecteur.read();
          if (done) break;
          total += value.byteLength;
          morceaux.push(value);
          if (total > POIDS_MAX) {
            await lecteur.cancel();
            break;
          }
        }
        corps = Buffer.concat(morceaux).toString("utf8");
      }
      return { ok: true, statut: reponse.status, urlFinale: url.href, redirections, duree: duree(), corps };
    } catch (erreur) {
      const e = erreur as { name?: string; cause?: { code?: string } };
      const code = e.cause?.code;
      const raison = e.name === "TimeoutError" ? "pas de réponse en 15 secondes" : (code && ERREURS[code]) || (code ? `connexion impossible (${code})` : "connexion impossible");
      return { ok: false, erreur: raison, duree: duree(), urlFinale: courante, redirections };
    }
  }
  return { ok: false, erreur: "trop de redirections (boucle ?)", duree: duree(), urlFinale: courante, redirections };
}

export const LECTEUR_REEL: Lecteur = visiteReelle;
