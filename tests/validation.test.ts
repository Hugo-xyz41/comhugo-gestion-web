import { describe, expect, it } from "vitest";
import {
  champsModifies,
  cleNom,
  cleUrl,
  dateValide,
  formaterDate,
  formaterHorodatage,
  motifRecherche,
  normaliserUrl,
} from "@/lib/metier/validation";

describe("adresses de sites", () => {
  it("complète et nettoie l'adresse", () => {
    expect(normaliserUrl("exemple.fr")).toBe("https://exemple.fr");
    expect(normaliserUrl("  WWW.Exemple.FR/  ")).toBe("https://www.exemple.fr");
    expect(normaliserUrl("http://exemple.fr/boutique/")).toBe("http://exemple.fr/boutique/");
    expect(normaliserUrl("https://exemple.fr/page#ancre")).toBe("https://exemple.fr/page");
  });
  it("refuse ce qui n'est pas une adresse de site web", () => {
    for (const saisie of ["", "pas une adresse", "localhost", "javascript:alert(1)", "ftp://exemple.fr", "https://user:mdp@exemple.fr"])
      expect(normaliserUrl(saisie)).toBeNull();
  });
  it("même clé avec ou sans https, www ou / final", () => {
    const cles = ["https://www.exemple.fr", "http://exemple.fr/", "https://EXEMPLE.fr"].map((u) => cleUrl(normaliserUrl(u)!));
    expect(new Set(cles)).toEqual(new Set(["exemple.fr"]));
    expect(cleUrl("https://exemple.fr/boutique/")).toBe("exemple.fr/boutique");
    expect(cleUrl("https://boutique.exemple.fr")).not.toBe(cleUrl("https://exemple.fr"));
  });
});

describe("doublons de noms", () => {
  it("ignore majuscules, accents, espaces et ponctuation", () => {
    expect(cleNom("  Atelier   LEFÈVRE ")).toBe(cleNom("atelier lefevre"));
    expect(cleNom("Martin & Fils")).toBe(cleNom("martin et fils"));
    expect(cleNom("S.A.R.L. Dupont")).toBe("s a r l dupont");
    expect(cleNom("Dupont")).not.toBe(cleNom("Dupond"));
  });
});

describe("dates sans heure", () => {
  it("n'accepte que des dates réelles", () => {
    expect(dateValide("2024-02-29")).toBe(true);
    expect(dateValide("2023-02-29")).toBe(false);
    expect(dateValide("2024-02-30")).toBe(false);
    expect(dateValide("2024-13-01")).toBe(false);
    expect(dateValide("01/03/2024")).toBe(false);
    expect(dateValide("1850-01-01")).toBe(false);
  });
  it("affiche la date en français sans décalage de fuseau", () => {
    expect(formaterDate("2024-03-01")).toBe("1er mars 2024");
    expect(formaterDate("2023-12-31")).toBe("31 décembre 2023");
    expect(formaterDate(null)).toBe("");
  });
  it("affiche les horodatages à l'heure de Paris (hiver UTC+1, été UTC+2)", () => {
    expect(formaterHorodatage(new Date("2026-01-15T23:30:00Z"))).toContain("16 janv. 2026");
    expect(formaterHorodatage(new Date("2026-01-15T23:30:00Z"))).toContain("00:30");
    expect(formaterHorodatage(new Date("2026-07-15T22:30:00Z"))).toContain("00:30");
  });
});

describe("recherche et modifications", () => {
  it("cherche % et _ tels quels", () => {
    expect(motifRecherche("100%")).toBe("%100\\%%");
    expect(motifRecherche("a_b")).toBe("%a\\_b%");
  });
  it("liste les champs modifiés", () => {
    expect(champsModifies({ nom: "A", notes: null }, { nom: "A", notes: "" })).toEqual([]);
    expect(champsModifies({ nom: "A", notes: null }, { nom: "B", notes: "x" })).toEqual(["nom", "notes"]);
  });
});
