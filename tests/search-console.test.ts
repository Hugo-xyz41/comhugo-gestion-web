/** Google Search Console : fichier de clé, signature du jeton, choix de la propriété, périodes, sitemaps (sans réseau). */
import { beforeEach, describe, expect, it } from "vitest";
import { assertion, jetonAcces, lireCompteService, oublierJetons, PORTEE_SEARCH_CONSOLE } from "@/lib/google/compte-service";
import { alertesSitemaps, choisirPropriete, periodes, SearchConsole, versSitemaps } from "@/lib/google/search-console";
import { compteServiceEssai, googleSimule, signatureValide } from "./outils/google-simule";

const essai = compteServiceEssai();
const compte = (() => {
  const r = lireCompteService(essai.json);
  if (!r.ok) throw new Error(r.erreur);
  return r.compte;
})();

beforeEach(() => oublierJetons());

describe("fichier de clé du compte de service", () => {
  it("accepté : adresse, projet, identifiant de clé", () => {
    expect(compte).toMatchObject({ email: essai.email, projet: "projet-essai", cleId: "cle-essai-1" });
  });
  it("refusé avec une explication : pas du JSON, autre type, adresse ou clé invalide", () => {
    expect(lireCompteService("AIza-pas-un-fichier")).toMatchObject({ ok: false, erreur: expect.stringMatching(/fichier de clé JSON/) });
    expect(lireCompteService(JSON.stringify({ type: "authorized_user" }))).toMatchObject({ ok: false, erreur: expect.stringMatching(/service_account/) });
    const o = JSON.parse(essai.json);
    expect(lireCompteService(JSON.stringify({ ...o, client_email: "hugo@gmail.com" }))).toMatchObject({ ok: false, erreur: expect.stringMatching(/client_email/) });
    expect(lireCompteService(JSON.stringify({ ...o, private_key: "-----BEGIN PRIVATE KEY-----\nabc\n-----END PRIVATE KEY-----" }))).toMatchObject({ ok: false, erreur: expect.stringMatching(/Clé privée/) });
  });
});

describe("jeton d'accès", () => {
  it("assertion JWT RS256 signée par la clé du compte, portée lecture seule, valable une heure", () => {
    const a = assertion(compte, PORTEE_SEARCH_CONSOLE, new Date("2030-05-20T08:00:00Z"));
    expect(signatureValide(a, essai.publicKey)).toBe(true);
    const [entete, contenu] = a.split(".").slice(0, 2).map((p) => JSON.parse(Buffer.from(p, "base64url").toString()));
    expect(entete).toEqual({ alg: "RS256", typ: "JWT", kid: "cle-essai-1" });
    expect(contenu).toEqual({ iss: essai.email, scope: "https://www.googleapis.com/auth/webmasters.readonly", aud: "https://oauth2.googleapis.com/token", iat: 1905494400, exp: 1905498000 });
  });
  it("jeton gardé en mémoire (une seule demande) ; refus de Google expliqué", async () => {
    const g = googleSimule();
    expect(await jetonAcces(compte, PORTEE_SEARCH_CONSOLE, g.appel)).toEqual({ ok: true, jeton: "jeton-essai" });
    await jetonAcces(compte, PORTEE_SEARCH_CONSOLE, g.appel);
    expect(g.appels).toHaveLength(1);
    expect(signatureValide((g.appels[0].corps as { assertion: string }).assertion, essai.publicKey)).toBe(true);
    oublierJetons();
    g.refusJeton = { status: 400, corps: { error: "invalid_grant", error_description: "Invalid JWT Signature." } };
    expect(await jetonAcces(compte, PORTEE_SEARCH_CONSOLE, g.appel)).toMatchObject({ ok: false, erreur: expect.stringMatching(/refuse la clé/) });
  });
});

describe("propriété d'un site", () => {
  const P = (adresse: string, droit = "siteRestrictedUser") => ({ adresse, droit });
  it("préfixe d'URL de même origine d'abord (www ou non), puis domaine ; accès non vérifié ignoré", () => {
    const liste = [P("sc-domain:boulangerie.fr"), P("http://boulangerie.fr/"), P("https://www.boulangerie.fr/"), P("https://autre.fr/")];
    expect(choisirPropriete("https://www.boulangerie.fr", liste)?.adresse).toBe("https://www.boulangerie.fr/");
    expect(choisirPropriete("https://boulangerie.fr/", liste)?.adresse).toBe("https://www.boulangerie.fr/");
    expect(choisirPropriete("https://boutique.boulangerie.fr", liste)?.adresse).toBe("sc-domain:boulangerie.fr");
    expect(choisirPropriete("https://garage.fr", liste)).toBeNull();
    expect(choisirPropriete("https://garage.fr", [P("sc-domain:garage.fr", "siteUnverifiedUser")])).toBeNull();
    expect(choisirPropriete("https://pasboulangerie.fr", [P("sc-domain:boulangerie.fr")])).toBeNull();
  });
});

describe("périodes et sitemaps", () => {
  it("28 jours s'arrêtant 3 jours avant aujourd'hui, puis les 28 précédents", () => {
    expect(periodes("2030-05-20")).toEqual({ actuelle: { debut: "2030-04-20", fin: "2030-05-17" }, precedente: { debut: "2030-03-23", fin: "2030-04-19" } });
  });
  it("lecture des sitemaps de Google et alertes", () => {
    const s = versSitemaps({ sitemap: [
      { path: "https://b.fr/sitemap_index.xml", lastSubmitted: "2030-01-02T10:00:00Z", lastDownloaded: "2030-05-18T03:00:00Z", isPending: false, isSitemapsIndex: true, errors: "0", warnings: "2", contents: [{ type: "web", submitted: "42", indexed: "0" }] },
      { path: "https://b.fr/vieux.xml", isPending: false, errors: "3", warnings: "0" },
    ] });
    expect(s[0]).toEqual({ adresse: "https://b.fr/sitemap_index.xml", envoyeLe: "2030-01-02", luLe: "2030-05-18", enAttente: false, index: true, erreurs: 0, avertissements: 2, urlsEnvoyees: 42 });
    expect(alertesSitemaps(s).map((a) => [a.niveau, a.message])).toEqual([
      ["info", "Sitemap https://b.fr/sitemap_index.xml : 2 avertissements de Google."],
      ["attention", "Sitemap https://b.fr/vieux.xml : 3 erreurs signalées par Google."],
      ["info", "Sitemap https://b.fr/vieux.xml : jamais lu par Google."],
    ]);
    expect(alertesSitemaps([])).toEqual([{ niveau: "attention", message: expect.stringMatching(/^Aucun sitemap déclaré/) }]);
  });
});

describe("données d'un site", () => {
  it("recherches 28 jours et précédents, requêtes, pages, sitemaps ; un accès refusé est expliqué", async () => {
    const g = googleSimule();
    g.sitemaps.set("sc-domain:boulangerie.fr", [{ path: "https://boulangerie.fr/sitemap.xml", lastDownloaded: "2030-05-18T00:00:00Z", errors: "0", warnings: "0" }]);
    const r = await new SearchConsole(compte, g.appel).donnees("sc-domain:boulangerie.fr", "2030-05-20");
    if (!r.ok) throw new Error(r.erreur);
    expect(r.donnees).toMatchObject({
      propriete: "sc-domain:boulangerie.fr",
      totaux: { clics: 120, impressions: 5000, ctr: 0.024, position: 11.5 },
      totauxPrecedents: { clics: 80, impressions: 4000 },
      requetes: [{ cle: "boulangerie tours", clics: 40 }, { cle: "pain bio tours" }],
      pages: [{ cle: "https://boulangerie.fr/", clics: 90 }],
      sitemaps: [{ adresse: "https://boulangerie.fr/sitemap.xml", luLe: "2030-05-18" }],
    });
    const requete = g.appels.find((a) => a.adresse.endsWith("/searchAnalytics/query") && (a.corps as { dimensions?: string[] }).dimensions?.[0] === "query")!;
    expect(requete.adresse).toBe("https://www.googleapis.com/webmasters/v3/sites/sc-domain%3Aboulangerie.fr/searchAnalytics/query");
    expect(requete.corps).toMatchObject({ startDate: "2030-04-20", endDate: "2030-05-17", rowLimit: 10 });
    g.refus.set("https://garage.fr/", 403);
    expect(await new SearchConsole(compte, g.appel).donnees("https://garage.fr/", "2030-05-20")).toMatchObject({ ok: false, erreur: expect.stringMatching(/ajoutez son adresse comme utilisateur/) });
  });

});
