/** Prospection : relances proposées, durée de conservation, réglage des relances. */
import { describe, expect, it } from "vitest";
import { aExaminer, prochaineRelance } from "@/lib/metier/prospects";
import { lireDelaisRelances } from "@/lib/metier/reglages";

const D = [7, 15, 30];

describe("relances", () => {
  const contacte = { statut: "contacte" as const, premierContact: "2026-12-01", relancesFaites: 0 };
  it("relance n° 1 à J+7, prévue avant, à faire le jour même et après", () => {
    expect(prochaineRelance(contacte, D, "2026-12-07")).toEqual({ etat: "prevue", rang: 1, total: 3, date: "2026-12-08", jours: 1 });
    expect(prochaineRelance(contacte, D, "2026-12-08")).toMatchObject({ etat: "a_faire", rang: 1, date: "2026-12-08" });
    expect(prochaineRelance(contacte, D, "2026-12-20")).toMatchObject({ etat: "a_faire", rang: 1 });
  });
  it("les relances se suivent : n° 2 à J+15, n° 3 à J+30, puis plus rien", () => {
    expect(prochaineRelance({ ...contacte, relancesFaites: 1 }, D, "2026-12-10")).toMatchObject({ etat: "prevue", rang: 2, date: "2026-12-16" });
    expect(prochaineRelance({ ...contacte, relancesFaites: 2 }, D, "2026-12-31")).toMatchObject({ etat: "a_faire", rang: 3, date: "2026-12-31" });
    expect(prochaineRelance({ ...contacte, relancesFaites: 3 }, D, "2027-06-01")).toEqual({ etat: "terminees", total: 3 });
  });
  it("aucune relance si le prospect a répondu, refusé, est devenu client, ou n'a jamais été contacté", () => {
    for (const statut of ["a_contacter", "interesse", "devis_envoye", "gagne", "perdu", "opposition"] as const)
      expect(prochaineRelance({ ...contacte, statut }, D, "2026-12-20")).toEqual({ etat: "aucune" });
    expect(prochaineRelance({ ...contacte, premierContact: null }, D, "2026-12-20")).toEqual({ etat: "aucune" });
  });
  it("passage d'année et 29 février", () => {
    expect(prochaineRelance({ ...contacte, premierContact: "2027-12-25" }, D, "2028-01-01")).toMatchObject({ etat: "a_faire", date: "2028-01-01" });
    expect(prochaineRelance({ ...contacte, premierContact: "2028-02-22" }, D, "2028-02-29")).toMatchObject({ etat: "a_faire", date: "2028-02-29" });
  });
});

describe("conservation (3 ans)", () => {
  it("signalé à 3 ans sans contact, jamais s'il est devenu client", () => {
    expect(aExaminer({ statut: "a_contacter", collecte: "2023-12-14", dernierContact: null }, "2026-12-13")).toBe(false);
    expect(aExaminer({ statut: "a_contacter", collecte: "2023-12-13", dernierContact: null }, "2026-12-13")).toBe(true);
    expect(aExaminer({ statut: "perdu", collecte: "2020-01-01", dernierContact: "2025-01-01" }, "2026-12-13")).toBe(false);
    expect(aExaminer({ statut: "gagne", collecte: "2020-01-01", dernierContact: null }, "2026-12-13")).toBe(false);
  });
});

describe("réglage des relances", () => {
  it("trié du plus petit au plus grand, 6 au maximum", () => {
    expect(lireDelaisRelances("30, J+7, 15")).toEqual([7, 15, 30]);
    expect(lireDelaisRelances("10")).toEqual([10]);
    expect(lireDelaisRelances("1,2,3,4,5,6,7")).toBeNull();
    expect(lireDelaisRelances("0")).toBeNull();
    expect(lireDelaisRelances("")).toBeNull();
  });
});
