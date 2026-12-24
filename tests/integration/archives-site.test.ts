/** Dates de la dernière archive d'un site (serveur, ordinateur), sur base réelle. */
import { randomUUID } from "node:crypto";
import type { Pool } from "mysql2/promise";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { lignes } from "@/lib/db";
import { noterArchive } from "@/lib/metier/archives-site";
import { creerClient } from "@/lib/metier/clients";
import { historiqueClient } from "@/lib/metier/historique";
import { archiverSite, creerSite, lireSite, modifierSite } from "@/lib/metier/sites";
import { preparerBase, URL_TEST } from "./base";

const auteur = { userId: randomUUID(), contexte: { ip: "203.0.113.53", userAgent: "vitest" } };
const JOUR = "2030-05-20";

describe.skipIf(!URL_TEST)("dernière archive d'un site", () => {
  let pool: Pool;
  let client: string;
  let site: string;
  let rattache: string;
  const champs = (nom: string, url: string, reseau = "") => ({ nom, url, type_site: "vitrine", contact_principal: "", date_debut: "", type_debut: "", notes: "", reseau });
  const creer = async (nom: string, url: string, reseau = "") => {
    const s = await creerSite(pool, client, champs(nom, url, reseau), auteur);
    if (!s.ok) throw new Error(s.erreur);
    return s.id;
  };
  const archives = async (id: string) => (await lireSite(pool, id))!.archives;
  beforeAll(async () => {
    pool = await preparerBase();
    const c = await creerClient(pool, { nom: "Martin", statut: "actif", notes: "" }, auteur);
    if (!c.ok) throw new Error(c.erreur);
    client = c.id;
    site = await creer("Boulangerie", "https://boulangerie.example");
    rattache = await creer("Boulangerie Tours", "https://boulangerie.example/tours", site);
  });
  afterAll(async () => pool?.end());

  it("deux dates indépendantes, modifiables et effaçables ; modifier le site les garde", async () => {
    expect(await archives(site)).toEqual({ serveur: null, ordinateur: null });
    expect(await noterArchive(pool, site, "serveur", JOUR, auteur, JOUR)).toEqual({ ok: true });
    await noterArchive(pool, site, "ordinateur", "2030-03-31", auteur, JOUR);
    expect(await archives(site)).toEqual({ serveur: JOUR, ordinateur: "2030-03-31" });
    await modifierSite(pool, site, { ...champs("Boulangerie", "https://boulangerie.example"), notes: "x" }, auteur);
    await noterArchive(pool, site, "serveur", null, auteur, JOUR);
    await noterArchive(pool, site, "serveur", null, auteur, JOUR);
    expect(await archives(site)).toEqual({ serveur: null, ordinateur: "2030-03-31" });
    expect(await lignes(pool, "SELECT id FROM activity_log WHERE action = 'archive_site_notee'")).toHaveLength(3);
    expect((await historiqueClient(pool, client)).map((e) => e.texte)).toContain("Dernière archive : Boulangerie, sur l'ordinateur : aucune → 31 mars 2030");
  });
  it("futur, date ou type invalides refusés", async () => {
    expect(await noterArchive(pool, site, "serveur", "2030-05-21", auteur, JOUR)).toMatchObject({ ok: false, erreur: "La date ne peut pas être dans le futur." });
    for (const [lieu, date] of [["serveur", "2030-02-30"], ["serveur", ""], ["serveur", 5], ["constructor", JOUR], [null, JOUR]])
      expect((await noterArchive(pool, site, lieu, date, auteur, JOUR)).ok).toBe(false);
    expect((await noterArchive(pool, randomUUID(), "serveur", JOUR, auteur, JOUR)).ok).toBe(false);
  });
  it("multisite : dates communes au réseau ; site archivé non modifiable", async () => {
    expect(await noterArchive(pool, rattache, "serveur", "2030-05-19", auteur, JOUR)).toEqual({ ok: true });
    expect(await archives(site)).toEqual({ serveur: "2030-05-19", ordinateur: "2030-03-31" });
    expect(await archives(rattache)).toEqual(await archives(site));
    await archiverSite(pool, rattache, auteur);
    expect(await noterArchive(pool, rattache, "serveur", JOUR, auteur, JOUR)).toMatchObject({ ok: false, erreur: expect.stringMatching(/archivé/) });
  });
});
