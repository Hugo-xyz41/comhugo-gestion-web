/** Règles pures : étapes expliquées, fil du contrat, prévisionnel, périodes et PDF du rapport de maintenance. */
import { describe, expect, it } from "vitest";
import { effetsEtapes } from "@/lib/metier/etapes";
import { construireFil, type DonneesFil } from "@/lib/metier/fil-contrat";
import { calculerPrevisionnel, vuesPrevisionnel, type ContratPrevisionnel } from "@/lib/metier/previsionnel";
import { disponibilite, libelleGeneration, lirePeriode, periodesProposees, type DonneesRapport } from "@/lib/metier/rapport-maintenance";
import { genererRapportMaintenance } from "@/lib/rapports/maintenance-pdf";

describe("étapes du renouvellement expliquées", () => {
  it("les 6 étapes, et l'arrêt des relances suit la règle de Règles", () => {
    const signe = effetsEtapes("devis_signe");
    expect(signe.map((e) => e.etape)).toEqual(["en_cours", "a_preparer", "devis_envoye", "devis_signe", "confirme", "resilie"]);
    expect(signe.map((e) => e.relances)).toEqual([true, true, true, false, false, false]);
    expect(effetsEtapes("devis_envoye").map((e) => e.relances)).toEqual([true, true, false, false, false, false]);
    expect(signe.find((e) => e.etape === "devis_envoye")!.effet).toMatch(/continuent/);
    expect(effetsEtapes("devis_envoye").find((e) => e.etape === "devis_envoye")!.effet).toMatch(/s'arrêtent/);
    expect(signe.find((e) => e.etape === "confirme")!.attention).toMatch(/Renouveler/);
    for (const e of signe) expect(e.quand.length).toBeGreaterThan(10);
  });
});

const REGLAGES: DonneesFil["reglages"] = { finContratAuto: true, expireeAuto: true, paliersFinContrat: [90, 60, 30, 15], delaisRappels: [30, 15, 7], arret: "devis_signe" };
const base = (d: Partial<DonneesFil> = {}): DonneesFil => ({
  aujourdhui: "2027-03-01",
  reglages: REGLAGES,
  prestation: { type: "maintenance", statut: "actif", inactive: false },
  periodes: [{ id: "p1", debut: "2026-05-01", echeance: "2027-04-30", limiteDevis: "2027-03-31", etape: "en_cours", creeLe: "2026-04-20" }],
  emails: [], rappels: [], devis: [], etapes: [],
  ...d,
});

describe("fil du contrat", () => {
  it("e-mail automatique parti, paliers prévus (dont J+30), relances à venir ; ordre des dates", () => {
    const [annee] = construireFil(base({
      emails: [{ id: "e1", periodeId: "p1", genre: "fin_contrat", palier: 60, etat: "envoye", objet: "Fin de contrat", destinataire: "a@b.fr", date: "2027-03-01" }],
    }));
    expect(annee.notes).toEqual([]);
    const resume = annee.evenements.map((e) => `${e.date} ${e.type}${"palier" in e ? ` ${e.palier}` : ""}${"delai" in e ? ` J-${e.delai} ${e.etat}` : ""}`);
    expect(resume).toEqual([
      "2026-05-01 debut",
      "2027-03-01 auto 60",
      "2027-03-16 relance J-15 a_venir",
      "2027-03-24 relance J-7 a_venir",
      "2027-03-31 auto_prevu 30",
      "2027-03-31 limite",
      "2027-04-15 auto_prevu 15",
      "2027-04-30 echeance",
      "2027-05-30 auto_prevu -30",
    ]);
    // Le palier J-90 est passé sans e-mail : il n'apparaît pas ; J+30 n'a lieu que si le contrat n'est pas renouvelé.
    const j30 = annee.evenements.find((e) => e.type === "auto_prevu" && e.palier === -30);
    expect(j30).toMatchObject({ bloque: "seulement si le contrat n'est pas renouvelé" });
  });

  it("envoi automatique désactivé : paliers marqués et note ; hébergement seul : pas de J+30", () => {
    const [annee] = construireFil(base({ reglages: { ...REGLAGES, finContratAuto: false }, prestation: { type: "hebergement", statut: "actif", inactive: false } }));
    expect(annee.notes.join(" ")).toMatch(/désactivé/);
    const prevus = annee.evenements.filter((e) => e.type === "auto_prevu");
    expect(prevus.map((e) => "palier" in e && e.palier)).toEqual([60, 30, 15]);
    expect(prevus.every((e) => "bloque" in e && e.bloque === "envoi automatique désactivé dans Règles")).toBe(true);
  });

  it("relances enregistrées : à faire, faite, ignorée ; ancienne date limite écartée sauf si faite", () => {
    const [annee] = construireFil(base({
      rappels: [
        { periodeId: "p1", limiteDevis: "2027-03-31", delai: 30, echeance: "2027-03-01", statut: "a_traiter", faitLe: null, note: null },
        { periodeId: "p1", limiteDevis: "2027-03-31", delai: 15, echeance: "2027-03-16", statut: "traite", faitLe: "2027-02-20", note: "Appel" },
        { periodeId: "p1", limiteDevis: "2027-03-15", delai: 7, echeance: "2027-03-08", statut: "obsolete", faitLe: null, note: null },
      ],
    }));
    const relances = annee.evenements.filter((e) => e.type === "relance");
    expect(relances.map((e) => "etat" in e && [e.delai, e.etat, e.modifiable])).toEqual([[30, "a_faire", true], [15, "fait", true], [7, "a_venir", true]]);
  });

  it("étape d'arrêt : plus de prévus, note ; années précédentes : historique seulement, renouvellement affiché", () => {
    const fil = construireFil(base({
      periodes: [
        { id: "p0", debut: "2025-05-01", echeance: "2026-04-30", limiteDevis: "2026-03-31", etape: "confirme", creeLe: "2025-04-01" },
        { id: "p1", debut: "2026-05-01", echeance: "2027-04-30", limiteDevis: "2027-03-31", etape: "devis_signe", creeLe: "2026-04-10" },
      ],
      devis: [{ periodeId: "p1", numero: "D-12", envoyeLe: "2027-02-10", signeLe: "2027-02-20" }],
      etapes: [{ periodeId: "p1", avant: "en_cours", apres: "devis_signe", date: "2027-02-20" }],
    }));
    expect(fil.map((a) => a.periodeId)).toEqual(["p1", "p0"]);
    expect(fil[0].notes.join(" ")).toMatch(/Devis signé.*arrêtés/);
    expect(fil[0].evenements.some((e) => e.type === "auto_prevu" || e.type === "relance")).toBe(false);
    expect(fil[0].evenements.map((e) => e.type)).toEqual(["debut", "devis", "etape", "devis", "limite", "echeance"]);
    expect(fil[1].evenements.find((e) => e.type === "renouvele")).toMatchObject({ date: "2026-04-10", debut: "2026-05-01" });
    expect(fil[1].evenements.some((e) => e.type === "auto_prevu")).toBe(false);
  });

  it("prestation archivée : rien de prévu, une note", () => {
    const [annee] = construireFil(base({ prestation: { type: "maintenance", statut: "actif", inactive: true } }));
    expect(annee.notes.join(" ")).toMatch(/arrêtée ou archivée/);
    expect(annee.evenements.some((e) => e.type === "auto_prevu" || e.type === "relance")).toBe(false);
  });
});

const contrat = (id: string, periodes: ContratPrevisionnel["periodes"], type: ContratPrevisionnel["type"] = "maintenance"): ContratPrevisionnel => ({
  id, type, libelle: id, siteId: `s-${id}`, siteNom: `Site ${id}`, clientNom: `Client ${id}`, periodes,
});
const an = (debut: string, echeance: string, ht: number, etape: ContratPrevisionnel["periodes"][number]["etape"] = "en_cours") => ({ debut, echeance, ht, ttc: Math.round(ht * 1.2), etape });

describe("prévisionnel des renouvellements", () => {
  it("statuts, prix de l'année suivante, reconduction, résilié exclu, retard signalé, pic", () => {
    const p = calculerPrevisionnel([
      contrat("A", [an("2026-01-01", "2026-12-31", 48000, "confirme"), an("2027-01-01", "2027-12-31", 50000)]),
      contrat("B", [an("2026-04-01", "2027-03-31", 30000, "devis_signe")]),
      contrat("C", [an("2026-03-01", "2027-02-28", 20000)], "hebergement"),
      contrat("D", [an("2026-03-15", "2027-03-14", 10000)]),
      contrat("E", [an("2026-01-01", "2026-11-30", 99900, "resilie")]),
      contrat("F", [an("2025-11-01", "2026-10-31", 12000)]),
    ], "2026-12-01", "2027-11-30", "2026-12-15");
    expect(p.mois).toHaveLength(12);
    const parMois = Object.fromEntries(p.mois.filter((m) => m.nombre).map((m) => [m.cle, m.renouvellements.map((r) => `${r.prestationId}:${r.statut}:${r.ht}`)]));
    expect(parMois).toEqual({
      "2026-12": ["A:renouvele:50000"],
      "2027-02": ["C:a_renouveler:20000"],
      "2027-03": ["D:a_renouveler:10000", "B:signe:30000"],
      "2027-10": ["F:prevu:12000"],
    });
    expect(p.pic?.cle).toBe("2027-03");
    expect(p.total).toMatchObject({ ht: 122000, nombre: 5, htMaintenance: 102000, htAcquis: 80000 });
    expect(p.enRetard.map((r) => r.prestationId)).toEqual(["F"]);
  });

  it("vues : 12 prochains mois, année en cours et suivante", () => {
    expect(vuesPrevisionnel("2026-12-15").map((v) => [v.code, v.debut, v.fin])).toEqual([
      ["12", "2026-12-01", "2027-11-30"], ["2026", "2026-01-01", "2026-12-31"], ["2027", "2027-01-01", "2027-12-31"],
    ]);
    expect(calculerPrevisionnel([], "2027-01-01", "2027-12-31", "2026-12-15")).toMatchObject({ pic: null, total: { ht: 0, nombre: 0 } });
  });
});

describe("rapport de maintenance", () => {
  it("périodes : mois, trimestre, année ; futur et codes invalides refusés", () => {
    expect(lirePeriode("m-2026-11", "2026-12-15")).toMatchObject({ genre: "mois", debut: "2026-11-01", fin: "2026-11-30", libelle: "novembre 2026", enCours: false });
    expect(lirePeriode("m-2028-02", "2028-03-01")).toMatchObject({ fin: "2028-02-29" });
    expect(lirePeriode("t-2026-4", "2026-12-15")).toMatchObject({ debut: "2026-10-01", fin: "2026-12-31", libelle: "4e trimestre 2026", enCours: true });
    expect(lirePeriode("t-2026-1", "2026-12-15")?.libelle).toBe("1er trimestre 2026");
    expect(lirePeriode("a-2026", "2026-12-15")).toMatchObject({ debut: "2026-01-01", fin: "2026-12-31", enCours: true });
    for (const code of ["m-2027-01", "m-2026-13", "t-2026-5", "a-26", "", null, "x"]) expect(lirePeriode(code, "2026-12-15")).toBeNull();
    const p = periodesProposees("2026-12-15");
    expect(p.mois).toHaveLength(12);
    expect(p.mois[0].code).toBe("m-2026-12");
    expect(p.mois[11].code).toBe("m-2026-01");
    expect(p.trimestre.map((x) => x.code)).toEqual(["t-2026-4", "t-2026-3", "t-2026-2", "t-2026-1", "t-2025-4", "t-2025-3"]);
    expect(p.annee.map((x) => x.code)).toEqual(["a-2026", "a-2025", "a-2024"]);
    expect(libelleGeneration({ genre: "trimestre", debut: "2026-07-01" })).toBe("3e trimestre 2026");
  });

  it("disponibilité", () => {
    expect(disponibilite(0, 0)).toBeNull();
    expect(disponibilite(43200, 0)).toBe(100);
    expect(disponibilite(43200, 432)).toBe(99);
    expect(disponibilite(100, 500)).toBe(0);
  });

  it("le PDF se génère, avec ou sans données", async () => {
    const periode = lirePeriode("m-2026-11", "2026-12-15")!;
    const complet: DonneesRapport = {
      site: { id: "x", nom: "Boulangerie Martin", url: "https://boulangerie.example", clientNom: "Martin SARL" },
      periode, arrete: "2026-11-30",
      misesAJour: ["2026-11-03", "2026-11-24"], misesAJour3Mois: { debut: "2026-09-01", fin: "2026-11-30", nombre: 5 },
      surveillance: { depuis: "2026-11-01", pannes: 1, minutesPanne: 75, disponibilite: 99.8, securite: 0, securiteOuverte: 0 },
      technique: { wordpress: "6.7.1", php: "8.3", sslJusquau: "2027-02-01", sauvegardesAuto: true, sauvegardeVerifiee: "2026-11-20", extensions: 12, extensionsVerifiees: 10, extensionsAJour: 10 },
      seo: { audit: { fin: "2026-11-25", notes: { globale: 82, technique: 90, editorial: 70, performance: null }, pages: 18, comptes: { critique: 0, a_ameliorer: 3, correct: 20, non_verifie: 1 }, pistes: ["Ajouter des descriptions → Google"] },
        precedent: { fin: "2026-10-01", notes: { globale: 75, technique: 80, editorial: 70, performance: 60 } }, auditsPeriode: 1 },
      searchConsole: null,
      contrat: { libelle: "Maintenance", formule: "Classique", debut: "2026-05-01", echeance: "2027-04-30" },
    };
    const pdf = await genererRapportMaintenance(complet);
    expect(pdf.subarray(0, 5).toString()).toBe("%PDF-");
    const vide = await genererRapportMaintenance({ ...complet, misesAJour: [], surveillance: null, technique: null, seo: { audit: null, precedent: null, auditsPeriode: 0 }, contrat: null });
    expect(vide.subarray(0, 5).toString()).toBe("%PDF-");
    // Note de sécurité Mozilla Observatory cochée par Hugo : section ajoutée.
    const avecSecurite = await genererRapportMaintenance({ ...complet, securite: { note: "B", score: 70, reussis: 9, total: 12, points: ["HTTPS imposé (HSTS)"], analyseLe: "2026-12-18" } });
    expect(avecSecurite.subarray(0, 5).toString()).toBe("%PDF-");
    expect(avecSecurite.length).toBeGreaterThan(pdf.length);
  }, 30_000);
});
