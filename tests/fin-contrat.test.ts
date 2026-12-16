/** Envoi automatique de fin de contrat : palier du jour, rattrapage limité, réglage des paliers (sans base). */
import { describe, expect, it } from "vitest";
import { lirePaliers, REGLAGES_DEFAUT } from "@/lib/metier/reglages";
import { palierDu } from "@/lib/metier/relances-auto";

const P = [90, 60, 45, 30, 15, 7];

describe("palier du jour", () => {
  it("le jour exact de chaque palier (fin le 30 juin 2030)", () => {
    expect(palierDu("2030-06-30", "2030-04-01", P)).toBe(90);
    expect(palierDu("2030-06-30", "2030-05-01", P)).toBe(60);
    expect(palierDu("2030-06-30", "2030-05-31", P)).toBe(30);
    expect(palierDu("2030-06-30", "2030-06-23", P)).toBe(7);
  });
  it("rattrapage d'un palier manqué : 6 jours au plus, jamais d'ancien palier", () => {
    expect(palierDu("2030-06-30", "2030-04-07", P)).toBe(90); // J-84 : J-90 manqué il y a 6 jours
    expect(palierDu("2030-06-30", "2030-04-08", P)).toBeNull(); // J-83 : trop tard pour J-90, J-60 pas encore
    expect(palierDu("2030-06-30", "2030-03-31", P)).toBeNull(); // J-91 : rien
    // Contrat ajouté tard et jamais prévenu : le dernier palier dépassé part tout de suite.
    expect(palierDu("2027-01-01", "2026-12-16", P, true)).toBe(30); // J-16 → « expire dans 16 jours »
    expect(palierDu("2027-01-01", "2026-12-16", P)).toBeNull();
    expect(palierDu("2030-06-30", "2030-04-08", P, true)).toBe(90);
    expect(palierDu("2030-06-30", "2030-03-31", P, true)).toBeNull(); // pas encore dans la fenêtre
    expect(palierDu("2030-06-30", "2030-06-30", P, true)).toBeNull(); // échéance du jour : trop tard
  });
  it("rien le jour de la fin ni après", () => {
    expect(palierDu("2030-06-30", "2030-06-30", P)).toBeNull();
    expect(palierDu("2030-06-30", "2030-07-02", P)).toBeNull();
    expect(palierDu("2030-06-30", "2030-06-29", P)).toBe(7);
  });
});

describe("réglage des paliers", () => {
  it("désactivé par défaut, paliers demandés par Hugo", () => {
    expect(REGLAGES_DEFAUT.finContratAuto).toBe(false);
    expect(REGLAGES_DEFAUT.paliersFinContrat).toEqual(P);
  });
  it("saisie libre, triée ; au moins 7 jours d'écart", () => {
    expect(lirePaliers("J-7, J-15, 30, 45 60;90")).toEqual(P);
    expect(lirePaliers("30, 25")).toBeNull();
    expect(lirePaliers("")).toBeNull();
    expect(lirePaliers("400")).toBeNull();
  });
});

describe("nom des paliers", () => {
  it("J-30 avant la fin, J+30 après", async () => {
    const { nomPalier } = await import("@/lib/metier/libelles");
    expect(nomPalier(30)).toBe("J-30");
    expect(nomPalier(-30)).toBe("J+30");
  });
});
