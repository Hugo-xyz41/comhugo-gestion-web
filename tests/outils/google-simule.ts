/** Google simulé pour les essais : clé de compte de service générée à la volée (jamais de vraie clé), API Search Console factice. */
import { createVerify, generateKeyPairSync } from "node:crypto";
import type { Appel } from "@/lib/google/compte-service";

export function compteServiceEssai(email = "comhugo-search-console@projet-essai.iam.gserviceaccount.com") {
  const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const json = JSON.stringify({
    type: "service_account",
    project_id: "projet-essai",
    private_key_id: "cle-essai-1",
    private_key: privateKey.export({ type: "pkcs8", format: "pem" }).toString(),
    client_email: email,
    token_uri: "https://oauth2.googleapis.com/token",
  });
  return { json, publicKey, email };
}

export type GoogleSimule = {
  appel: Appel;
  appels: { adresse: string; corps: unknown; auth: string | undefined }[];
  proprietes: { siteUrl: string; permissionLevel: string }[];
  /** Réponse forcée pour la demande de jeton (ex. 400 invalid_grant). */
  refusJeton: { status: number; corps: unknown } | null;
  /** Statut forcé pour une propriété (ex. 403). */
  refus: Map<string, number>;
  sitemaps: Map<string, unknown[]>;
};

/** Vérifie la signature de l'assertion JWT envoyée à Google avec la clé publique. */
export function signatureValide(assertion: string, cle: ReturnType<typeof compteServiceEssai>["publicKey"]): boolean {
  const [e, c, sig] = assertion.split(".");
  return createVerify("RSA-SHA256").update(`${e}.${c}`).verify(cle, Buffer.from(sig, "base64url"));
}

export function googleSimule(): GoogleSimule {
  const g: GoogleSimule = { appels: [], proprietes: [], refusJeton: null, refus: new Map(), sitemaps: new Map(), appel: async () => ({ status: 500, json: async () => null }) };
  g.appel = async (adresse, init) => {
    const corps = init.body ? (init.headers["Content-Type"] === "application/json" ? JSON.parse(init.body) : Object.fromEntries(new URLSearchParams(init.body))) : undefined;
    g.appels.push({ adresse, corps, auth: init.headers.Authorization });
    const repondre = (status: number, json: unknown) => ({ status, json: async () => json });
    if (adresse === "https://oauth2.googleapis.com/token") return g.refusJeton ? repondre(g.refusJeton.status, g.refusJeton.corps) : repondre(200, { access_token: "jeton-essai", expires_in: 3600 });
    if (init.headers.Authorization !== "Bearer jeton-essai") return repondre(401, { error: { message: "no token" } });
    const m = /^https:\/\/www\.googleapis\.com\/webmasters\/v3\/sites(?:\/([^/]+)\/(searchAnalytics\/query|sitemaps))?$/.exec(adresse);
    if (!m) return repondre(404, null);
    if (!m[1]) return repondre(200, { siteEntry: g.proprietes });
    const propriete = decodeURIComponent(m[1]);
    if (g.refus.has(propriete)) return repondre(g.refus.get(propriete)!, { error: { message: "User does not have sufficient permission" } });
    if (m[2] === "sitemaps") return repondre(200, g.sitemaps.has(propriete) ? { sitemap: g.sitemaps.get(propriete) } : {});
    const q = corps as { startDate: string; dimensions?: string[] };
    const ancien = q.startDate < "2030-04-01";
    if (!q.dimensions) return repondre(200, { rows: [{ clicks: ancien ? 80 : 120, impressions: ancien ? 4000 : 5000, ctr: ancien ? 0.02 : 0.024, position: ancien ? 14.2 : 11.5 }] });
    if (q.dimensions[0] === "query") return repondre(200, { rows: [{ keys: ["boulangerie tours"], clicks: 40, impressions: 900, ctr: 0.044, position: 3.2 }, { keys: ["pain bio tours"], clicks: 12, impressions: 300, ctr: 0.04, position: 6.8 }] });
    return repondre(200, { rows: [{ keys: [`${propriete.replace("sc-domain:", "https://")}/`], clicks: 90, impressions: 3000, ctr: 0.03, position: 8 }] });
  };
  return g;
}
