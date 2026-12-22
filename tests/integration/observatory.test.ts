/** Note de sécurité Mozilla Observatory sur base réelle (service simulé : aucun appel réseau), et lecture de la réponse du service. */
import { randomUUID } from "node:crypto";
import type { Pool } from "mysql2/promise";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { executer, lignes } from "@/lib/db";
import { creerClient } from "@/lib/metier/clients";
import { analyserObservatory, analyserObservatoryManuel, lancerObservatory, lireObservatory } from "@/lib/metier/observatory";
import { creerSite } from "@/lib/metier/sites";
import { niveauNote, observatoryReel, type OutilObservatory } from "@/lib/securite/observatory";
import { preparerBase, URL_TEST } from "./base";

const auteur = { userId: randomUUID(), contexte: { ip: "203.0.113.48", userAgent: "vitest" } };

function idDe(r: { ok: boolean } & ({ id: string } | { erreur: string; champs?: unknown })): string {
  if (!r.ok || !("id" in r)) throw new Error(JSON.stringify(r));
  return r.id;
}

const reussi = (appels: string[] = []): OutilObservatory => async (hote) => {
  appels.push(hote);
  return { ok: true, resultat: { note: "C", score: 50, reussis: 8, rates: 4, total: 12, points: [{ cle: "strict-transport-security", malus: -20 }], analyseLe: new Date("2026-12-18T10:00:00Z") } };
};

describe("lecture de la réponse de Mozilla Observatory", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("note, score, points non réussis triés du plus pénalisant au moins pénalisant", async () => {
    vi.stubGlobal("fetch", vi.fn(async (url: string) => new Response(JSON.stringify(url.includes("/scan")
      ? { error: null, grade: "D", score: 30, scanned_at: "2026-12-18T23:25:12.006Z", tests_failed: 3, tests_passed: 9, tests_quantity: 12 }
      : { tests: { redirection: { pass: false, score_modifier: -5, result: "redirection-off-host-from-http" }, "content-security-policy": { pass: false, score_modifier: -25 }, cookies: { pass: null, score_modifier: 0 }, "x-frame-options": { pass: true, score_modifier: 0 } } }))));
    const r = await observatoryReel("boulangerie.fr");
    expect(r).toEqual({ ok: true, resultat: { note: "D", score: 30, reussis: 9, rates: 3, total: 12, points: [{ cle: "content-security-policy", malus: -25 }, { cle: "redirection", malus: -5, resultat: "redirection-off-host-from-http" }], analyseLe: new Date("2026-12-18T23:25:12.006Z") } });
  });

  it("erreur du service ou site injoignable : message clair", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ error: "site down", grade: null, score: null, scanned_at: "2026-12-18T00:00:00Z", tests_failed: null, tests_passed: null, tests_quantity: null }))));
    expect(await observatoryReel("x.fr")).toEqual({ ok: false, erreur: "Analyse impossible : site down" });
    vi.stubGlobal("fetch", vi.fn(async () => new Response("", { status: 502 })));
    expect(await observatoryReel("x.fr")).toMatchObject({ ok: false, erreur: expect.stringContaining("502") });
  });

  it("couleur de la note", () => {
    expect([niveauNote("A+"), niveauNote("B-"), niveauNote("C"), niveauNote("F"), niveauNote(null)]).toEqual(["bon", "moyen", "moyen", "mauvais", null]);
  });
});

describe.skipIf(!URL_TEST)("Mozilla Observatory sur base réelle", () => {
  let pool: Pool;
  let site: string;
  let essai: string;
  const champs = { type_site: "vitrine", contact_principal: "", date_debut: "", type_debut: "", notes: "" };

  beforeAll(async () => {
    pool = await preparerBase();
    const client = idDe(await creerClient(pool, { nom: "Cave Moreau", statut: "actif", notes: "" }, auteur));
    site = idDe(await creerSite(pool, client, { nom: "Cave", url: "https://www.cave-moreau.fr", ...champs }, auteur));
    essai = idDe(await creerSite(pool, client, { nom: "Essai", url: "essai.example", ...champs }, auteur));
  });
  afterAll(async () => pool?.end());

  it("analyse enregistrée ; adresse d'essai jamais envoyée ; journal pour le bouton", async () => {
    const appels: string[] = [];
    expect(await analyserObservatory(pool, essai, reussi(appels))).toMatchObject({ ok: false });
    expect(await analyserObservatoryManuel(pool, site, auteur, reussi(appels))).toEqual({ ok: true, note: "C" });
    expect(appels).toEqual(["www.cave-moreau.fr"]);
    expect(await lireObservatory(pool, site)).toMatchObject({ note: "C", score: 50, reussis: 8, total: 12, erreur: null, points: [{ cle: "strict-transport-security", malus: -20 }], analyseLe: new Date("2026-12-18T10:00:00Z") });
    expect(await lignes(pool, "SELECT 1 FROM activity_log WHERE action = 'observatory_analyse'")).toHaveLength(1);
  });

  it("échec : la note précédente reste, l'erreur est notée", async () => {
    expect(await analyserObservatory(pool, site, async () => ({ ok: false, erreur: "Service injoignable." }))).toMatchObject({ ok: false });
    expect(await lireObservatory(pool, site)).toMatchObject({ note: "C", erreur: "Service injoignable." });
    await analyserObservatory(pool, site, reussi());
    expect((await lireObservatory(pool, site))!.erreur).toBeNull();
  });

  it("tâches planifiées : seulement les sites jamais analysés ou analysés il y a plus de 7 jours, 4 par passage", async () => {
    const client = idDe(await creerClient(pool, { nom: "Lot", statut: "actif", notes: "" }, auteur));
    for (let i = 0; i < 5; i++) idDe(await creerSite(pool, client, { nom: `Lot ${i}`, url: `https://lot${i}.fr`, ...champs }, auteur));
    const appels: string[] = [];
    expect(await lancerObservatory(pool, reussi(appels))).toBe(4);
    expect(appels).not.toContain("www.cave-moreau.fr");
    expect(await lancerObservatory(pool, reussi(appels))).toBe(1);
    expect(await lancerObservatory(pool, reussi(appels))).toBe(0);
    await executer(pool, "UPDATE site_observatory SET checked_at = UTC_TIMESTAMP(3) - INTERVAL 8 DAY WHERE site_id = ?", [site]);
    expect(await lancerObservatory(pool, reussi(appels))).toBe(1);
    expect(appels.at(-1)).toBe("www.cave-moreau.fr");
  });
});
