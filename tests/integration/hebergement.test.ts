/** Carte « Hébergement et nom de domaine » sur base réelle : fournisseurs, titulaires, serveur et lune o2switch. */
import { randomUUID } from "node:crypto";
import type { Pool } from "mysql2/promise";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { lignes } from "@/lib/db";
import { creerClient } from "@/lib/metier/clients";
import { modifierHebergement, serveursConnus } from "@/lib/metier/hebergement";
import { choixFournisseur } from "@/lib/metier/libelles";
import { creerSite } from "@/lib/metier/sites";
import { lireFicheTechnique, modifierProfil } from "@/lib/metier/technique";
import { preparerBase, URL_TEST } from "./base";

const auteur = { userId: randomUUID(), contexte: { ip: "203.0.113.47", userAgent: "vitest" } };

function idDe(r: { ok: boolean } & ({ id: string } | { erreur: string; champs?: unknown })): string {
  if (!r.ok || !("id" in r)) throw new Error(JSON.stringify(r));
  return r.id;
}

describe("choix du fournisseur dans le menu", () => {
  it("fournisseur connu (sans tenir compte des majuscules), sinon « autre »", () => {
    expect(choixFournisseur(null)).toBe("");
    expect(choixFournisseur("O2switch")).toBe("o2switch");
    expect(choixFournisseur("Gandi")).toBe("autre");
  });
});

describe.skipIf(!URL_TEST)("hébergement et nom de domaine sur base réelle", () => {
  let pool: Pool;
  let site: string;
  let site2: string;
  const vide = { registrar: "", registrar_autre: "", registrar_titulaire: "", hebergeur: "", hebergeur_autre: "", hebergeur_titulaire: "", serveur: "", lune: "" };

  beforeAll(async () => {
    pool = await preparerBase();
    const client = idDe(await creerClient(pool, { nom: "Fromagerie Blanc", statut: "actif", notes: "" }, auteur));
    const champs = { type_site: "vitrine", contact_principal: "", date_debut: "", type_debut: "", notes: "" };
    site = idDe(await creerSite(pool, client, { nom: "Fromagerie", url: "fromagerie.example", ...champs }, auteur));
    site2 = idDe(await creerSite(pool, client, { nom: "Crèmerie", url: "cremerie.example", ...champs }, auteur));
  });
  afterAll(async () => pool?.end());

  it("o2switch : serveur et lune gardés ; titulaires ; journal", async () => {
    expect(await modifierHebergement(pool, site, { ...vide, registrar: "OVH", registrar_titulaire: "client", hebergeur: "o2switch", hebergeur_titulaire: "hugo", serveur: " travers.o2switch.net ", lune: "sc4lmay3747" }, auteur)).toEqual({ ok: true });
    expect((await lireFicheTechnique(pool, site)).profil).toMatchObject({
      registrar: "OVH", registrarTitulaire: "client", hebergeur: "o2switch", hebergeurTitulaire: "hugo", serveurO2switch: "travers.o2switch.net", lune: "sc4lmay3747",
    });
    const [j] = await lignes<{ action: string }>(pool, "SELECT action FROM activity_log WHERE action = 'hebergement_modifie'");
    expect(j).toBeDefined();
  });

  it("la fiche technique enregistrée ne touche pas à l'hébergement", async () => {
    expect(await modifierProfil(pool, site, { cms: "WordPress", reference_acces: "Bitwarden › Fromagerie" }, auteur)).toEqual({ ok: true });
    expect((await lireFicheTechnique(pool, site)).profil).toMatchObject({ cms: "WordPress", registrar: "OVH", hebergeur: "o2switch", lune: "sc4lmay3747" });
  });

  it("autre fournisseur : nom obligatoire ; hors o2switch, serveur et lune effacés ; choix inconnu refusé", async () => {
    expect(await modifierHebergement(pool, site2, { ...vide, registrar: "autre" }, auteur)).toMatchObject({ ok: false, champs: { registrar_autre: expect.any(String) } });
    expect(await modifierHebergement(pool, site2, { ...vide, hebergeur: "Pirate" }, auteur)).toMatchObject({ ok: false, champs: { hebergeur: "Choix invalide." } });
    expect(await modifierHebergement(pool, site2, { ...vide, registrar_titulaire: "voisin" }, auteur)).toMatchObject({ ok: false });
    expect(await modifierHebergement(pool, site2, { ...vide, registrar: "autre", registrar_autre: "Gandi", hebergeur: "Hostinger", serveur: "x", lune: "y" }, auteur)).toEqual({ ok: true });
    expect((await lireFicheTechnique(pool, site2)).profil).toMatchObject({ registrar: "Gandi", hebergeur: "Hostinger", serveurO2switch: null, lune: null, registrarTitulaire: null });
    expect(await modifierHebergement(pool, randomUUID(), vide, auteur)).toMatchObject({ ok: false, erreur: "Site introuvable." });
  });

  it("serveurs et lunes déjà saisis proposés, sans doublon", async () => {
    await modifierHebergement(pool, site2, { ...vide, hebergeur: "o2switch", serveur: "travers.o2switch.net", lune: "sc3lmay3747" }, auteur);
    expect(await serveursConnus(pool)).toEqual({ serveurs: ["travers.o2switch.net"], lunes: ["sc3lmay3747", "sc4lmay3747"] });
  });
});
