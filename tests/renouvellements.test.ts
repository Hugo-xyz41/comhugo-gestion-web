import { describe, expect, it } from "vitest";
import { lireAncre, plage, semainesDuMois } from "@/lib/metier/calendrier";
import { ajouterJours, ajouterMois, aujourdhuiParis, echeanceParDefaut, joursEntre, jourSemaine } from "@/lib/metier/dates";
import { calculerTtc, ecartCatalogue, formaterMontant, formaterTaux, montantSaisie, parserMontant, parserTaux } from "@/lib/metier/montants";
import { delaiTexte, etatPeriode } from "@/lib/metier/renouvellements";

describe("dates d'échéance", () => {
  it("prend le jour de Paris, pas celui d'UTC", () => {
    // 23 h 30 UTC le 31 décembre = 0 h 30 le 1er janvier à Paris (hiver, UTC+1).
    expect(aujourdhuiParis(new Date("2026-12-31T23:30:00Z"))).toBe("2027-01-01");
    // 22 h 30 UTC le 30 juin = 0 h 30 le 1er juillet à Paris (été, UTC+2).
    expect(aujourdhuiParis(new Date("2026-06-30T22:30:00Z"))).toBe("2026-07-01");
    expect(aujourdhuiParis(new Date("2026-06-30T21:30:00Z"))).toBe("2026-06-30");
  });
  it("compte les jours sans être gêné par le changement d'heure", () => {
    expect(ajouterJours("2027-03-27", 2)).toBe("2027-03-29"); // passage à l'heure d'été le 28 mars
    expect(ajouterJours("2026-10-24", 2)).toBe("2026-10-26"); // passage à l'heure d'hiver le 25 octobre
    expect(joursEntre("2027-03-01", "2027-04-01")).toBe(31);
    expect(joursEntre("2027-04-30", "2027-04-15")).toBe(-15);
    expect(ajouterJours("2027-01-10", -30)).toBe("2026-12-11");
  });
  it("gère les fins de mois et les années bissextiles", () => {
    expect(ajouterMois("2027-01-31", 1)).toBe("2027-02-28");
    expect(ajouterMois("2028-01-31", 1)).toBe("2028-02-29");
    expect(ajouterMois("2027-11-15", 3)).toBe("2028-02-15");
    expect(ajouterMois("2027-01-15", -1)).toBe("2026-12-15");
    expect(echeanceParDefaut("2026-05-01")).toBe("2027-04-30");
    expect(echeanceParDefaut("2028-02-29")).toBe("2029-02-28");
    expect(echeanceParDefaut("2027-03-01")).toBe("2028-02-29");
    expect(echeanceParDefaut("2027-01-01")).toBe("2027-12-31");
  });
  it("connaît les jours de la semaine (lundi = 0)", () => {
    expect(jourSemaine("2026-12-14")).toBe(0);
    expect(jourSemaine("2026-12-13")).toBe(6);
  });
});

describe("montants et TVA", () => {
  it("lit les montants saisis à la française", () => {
    expect(parserMontant("480")).toBe(48000);
    expect(parserMontant("1 234,56 €")).toBe(123456);
    expect(parserMontant("99.9")).toBe(9990);
    expect(parserMontant("0")).toBe(0);
    for (const faux of ["", "abc", "-10", "12,345", "1,2,3", "2000000"]) expect(parserMontant(faux)).toBeNull();
  });
  it("lit les taux de TVA", () => {
    expect(parserTaux("20")).toBe(2000);
    expect(parserTaux("5,5 %")).toBe(550);
    expect(parserTaux("0")).toBe(0);
    expect(parserTaux("101")).toBeNull();
    expect(parserTaux("20,555")).toBeNull();
  });
  it("calcule le TTC au centime près", () => {
    expect(calculerTtc(48000, 2000)).toBe(57600);
    expect(calculerTtc(1999, 2000)).toBe(2399); // 3,998 € de TVA → 4,00 €
    expect(calculerTtc(1002, 550)).toBe(1057); // 0,5511 € → 0,55 €
    expect(calculerTtc(10000, 0)).toBe(10000);
  });
  it("affiche les montants et les taux", () => {
    expect(formaterMontant(123456)).toBe("1 234,56 €");
    expect(formaterMontant(null)).toBe("");
    expect(montantSaisie(123405)).toBe("1234,05");
    expect(formaterTaux(2000)).toBe("20 %");
    expect(formaterTaux(550)).toBe("5,5 %");
  });
  it("indique la remise d'un client par rapport au catalogue", () => {
    expect(ecartCatalogue(60000, 72000)).toBe("Remise de 16,7 % (120,00 € HT)");
    expect(ecartCatalogue(0, 36000)).toBe("Remise de 100 % (360,00 € HT)");
    expect(ecartCatalogue(80000, 72000)).toBe("Majoration de 11,1 % (80,00 € HT)");
    expect(ecartCatalogue(72000, 72000)).toBeNull();
    expect(ecartCatalogue(72000, null)).toBeNull();
  });
});

describe("état d'un renouvellement", () => {
  const periode = { etape: "en_cours" as const, echeance: "2027-04-30", limiteDevis: "2027-04-15" };
  it("distingue l'échéance de la date limite de signature", () => {
    expect(etatPeriode(periode, "2027-04-01")).toMatchObject({ code: "en_cours", alerte: null, joursAvantEcheance: 29 });
    expect(etatPeriode(periode, "2027-04-16")).toMatchObject({ code: "en_cours", alerte: "Date limite de signature dépassée" });
    expect(etatPeriode({ ...periode, etape: "devis_signe" }, "2027-04-16")).toMatchObject({ alerte: null });
  });
  it("marque « Expiré » une échéance passée sans renouvellement", () => {
    expect(etatPeriode(periode, "2027-05-01")).toMatchObject({ code: "expire", libelle: "Expiré", regle: false });
    expect(etatPeriode(periode, "2027-04-30")).toMatchObject({ code: "en_cours", joursAvantEcheance: 0 });
    expect(etatPeriode({ ...periode, etape: "confirme" }, "2027-05-01")).toMatchObject({ code: "confirme", regle: true, alerte: null });
    expect(etatPeriode({ ...periode, etape: "resilie" }, "2027-05-01")).toMatchObject({ code: "resilie", regle: true });
    expect(etatPeriode({ ...periode, etape: "devis_signe" }, "2027-05-01")).toMatchObject({ code: "devis_signe", alerte: "Échéance dépassée" });
  });
  it("écrit les délais en clair", () => {
    expect(delaiTexte(0)).toBe("aujourd'hui");
    expect(delaiTexte(1)).toBe("demain");
    expect(delaiTexte(12)).toBe("dans 12 jours");
    expect(delaiTexte(-3)).toBe("il y a 3 jours");
  });
});

describe("calendrier", () => {
  it("découpe mois, trimestres et années", () => {
    expect(plage("mois", "2027-02-01")).toMatchObject({ debut: "2027-02-01", fin: "2027-02-28", titre: "Février 2027", precedente: "2027-01", suivante: "2027-03" });
    expect(plage("trimestre", "2027-05-01")).toMatchObject({ debut: "2027-04-01", fin: "2027-06-30", titre: "2e trimestre 2027", precedente: "2027-01", suivante: "2027-07" });
    expect(plage("trimestre", "2027-02-01").titre).toBe("1er trimestre 2027");
    const annee = plage("annee", "2027-09-01");
    expect(annee).toMatchObject({ debut: "2027-01-01", fin: "2027-12-31", precedente: "2026-01", suivante: "2028-01" });
    expect(annee.mois).toHaveLength(12);
    expect(plage("mois", "2026-12-01").suivante).toBe("2027-01");
  });
  it("lit le mois demandé et ignore les saisies invalides", () => {
    expect(lireAncre("2027-03", "2026-12-12")).toBe("2027-03-01");
    for (const faux of ["2027-13", "abc", "1800-01", undefined]) expect(lireAncre(faux, "2026-12-12")).toBe("2026-12-01");
  });
  it("aligne les semaines du lundi au dimanche", () => {
    const semaines = semainesDuMois("2027-02-01"); // le 1er février 2027 est un lundi
    expect(semaines).toHaveLength(4);
    expect(semaines[0][0]).toBe("2027-02-01");
    const decembre = semainesDuMois("2026-12-01"); // mardi
    expect(decembre[0].slice(0, 2)).toEqual([null, "2026-12-01"]);
    expect(decembre.flat().filter(Boolean)).toHaveLength(31);
  });
});
