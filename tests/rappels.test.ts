/** Règles pures des rappels (sans base) : délais, rattrapage, arrêt. */
import { describe, expect, it } from "vitest";
import { etapesArret, heureParis, rappelsDus } from "@/lib/metier/rappels";
import { lireDelais } from "@/lib/metier/reglages";

const DELAIS = [60, 45, 30, 15, 7, 1];
const base = { limiteDevis: "2030-05-31", limiteFixeeLe: "2029-07-01", delais: DELAIS, rattrapage: "dernier" as const };

describe("délais des rappels saisis par Hugo", () => {
  it("accepte les virgules, espaces, « J- » et retire les doublons", () => {
    expect(lireDelais("60, 45, J-30, 30;7 1")).toEqual([60, 45, 30, 7, 1]);
    expect(lireDelais("1,7,15")).toEqual([15, 7, 1]);
  });
  it("refuse les saisies invalides", () => {
    for (const s of ["", "abc", "0", "400", "10, -5", "1.5", Array.from({ length: 13 }, (_, i) => i + 1).join(",")]) expect(lireDelais(s)).toBeNull();
  });
});

describe("rappels dus un jour donné", () => {
  it("rien avant J-60, puis le J-60 le jour même", () => {
    expect(rappelsDus({ ...base, aujourdhui: "2030-03-31" })).toEqual([]);
    expect(rappelsDus({ ...base, aujourdhui: "2030-04-01" })).toEqual([{ delai: 60, date: "2030-04-01" }]);
  });
  it("rattrapage « seul le plus récent » : un seul rappel, jamais de rafale", () => {
    expect(rappelsDus({ ...base, aujourdhui: "2030-05-11" })).toEqual([{ delai: 30, date: "2030-05-01" }]);
    expect(rappelsDus({ ...base, aujourdhui: "2030-05-31" })).toEqual([{ delai: 1, date: "2030-05-30" }]);
  });
  it("rattrapage « tous » : chaque rappel manqué, le plus récent d'abord", () => {
    expect(rappelsDus({ ...base, rattrapage: "tous", aujourdhui: "2030-05-11" }).map((r) => r.delai)).toEqual([30, 45, 60]);
  });
  it("« aucun rattrapage » : seulement les rappels postérieurs à la saisie de la date limite", () => {
    expect(rappelsDus({ ...base, rattrapage: "aucun", limiteFixeeLe: "2030-05-11", aujourdhui: "2030-05-11" })).toEqual([]);
    expect(rappelsDus({ ...base, rattrapage: "aucun", limiteFixeeLe: "2030-05-01", aujourdhui: "2030-05-11" })).toEqual([{ delai: 30, date: "2030-05-01" }]);
  });
  it("plus aucun rappel une fois la date limite passée", () => {
    expect(rappelsDus({ ...base, aujourdhui: "2030-06-01" })).toEqual([]);
  });
  it("traverse fins de mois, années bissextiles et changement d'heure", () => {
    expect(rappelsDus({ ...base, limiteDevis: "2028-03-01", aujourdhui: "2028-02-29" })).toEqual([{ delai: 1, date: "2028-02-29" }]);
    expect(rappelsDus({ ...base, limiteDevis: "2030-04-06", aujourdhui: "2030-03-30" })).toEqual([{ delai: 7, date: "2030-03-30" }]);
    expect(rappelsDus({ ...base, limiteDevis: "2031-01-15", aujourdhui: "2030-12-31" })).toEqual([{ delai: 15, date: "2030-12-31" }]);
  });
});

describe("arrêt des rappels", () => {
  it("dès le devis signé (par défaut) ou dès le devis envoyé", () => {
    expect(etapesArret("devis_signe")).toEqual(["devis_signe", "confirme", "resilie"]);
    expect(etapesArret("devis_envoye")).toContain("devis_envoye");
  });
});

describe("heure de Paris du calcul du matin", () => {
  it("suit l'heure d'été et d'hiver", () => {
    expect(heureParis(new Date("2030-06-02T04:30:00Z"))).toBe(6);
    expect(heureParis(new Date("2030-06-02T05:00:00Z"))).toBe(7);
    expect(heureParis(new Date("2030-12-02T05:59:00Z"))).toBe(6);
    expect(heureParis(new Date("2030-12-02T06:00:00Z"))).toBe(7);
    expect(heureParis(new Date("2030-03-31T00:59:00Z"))).toBe(1);
    expect(heureParis(new Date("2030-03-31T01:00:00Z"))).toBe(3);
    expect(heureParis(new Date("2030-12-02T22:30:00Z"))).toBe(23);
  });
});
