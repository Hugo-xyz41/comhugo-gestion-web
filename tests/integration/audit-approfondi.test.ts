/** Audit approfondi sur base réelle : clé chiffrée, file d'attente, rapport assemblé, cases cochées, erreurs de l'IA. Site et IA simulés. */
import { randomUUID } from "node:crypto";
import type { Pool } from "mysql2/promise";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { executer, lignes } from "@/lib/db";
import type { OutilIA } from "@/lib/audit/ia";
import {
  auditsApprofondisDuSite, cocherElement, demanderAuditApprofondi, enregistrerCleIA, etatCleIA, lireAuditApprofondi, retirerCleIA, traiterAuditsApprofondis,
} from "@/lib/metier/audit-approfondi";
import { creerClient } from "@/lib/metier/clients";
import { creerSite } from "@/lib/metier/sites";
import { ORIGINE_RESTO, REPONSE_IA, robotRestaurant } from "../exemples/site-restaurant";
import { preparerBase, URL_TEST } from "./base";

const auteur = { userId: randomUUID(), contexte: { ip: "203.0.113.77", userAgent: "vitest" } };
const CLE = "sk-ant-" + "api03-cle-factice-pour-les-tests-0123456789"; // clé factice

function idDe(r: { ok: boolean } & ({ id: string } | { erreur: string })): string {
  if (!r.ok || !("id" in r)) throw new Error(JSON.stringify(r));
  return r.id;
}

describe.skipIf(!URL_TEST)("audit approfondi sur base réelle", () => {
  let pool: Pool;
  let site = "";
  const recus: { cle: string; contenu: string }[] = [];
  const ia: OutilIA = async (r) => {
    recus.push({ cle: r.cle, contenu: r.contenu });
    return { ok: true, json: REPONSE_IA, entree: 40_000, sortie: 8_000, modele: "claude-opus-5-5" };
  };

  beforeAll(async () => {
    pool = await preparerBase();
    const client = idDe(await creerClient(pool, { nom: "La Trattoria", statut: "actif", notes: "" }, auteur));
    site = idDe(await creerSite(pool, client, { nom: "Trattoria", url: `${ORIGINE_RESTO}/`, type_site: "vitrine", contact_principal: "", date_debut: "", type_debut: "", notes: "" }, auteur));
  });
  afterAll(async () => pool?.end());

  it("clé IA : format contrôlé, chiffrée en base, retirable ; sans clé, pas d'audit", async () => {
    expect(await demanderAuditApprofondi(pool, site, auteur)).toMatchObject({ ok: false, erreur: expect.stringContaining("clé de l'IA") });
    expect(await enregistrerCleIA(pool, "pas-une-cle", auteur)).toMatchObject({ ok: false, champs: { cle: expect.any(String) } });
    expect((await enregistrerCleIA(pool, ` ${CLE} `, auteur)).ok).toBe(true);
    const [l] = await lignes<{ value: string }>(pool, "SELECT value FROM app_settings WHERE setting_key = 'ia.anthropic_cle'");
    expect(l.value).not.toContain("sk-ant");
    expect((await etatCleIA(pool)).configuree).toBe(true);
    expect((await retirerCleIA(pool, auteur)).ok).toBe(true);
    expect((await etatCleIA(pool)).configuree).toBe(false);
    expect((await enregistrerCleIA(pool, CLE, auteur)).ok).toBe(true);
  });

  it("audit complet : pages lues, contrôles + IA assemblés, coût, une seule demande à la fois", async () => {
    const id = idDe(await demanderAuditApprofondi(pool, site, auteur));
    expect(await demanderAuditApprofondi(pool, site, auteur)).toMatchObject({ ok: false, erreur: expect.stringContaining("déjà en attente") });
    expect(await traiterAuditsApprofondis(pool, { outils: { robot: robotRestaurant(), ia } })).toEqual({ traites: 1, echecs: 0 });
    expect(recus).toHaveLength(1);
    expect(recus[0].cle).toBe(CLE);
    expect(recus[0].contenu).toContain("=== PAGE 1 : / ===");
    expect(recus[0].contenu).toContain("Constructeur de pages : Divi");
    expect(recus[0].contenu).toContain("Adresse e-mail inutilisable"); // contrôle déjà fait, signalé à l'IA

    const a = (await lireAuditApprofondi(pool, id))!;
    expect(a).toMatchObject({ statut: "termine", pages: 3, coutCentimes: 32, etape: null, erreur: null });
    const c = a.contenu!;
    expect(c.pages).toEqual(["/", "/menus/", "/mentions-legales/"]);
    expect(c.constructeur).toBe("Divi");
    expect(c.items.filter((i) => i.source === "ia").map((i) => i.title)).toEqual(["Accueil : fautes dans l'introduction", "Deux adresses différentes : 3 ou 5 rue du Pont ?"]);
    expect(c.items.some((i) => i.source === "auto" && i.cat === "RGPD")).toBe(true);
    expect(c.seo.find((s) => s.titres)).toMatchObject({ title: "Titres et descriptions pour Google", why: expect.stringContaining("1 titre trop long") });
    expect(c.seo.find((s) => s.donnees)).toMatchObject({ source: "auto" });
    expect(c.seo.find((s) => s.title === "1 image trop lourde")).toBeTruthy();
    expect(c.donnees).toHaveLength(1);
    expect(c.ecartees).toBe(3);
    expect(new Set([...c.items, ...c.seo].map((x) => x.id)).size).toBe(c.items.length + c.seo.length); // identifiants uniques

    // Cases cochées : seulement des éléments du rapport, ajout et retrait, sans doublon.
    expect(await cocherElement(pool, id, "i1", true)).toBe(true);
    expect(await cocherElement(pool, id, "i1", true)).toBe(true);
    expect(await cocherElement(pool, id, "s1", true)).toBe(true);
    expect((await lireAuditApprofondi(pool, id))!.coches).toEqual(["i1", "s1"]);
    expect(await cocherElement(pool, id, "i1", false)).toBe(true);
    expect((await lireAuditApprofondi(pool, id))!.coches).toEqual(["s1"]);
    expect(await cocherElement(pool, id, "inconnu", true)).toBe(false);
    expect(await cocherElement(pool, id, "s1", "oui")).toBe(false);
    expect(await cocherElement(pool, randomUUID(), "s1", true)).toBe(false);
    const [resume] = await auditsApprofondisDuSite(pool, site);
    expect(resume).toMatchObject({ id, faits: 1, elements: c.items.length + c.seo.length });
  });

  it("échecs lisibles : IA en erreur, site injoignable, audit interrompu ; un site archivé n'est pas audité", async () => {
    const id = idDe(await demanderAuditApprofondi(pool, site, auteur));
    const enPanne: OutilIA = async () => ({ ok: false, erreur: "crédit Anthropic épuisé : rechargez-le dans console.anthropic.com › Billing" });
    expect(await traiterAuditsApprofondis(pool, { outils: { robot: robotRestaurant(), ia: enPanne } })).toEqual({ traites: 0, echecs: 1 });
    expect(await lireAuditApprofondi(pool, id)).toMatchObject({ statut: "echec", contenu: null, erreur: "Analyse par l'IA impossible : crédit Anthropic épuisé : rechargez-le dans console.anthropic.com › Billing." });

    const id2 = idDe(await demanderAuditApprofondi(pool, site, auteur));
    const injoignable = { ...robotRestaurant(), lire: async (adresse: string) => ({ ok: false as const, adresse, erreur: "adresse introuvable", duree: 1 }) };
    await traiterAuditsApprofondis(pool, { outils: { robot: injoignable, ia } });
    expect(await lireAuditApprofondi(pool, id2)).toMatchObject({ statut: "echec", erreur: "Site injoignable : adresse introuvable." });

    const id3 = idDe(await demanderAuditApprofondi(pool, site, auteur));
    await executer(pool, "UPDATE deep_audits SET status = 'en_cours' WHERE id = ?", [id3]);
    await traiterAuditsApprofondis(pool, { outils: { robot: robotRestaurant(), ia } });
    expect(await lireAuditApprofondi(pool, id3)).toMatchObject({ statut: "echec", erreur: expect.stringContaining("interrompu") });

    await executer(pool, "UPDATE sites SET archived_at = UTC_TIMESTAMP(3) WHERE id = ?", [site]);
    expect(await demanderAuditApprofondi(pool, site, auteur)).toMatchObject({ ok: false, erreur: expect.stringContaining("archivé") });
  });
});
