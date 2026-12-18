/** Rapport complet sur base réelle : audit SEO (site, Google et correcteur simulés), rapport enregistré, cases cochées. */
import { randomUUID } from "node:crypto";
import type { Pool } from "mysql2/promise";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { creerClient } from "@/lib/metier/clients";
import { executer } from "@/lib/db";
import { auditsDuSite, cocherRapport, demanderAudit, lireAudit, lireRapport, purgerRapports, traiterFile } from "@/lib/metier/seo";
import { creerSite } from "@/lib/metier/sites";
import { correcteurSimule, ORIGINE_RESTO, robotRestaurant } from "../exemples/site-restaurant";
import { preparerBase, URL_TEST } from "./base";

const auteur = { userId: randomUUID(), contexte: { ip: "203.0.113.77", userAgent: "vitest" } };

function idDe(r: { ok: boolean } & ({ id: string } | { erreur: string })): string {
  if (!r.ok || !("id" in r)) throw new Error(JSON.stringify(r));
  return r.id;
}

describe.skipIf(!URL_TEST)("rapport complet de l'audit SEO sur base réelle", () => {
  let pool: Pool;
  let site = "";
  beforeAll(async () => {
    pool = await preparerBase();
    const client = idDe(await creerClient(pool, { nom: "La Trattoria", statut: "actif", notes: "" }, auteur));
    site = idDe(await creerSite(pool, client, { nom: "Trattoria", url: `${ORIGINE_RESTO}/`, type_site: "vitrine", contact_principal: "", date_debut: "", type_debut: "", notes: "" }, auteur));
  });
  afterAll(async () => pool?.end());

  it("un seul audit : notes SEO et rapport complet à cocher", async () => {
    const id = idDe(await demanderAudit(pool, site, auteur));
    const envois: string[] = [];
    const bilan = await traiterFile(pool, { outils: { robot: robotRestaurant(), pagespeed: async () => ({ ok: false, erreur: "clé absente" }), orthographe: correcteurSimule(envois) } });
    expect(bilan).toEqual({ traites: 1, echecs: 0 });
    expect(envois).toHaveLength(1);
    const a = (await lireAudit(pool, id))!;
    expect(a).toMatchObject({ statut: "termine", rapport: true });
    expect((await auditsDuSite(pool, site))[0].rapport).toBe(true);

    const r = (await lireRapport(pool, id))!;
    const c = r.contenu;
    expect(c.site).toEqual({ nom: "Trattoria", url: ORIGINE_RESTO });
    expect(c.notes.globale).toBe(a.notes.globale);
    const titres = c.items.map((i) => i.title);
    expect(titres).toEqual(expect.arrayContaining([
      "Adresse e-mail inutilisable : trattoria@ex.comgmail.com",
      "Le bouton « 02 54 00 00 01 » appelle un autre numéro (02 54 00 00 02)",
      "Deux adresses différentes : 5 ou 3 rue du Pont ?",
      "Texte d'exemple oublié sur le site",
      "2 fautes à corriger : Accueil",
    ]));
    expect(c.items.slice(0, 3).every((i) => i.prio === "urgent")).toBe(true);
    expect(c.seo.find((s) => s.titres)).toBeTruthy();
    expect(c.titles.find((t) => t.page === "/")).toMatchObject({ new: expect.stringContaining("Montrichard") });
    expect(c.seo.find((s) => s.donnees)).toBeTruthy();
    expect(c.donnees[0].code).toContain('"addressLocality": "Montrichard"');
    expect(c.resume).toContain("2 fautes d'orthographe");
    expect(new Set([...c.items, ...c.seo].map((x) => x.id)).size).toBe(c.items.length + c.seo.length);

    // Cases cochées : seulement des éléments du rapport, ajout et retrait, sans doublon.
    expect(await cocherRapport(pool, id, "i1", true)).toBe(true);
    expect(await cocherRapport(pool, id, "i1", true)).toBe(true);
    expect(await cocherRapport(pool, id, "s1", true)).toBe(true);
    expect((await lireRapport(pool, id))!.coches).toEqual(["i1", "s1"]);
    expect(await cocherRapport(pool, id, "i1", false)).toBe(true);
    expect((await lireRapport(pool, id))!.coches).toEqual(["s1"]);
    expect(await cocherRapport(pool, id, "inconnu", true)).toBe(false);
    expect(await cocherRapport(pool, id, "s1", "oui")).toBe(false);
    expect(await cocherRapport(pool, randomUUID(), "s1", true)).toBe(false);
  });

  it("correcteur indisponible : l'audit aboutit quand même et le rapport le dit", async () => {
    const id = idDe(await demanderAudit(pool, site, auteur));
    await traiterFile(pool, { outils: { robot: robotRestaurant(), pagespeed: async () => ({ ok: false, erreur: "clé absente" }), orthographe: async () => ({ ok: false, erreur: "correcteur injoignable" }) } });
    const r = (await lireRapport(pool, id))!;
    expect(r.contenu.remarques).toEqual(["Orthographe non vérifiée : correcteur injoignable. Relancez l'audit plus tard."]);
    expect(r.contenu.items.some((i) => i.cat === "Orthographe")).toBe(false);
    expect(r.coches).toEqual([]);
  });

  it("rapport et cases cochées effacés au bout d'un an, notes SEO gardées", async () => {
    const id = idDe(await demanderAudit(pool, site, auteur));
    await traiterFile(pool, { outils: { robot: robotRestaurant(), pagespeed: async () => ({ ok: false, erreur: "clé absente" }) } });
    await cocherRapport(pool, id, "i1", true);
    const maintenant = new Date("2027-06-01T10:00:00Z");
    await executer(pool, "UPDATE seo_audits SET finished_at = ? WHERE id = ?", [new Date("2026-06-02T10:00:00Z"), id]);
    expect(await purgerRapports(pool, maintenant)).toBe(0); // 364 jours : encore gardé
    await executer(pool, "UPDATE seo_audits SET finished_at = ? WHERE id = ?", [new Date("2026-05-31T10:00:00Z"), id]);
    expect(await purgerRapports(pool, maintenant)).toBeGreaterThanOrEqual(1);
    expect(await lireRapport(pool, id)).toBeNull();
    const a = (await lireAudit(pool, id))!;
    expect(a).toMatchObject({ statut: "termine", rapport: false });
    expect(a.notes.globale).not.toBeNull();
    expect(await purgerRapports(pool, maintenant)).toBe(0);
  });
});
