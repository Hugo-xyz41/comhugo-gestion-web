/** Search Console sur base réelle (Google simulé) : clé vérifiée puis chiffrée, actualisation des sites, alertes de sitemaps, retrait. */
import { randomUUID } from "node:crypto";
import type { Pool } from "mysql2/promise";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { executer, lignes } from "@/lib/db";
import { oublierJetons } from "@/lib/google/compte-service";
import { creerClient } from "@/lib/metier/clients";
import {
  actualiserSearchConsole, enregistrerCompteSearchConsole, etatSearchConsole, listerSearchConsole, proprietesAccessibles, retirerCompteSearchConsole, searchConsoleDuSite,
} from "@/lib/metier/search-console";
import { creerSite } from "@/lib/metier/sites";
import { lireFicheTechnique } from "@/lib/metier/technique";
import { compteServiceEssai, googleSimule } from "../outils/google-simule";
import { preparerBase, URL_TEST } from "./base";

const auteur = { userId: randomUUID(), contexte: { ip: "203.0.113.47", userAgent: "vitest" } };
const essai = compteServiceEssai();
// 20 mai 2030, 8 h à Paris (après l'heure de l'actualisation quotidienne).
const MATIN = new Date("2030-05-20T06:00:00Z");

function idDe(r: { ok: boolean } & ({ id: string } | { erreur: string; champs?: unknown })): string {
  if (!r.ok || !("id" in r)) throw new Error(JSON.stringify(r));
  return r.id;
}

describe.skipIf(!URL_TEST)("Search Console sur base réelle", () => {
  let pool: Pool;
  let boulangerie: string;
  let garage: string;
  let fleuriste: string;
  const g = googleSimule();

  beforeAll(async () => {
    pool = await preparerBase();
    const client = idDe(await creerClient(pool, { nom: "Martin SARL", statut: "actif", notes: "" }, auteur));
    const site = (nom: string, url: string) => creerSite(pool, client, { nom, url, type_site: "vitrine", contact_principal: "", date_debut: "", type_debut: "", notes: "" }, auteur).then(idDe);
    boulangerie = await site("Boulangerie", "https://www.boulangerie.fr");
    garage = await site("Garage", "https://garage.fr");
    fleuriste = await site("Fleuriste", "https://fleuriste.fr");
    g.proprietes = [
      { siteUrl: "sc-domain:boulangerie.fr", permissionLevel: "siteRestrictedUser" },
      { siteUrl: "https://garage.fr/", permissionLevel: "siteRestrictedUser" },
    ];
    g.refus.set("https://garage.fr/", 403);
    g.sitemaps.set("sc-domain:boulangerie.fr", [{ path: "https://www.boulangerie.fr/sitemap_index.xml", lastDownloaded: "2030-05-18T00:00:00Z", errors: "2", warnings: "0" }]);
  });
  beforeEach(() => oublierJetons());
  afterAll(async () => pool?.end());

  it("non reliée : rien n'est lancé", async () => {
    expect(await etatSearchConsole(pool)).toEqual({ configuree: false, email: null, modifieeLe: null });
    expect(await actualiserSearchConsole(pool, { declenchement: "planifie", appel: g.appel, maintenant: MATIN })).toEqual({ lance: false, raison: "Search Console non reliée" });
  });

  it("clé refusée par Google : rien n'est enregistré ; clé acceptée : chiffrée, jamais en clair, journal", async () => {
    g.refusJeton = { status: 400, corps: { error: "invalid_grant" } };
    expect(await enregistrerCompteSearchConsole(pool, essai.json, auteur, { appel: g.appel })).toMatchObject({ ok: false, champs: { cle: expect.stringMatching(/refuse la clé/) } });
    expect(await enregistrerCompteSearchConsole(pool, "{}", auteur, { appel: g.appel })).toMatchObject({ ok: false, champs: { cle: expect.stringMatching(/service_account/) } });
    expect((await etatSearchConsole(pool)).configuree).toBe(false);
    g.refusJeton = null;
    expect(await enregistrerCompteSearchConsole(pool, essai.json, auteur, { appel: g.appel })).toEqual({ ok: true, email: essai.email, proprietes: 2 });
    const [l] = await lignes<{ value: string }>(pool, "SELECT value FROM app_settings WHERE setting_key = 'searchconsole.compte'");
    expect(l.value).not.toContain("PRIVATE KEY");
    expect(l.value).not.toContain(essai.email);
    expect(await etatSearchConsole(pool)).toMatchObject({ configuree: true, email: essai.email });
    const journal = await lignes<{ details: string }>(pool, "SELECT details FROM activity_log WHERE action = 'search_console_reliee'");
    expect(journal).toHaveLength(1);
    expect(JSON.stringify(journal[0].details)).not.toContain("PRIVATE KEY");
  });

  it("propriétés accessibles et site associé", async () => {
    expect(await proprietesAccessibles(pool, { appel: g.appel })).toEqual({
      ok: true,
      proprietes: [
        { adresse: "sc-domain:boulangerie.fr", droit: "siteRestrictedUser", sites: ["Boulangerie"] },
        { adresse: "https://garage.fr/", droit: "siteRestrictedUser", sites: ["Garage"] },
      ],
    });
  });

  it("actualisation quotidienne : pas avant 6 h, une fois par jour ; données, accès refusé, propriété absente", async () => {
    expect(await actualiserSearchConsole(pool, { declenchement: "planifie", appel: g.appel, maintenant: new Date("2030-05-20T03:00:00Z") })).toEqual({ lance: false, raison: "avant 6 h" });
    expect(await actualiserSearchConsole(pool, { declenchement: "planifie", appel: g.appel, maintenant: MATIN })).toEqual({ lance: true, bilan: { sites: 3, avecDonnees: 1, sansPropriete: 1, erreurs: 1 } });
    expect(await actualiserSearchConsole(pool, { declenchement: "planifie", appel: g.appel, maintenant: MATIN })).toEqual({ lance: false, raison: "déjà fait aujourd'hui" });

    const b = await searchConsoleDuSite(pool, boulangerie);
    expect(b).toMatchObject({ propriete: "sc-domain:boulangerie.fr", erreur: null, donnees: { totaux: { clics: 120 }, totauxPrecedents: { clics: 80 }, periode: { debut: "2030-04-20", fin: "2030-05-17" } } });
    expect(b!.alertes).toEqual([{ niveau: "attention", message: "Sitemap https://www.boulangerie.fr/sitemap_index.xml : 2 erreurs signalées par Google." }]);
    expect(await searchConsoleDuSite(pool, garage)).toMatchObject({ propriete: "https://garage.fr/", donnees: null, erreur: expect.stringMatching(/ajoutez son adresse comme utilisateur/) });
    expect(await searchConsoleDuSite(pool, fleuriste)).toMatchObject({ propriete: null, donnees: null, erreur: expect.stringMatching(/^Aucune propriété/) });

    // L'alerte de sitemap rejoint les alertes techniques du site.
    expect((await lireFicheTechnique(pool, boulangerie)).alertes).toContainEqual({ code: "sitemap", niveau: "attention", message: expect.stringMatching(/2 erreurs/) });
    expect((await listerSearchConsole(pool)).map((s) => [s.siteNom, s.clics])).toEqual([["Boulangerie", 120], ["Fleuriste", null], ["Garage", null]]);

    const [run] = await lignes<{ status: string; trigger_kind: string }>(pool, "SELECT status, trigger_kind FROM job_runs WHERE job = 'search_console'");
    expect(run).toEqual({ status: "reussi", trigger_kind: "planifie" });
  });

  it("actualisation manuelle d'un seul site ; aucun e-mail envoyé", async () => {
    g.sitemaps.set("sc-domain:boulangerie.fr", []);
    expect(await actualiserSearchConsole(pool, { declenchement: "manuel", siteId: boulangerie, appel: g.appel, maintenant: MATIN })).toEqual({ lance: true, bilan: { sites: 1, avecDonnees: 1, sansPropriete: 0, erreurs: 0 } });
    expect((await searchConsoleDuSite(pool, boulangerie))!.alertes).toEqual([{ niveau: "attention", message: expect.stringMatching(/^Aucun sitemap déclaré/) }]);
    expect(await lignes(pool, "SELECT id FROM outbound_emails")).toEqual([]);
  });

  it("retrait : clé et données effacées", async () => {
    await retirerCompteSearchConsole(pool, auteur);
    expect((await etatSearchConsole(pool)).configuree).toBe(false);
    expect(await lignes(pool, "SELECT site_id FROM search_console_sites")).toEqual([]);
    expect((await lireFicheTechnique(pool, boulangerie)).alertes.some((a) => a.code === "sitemap")).toBe(false);
    await executer(pool, "DELETE FROM job_runs WHERE job = 'search_console'");
  });
});
