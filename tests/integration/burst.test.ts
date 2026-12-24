/** Rapports automatiques Burst notés sur la fiche d'un site, sur base réelle. */
import { randomUUID } from "node:crypto";
import type { Pool } from "mysql2/promise";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { lignes } from "@/lib/db";
import { modifierBurst } from "@/lib/metier/burst";
import { creerClient } from "@/lib/metier/clients";
import { archiverSite, creerSite, lireSite, modifierSite } from "@/lib/metier/sites";
import { preparerBase, URL_TEST } from "./base";

const auteur = { userId: randomUUID(), contexte: { ip: "203.0.113.52", userAgent: "vitest" } };

describe.skipIf(!URL_TEST)("rapports Burst", () => {
  let pool: Pool;
  let site: string;
  const champs = { nom: "Boulangerie", url: "https://boulangerie.example", type_site: "vitrine", contact_principal: "", date_debut: "", type_debut: "", notes: "" };
  const burst = async () => (await lireSite(pool, site))!.burst;
  const journal = () => lignes<{ details: unknown }>(pool, "SELECT details FROM activity_log WHERE action = 'rapports_burst_modifies'");
  beforeAll(async () => {
    pool = await preparerBase();
    const c = await creerClient(pool, { nom: "Martin", statut: "actif", notes: "" }, auteur);
    if (!c.ok) throw new Error(c.erreur);
    const s = await creerSite(pool, c.id, champs, auteur);
    if (!s.ok) throw new Error(s.erreur);
    site = s.id;
  });
  afterAll(async () => pool?.end());

  it("non renseigné au départ ; fréquence puis copie ; un clic sans changement n'écrit rien", async () => {
    expect(await burst()).toEqual({ frequence: null, copieClient: null });
    expect(await modifierBurst(pool, site, { frequence: "mensuel", copieClient: null }, auteur)).toEqual({ ok: true });
    expect(await burst()).toEqual({ frequence: "mensuel", copieClient: null });
    await modifierBurst(pool, site, { frequence: "hebdomadaire", copieClient: false }, auteur);
    expect(await burst()).toEqual({ frequence: "hebdomadaire", copieClient: false });
    await modifierBurst(pool, site, { frequence: "hebdomadaire", copieClient: true }, auteur);
    await modifierBurst(pool, site, { frequence: "hebdomadaire", copieClient: true }, auteur);
    expect(await burst()).toEqual({ frequence: "hebdomadaire", copieClient: true });
    expect(await journal()).toHaveLength(3);
  });
  it("modifier le site garde l'information ; « aucun » efface la copie ; valeurs invalides refusées", async () => {
    await modifierSite(pool, site, { ...champs, notes: "x" }, auteur);
    expect(await burst()).toEqual({ frequence: "hebdomadaire", copieClient: true });
    expect((await modifierBurst(pool, site, { frequence: "toString", copieClient: null }, auteur)).ok).toBe(false);
    expect((await modifierBurst(pool, site, { frequence: "mensuel", copieClient: "oui" }, auteur)).ok).toBe(false);
    expect((await modifierBurst(pool, randomUUID(), { frequence: "mensuel", copieClient: true }, auteur)).ok).toBe(false);
    await modifierBurst(pool, site, { frequence: "aucun", copieClient: true }, auteur);
    expect(await burst()).toEqual({ frequence: "aucun", copieClient: null });
  });
  it("site archivé : non modifiable", async () => {
    await archiverSite(pool, site, auteur);
    expect(await modifierBurst(pool, site, { frequence: "mensuel", copieClient: true }, auteur)).toMatchObject({ ok: false, erreur: expect.stringMatching(/archivé/) });
  });
});
