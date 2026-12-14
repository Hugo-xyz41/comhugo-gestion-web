/** « Site entièrement mis à jour » sur base réelle : case obligatoire, date (pas dans le futur), note, historique, journal. */
import { randomUUID } from "node:crypto";
import type { Pool } from "mysql2/promise";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { executer, lignes } from "@/lib/db";
import { creerClient } from "@/lib/metier/clients";
import { ancienneteMiseAJour, enregistrerMiseAJour, listerMisesAJour } from "@/lib/metier/mises-a-jour";
import { creerSite } from "@/lib/metier/sites";
import { preparerBase, URL_TEST } from "./base";

const auteur = { userId: randomUUID(), contexte: { ip: "203.0.113.46", userAgent: "vitest" } };

function idDe(r: { ok: boolean } & ({ id: string } | { erreur: string; champs?: unknown })): string {
  if (!r.ok || !("id" in r)) throw new Error(JSON.stringify(r));
  return r.id;
}

describe.skipIf(!URL_TEST)("mises à jour des sites sur base réelle", () => {
  let pool: Pool;
  let site: string;
  const JOUR = "2030-05-20";

  beforeAll(async () => {
    pool = await preparerBase();
    const client = idDe(await creerClient(pool, { nom: "Boulangerie Martin", statut: "actif", notes: "" }, auteur));
    site = idDe(await creerSite(pool, client, { nom: "Boulangerie", url: "https://boulangerie.example", type_site: "vitrine", contact_principal: "", date_debut: "", type_debut: "", notes: "" }, auteur));
  });
  afterAll(async () => pool?.end());

  it("la case « Site entièrement mis à jour » est obligatoire ; date jamais dans le futur", async () => {
    expect(await enregistrerMiseAJour(pool, site, { confirme: "", date: "", note: "" }, auteur, JOUR)).toMatchObject({ ok: false, champs: { confirme: expect.stringMatching(/Cochez/) } });
    expect(await enregistrerMiseAJour(pool, site, { confirme: "oui", date: "2030-05-21", note: "" }, auteur, JOUR)).toMatchObject({ ok: false, champs: { date: "La date ne peut pas être dans le futur." } });
    expect(await enregistrerMiseAJour(pool, site, { confirme: "oui", date: "2030-02-30", note: "" }, auteur, JOUR)).toMatchObject({ ok: false, champs: { date: "Date invalide." } });
    expect(await enregistrerMiseAJour(pool, randomUUID(), { confirme: "oui", date: "", note: "" }, auteur, JOUR)).toMatchObject({ ok: false, erreur: "Site introuvable." });
    expect(await listerMisesAJour(pool, site)).toEqual([]);
  });

  it("date du jour (Paris) par défaut, note facultative ; la plus récente d'abord ; journal", async () => {
    idDe(await enregistrerMiseAJour(pool, site, { confirme: "oui", date: "2030-04-02", note: "  WordPress 6.7, Divi 4.27  " }, auteur, JOUR));
    idDe(await enregistrerMiseAJour(pool, site, { confirme: "oui", date: "", note: "" }, auteur, JOUR));
    const liste = await listerMisesAJour(pool, site);
    expect(liste.map((m) => [m.faiteLe, m.note])).toEqual([
      [JOUR, null],
      ["2030-04-02", "WordPress 6.7, Divi 4.27"],
    ]);
    const journal = await lignes<{ action: string; user_id: string }>(pool, "SELECT action, user_id FROM activity_log WHERE action = 'site_mis_a_jour'");
    expect(journal).toHaveLength(2);
    expect(journal[0].user_id).toBe(auteur.userId);
  });

  it("note limitée à 2 000 caractères ; site archivé refusé", async () => {
    expect(await enregistrerMiseAJour(pool, site, { confirme: "oui", date: "", note: "x".repeat(2001) }, auteur, JOUR)).toMatchObject({ ok: false, champs: { note: expect.any(String) } });
    await executer(pool, "UPDATE sites SET archived_at = UTC_TIMESTAMP(3) WHERE id = ?", [site]);
    expect(await enregistrerMiseAJour(pool, site, { confirme: "oui", date: "", note: "" }, auteur, JOUR)).toMatchObject({ ok: false, erreur: "Ce site est archivé." });
  });

  it("ancienneté lisible", () => {
    expect(ancienneteMiseAJour("2030-05-20", "2030-05-20")).toBe("aujourd'hui");
    expect(ancienneteMiseAJour("2030-05-19", "2030-05-20")).toBe("hier");
    expect(ancienneteMiseAJour("2030-03-31", "2030-05-20")).toBe("il y a 50 jours");
  });
});
