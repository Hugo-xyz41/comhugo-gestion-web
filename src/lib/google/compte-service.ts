import { createPrivateKey, createSign } from "node:crypto";

/**
 * Connexion à une API Google avec un « compte de service » (fichier de clé JSON créé par Hugo dans Google Cloud).
 * Jeton d'accès obtenu en signant une assertion JWT (RS256) avec la clé privée du compte : aucune bibliothèque Google.
 * Le compte n'a que les droits que Hugo lui donne (ici : lecture seule sur les propriétés Search Console où il l'ajoute).
 */

export type CompteService = { email: string; clePrivee: string; projet: string | null; cleId: string | null };

export const ADRESSE_JETON = "https://oauth2.googleapis.com/token";
export const PORTEE_SEARCH_CONSOLE = "https://www.googleapis.com/auth/webmasters.readonly";

/** Lit et vérifie le fichier de clé collé par Hugo. Renvoie une erreur lisible plutôt qu'une exception. */
export function lireCompteService(texte: string): { ok: true; compte: CompteService } | { ok: false; erreur: string } {
  let donnees: Record<string, unknown>;
  try {
    const v = JSON.parse(texte.trim());
    if (!v || typeof v !== "object" || Array.isArray(v)) throw new Error();
    donnees = v as Record<string, unknown>;
  } catch {
    return { ok: false, erreur: "Ce n'est pas un fichier de clé JSON : collez tout le contenu du fichier téléchargé (de « { » à « } »)." };
  }
  if (donnees.type !== "service_account")
    return { ok: false, erreur: "Ce fichier n'est pas la clé d'un compte de service (le champ « type » doit valoir « service_account »)." };
  const email = typeof donnees.client_email === "string" ? donnees.client_email.trim() : "";
  const cle = typeof donnees.private_key === "string" ? donnees.private_key : "";
  if (!/^[^@\s]+@[^@\s]+\.iam\.gserviceaccount\.com$/.test(email)) return { ok: false, erreur: "Adresse du compte de service absente ou inattendue (« client_email »)." };
  try {
    const k = createPrivateKey(cle);
    if (k.asymmetricKeyType !== "rsa") throw new Error();
  } catch {
    return { ok: false, erreur: "Clé privée absente ou illisible (« private_key »). Téléchargez une nouvelle clé JSON." };
  }
  return {
    ok: true,
    compte: {
      email,
      clePrivee: cle,
      projet: typeof donnees.project_id === "string" ? donnees.project_id : null,
      cleId: typeof donnees.private_key_id === "string" ? donnees.private_key_id : null,
    },
  };
}

const base64url = (b: Buffer | string) => Buffer.from(b).toString("base64url");

/** Assertion JWT signée (RS256), valable une heure. */
export function assertion(compte: CompteService, portee: string, maintenant = new Date()): string {
  const iat = Math.floor(maintenant.getTime() / 1000);
  const entete = base64url(JSON.stringify({ alg: "RS256", typ: "JWT", ...(compte.cleId ? { kid: compte.cleId } : {}) }));
  const contenu = base64url(JSON.stringify({ iss: compte.email, scope: portee, aud: ADRESSE_JETON, iat, exp: iat + 3600 }));
  const signature = createSign("RSA-SHA256").update(`${entete}.${contenu}`).sign(compte.clePrivee);
  return `${entete}.${contenu}.${base64url(signature)}`;
}

export type Appel = (adresse: string, init: { method: "GET" | "POST"; headers: Record<string, string>; body?: string }) => Promise<{ status: number; json: () => Promise<unknown> }>;

export const APPEL_REEL: Appel = (adresse, init) => fetch(adresse, { ...init, signal: AbortSignal.timeout(20_000) });

/** Traduction des refus de Google en phrases utiles. */
export function erreurGoogle(statut: number, corps: unknown): string {
  const e = (corps as { error?: unknown; error_description?: unknown } | null) ?? {};
  const message =
    typeof e.error_description === "string" ? e.error_description
    : typeof e.error === "string" ? e.error
    : typeof (e.error as { message?: unknown } | undefined)?.message === "string" ? (e.error as { message: string }).message
    : "";
  const code = typeof e.error === "string" ? e.error : "";
  if (statut === 401 || /invalid_grant|invalid_client|unauthorized_client/i.test(code) || /account not found|invalid jwt signature/i.test(message))
    return "Google refuse la clé du compte de service (clé supprimée ou désactivée ?). Créez une nouvelle clé JSON et collez-la à nouveau.";
  if (statut === 403 && /has not been used|is disabled|SERVICE_DISABLED/i.test(message))
    return "L'API Google Search Console n'est pas activée dans votre projet Google Cloud (API et services › Bibliothèque › « Google Search Console API » › Activer).";
  if (statut === 403) return "Le compte de service n'a pas accès à cette propriété : ajoutez son adresse comme utilisateur dans la Search Console.";
  if (statut === 429) return "Quota Google dépassé pour aujourd'hui ; nouvel essai demain.";
  return `Google a répondu ${statut}${message ? ` : ${message.slice(0, 200).replace(/\.+$/, "")}` : ""}.`;
}

/** Jeton d'accès (gardé en mémoire 50 minutes). */
const jetons = new Map<string, { jeton: string; expire: number }>();

export async function jetonAcces(compte: CompteService, portee: string, appel: Appel = APPEL_REEL, maintenant = new Date()): Promise<{ ok: true; jeton: string } | { ok: false; erreur: string }> {
  const cle = `${compte.email}|${compte.cleId}|${portee}`;
  const garde = jetons.get(cle);
  if (garde && garde.expire > maintenant.getTime()) return { ok: true, jeton: garde.jeton };
  let r: Awaited<ReturnType<Appel>>;
  try {
    r = await appel(ADRESSE_JETON, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: assertion(compte, portee, maintenant) }).toString(),
    });
  } catch {
    return { ok: false, erreur: "Google ne répond pas (connexion impossible) ; nouvel essai plus tard." };
  }
  const corps = await r.json().catch(() => null);
  const jeton = (corps as { access_token?: unknown } | null)?.access_token;
  if (r.status !== 200 || typeof jeton !== "string") return { ok: false, erreur: erreurGoogle(r.status, corps) };
  jetons.set(cle, { jeton, expire: maintenant.getTime() + 50 * 60_000 });
  return { ok: true, jeton };
}

/** Pour les essais : oublie les jetons gardés en mémoire. */
export function oublierJetons() {
  jetons.clear();
}
