/** Rapport quotidien : classement des éléments (urgent, à prévoir, sans intervention), filtres, résumé, PDF ; chiffres de l'accueil. */
import { describe, expect, it } from "vitest";
import { compterContrats } from "@/lib/metier/accueil";
import { debutJourParis } from "@/lib/metier/dates";
import type { EtapePeriode, StatutPrestation, TypePrestation } from "@/lib/metier/libelles";
import type { Prestation } from "@/lib/metier/prestations";
import type { ProspectListe } from "@/lib/metier/prospects";
import type { Rappel } from "@/lib/metier/rappels";
import { construireRapport, filtrerElements, htmlResume, texteResume, type DonneesRapport } from "@/lib/metier/rapport";
import { etatPeriode } from "@/lib/metier/renouvellements";
import { genererRapportQuotidien } from "@/lib/rapports/rapport-pdf";

const AUJ = "2026-12-14";

let n = 0;
function prestation(r: { echeance: string; limite?: string; etape?: EtapePeriode; statut?: StatutPrestation; type?: TypePrestation; client?: string; formule?: string }): Prestation {
  n += 1;
  const periode = {
    id: `periode-${n}`, prestationId: `p${n}`, debut: "2026-01-01", echeance: r.echeance, limiteDevis: r.limite ?? r.echeance,
    ht: 10000, taux: 2000, ttc: 12000, etape: r.etape ?? "en_cours", notes: null, creeLe: new Date(),
  };
  return {
    id: `p${n}`, type: r.type ?? "hebergement", intitule: null, libelle: `Prestation ${n}`, formuleId: r.formule ?? null, formuleNom: r.formule ? `Formule ${r.formule}` : null,
    description: null, debutContrat: null, statut: r.statut ?? "actif", notes: null, archiveLe: null, creeLe: new Date(),
    siteId: `s${n}`, siteNom: `site${n}.example`, siteUrl: "", siteType: "vitrine", siteArchive: false,
    clientId: r.client ?? "c1", clientNom: r.client === "c2" ? "Fleuriste Durand" : "Boulangerie Martin", clientArchive: false,
    periode, etat: etatPeriode(periode, AUJ),
  } as Prestation;
}

const vide: DonneesRapport = { aujourdhui: AUJ, prestations: [], rappels: [], emails: [], relances: [], interventions: [], rappelsEnvoyes30j: 0 };

describe("rapport quotidien : classement", () => {
  const expiree = prestation({ echeance: "2026-12-01" });
  const devisAPreparer = prestation({ echeance: "2027-01-31", limite: "2026-12-18", type: "maintenance", formule: "f1" }); // limite dans 4 jours : urgent
  const devisLointain = prestation({ echeance: "2027-02-10", limite: "2027-01-31" }); // limite dans 48 jours : à prévoir
  const devisEnvoye = prestation({ echeance: "2027-03-01", limite: "2027-02-01", etape: "devis_envoye", client: "c2" });
  const devisSigneProche = prestation({ echeance: "2026-12-20", etape: "devis_signe" });
  const confirme = prestation({ echeance: "2026-12-31", etape: "confirme" });
  const resiliee = prestation({ echeance: "2027-01-10", statut: "resilie" });
  const suspendue = prestation({ echeance: "2027-01-10", statut: "suspendu" });
  const aJour = prestation({ echeance: "2027-09-30", limite: "2027-08-31" });
  const avecRappel = prestation({ echeance: "2027-01-31", limite: "2027-01-02" });
  const rappel = { id: "r1", delai: 30, date: "2026-12-03", limiteDevis: "2027-01-02", statut: "a_traiter", prestationId: avecRappel.id, prestation: "Hébergement",
    type: "hebergement", siteNom: "fleurs.example", clientId: "c1", clientNom: "Boulangerie Martin", etape: "en_cours" } as unknown as Rappel;
  const relance = { id: "pr1", entreprise: "Garage Dupont", relance: { etat: "a_faire", rang: 1, total: 3, date: "2026-12-01", jours: -13 } } as unknown as ProspectListe;
  const rapport = construireRapport(
    {
      ...vide,
      prestations: [expiree, devisAPreparer, devisLointain, devisEnvoye, devisSigneProche, confirme, resiliee, suspendue, aJour, avecRappel],
      rappels: [rappel],
      emails: [
        { id: "e1", type: "libre", statut: "brouillon", objet: "Votre site", destinataire: "anne@boulangerie.example", clientId: "c1", clientNom: "Boulangerie Martin", prospectNom: null },
        { id: "e2", type: "rappel", statut: "erreur", objet: "Renouvellement", destinataire: "x@fleurs.example", clientId: "c2", clientNom: "Fleuriste Durand", prospectNom: null },
      ],
      relances: [relance],
      interventions: [
        { siteId: "s9", siteNom: "boutique.example", url: "", clientId: "c1", clientNom: "Boulangerie Martin", alertes: [{ code: "ssl", niveau: "urgent", message: "Certificat SSL expiré." }, { code: "php", niveau: "urgent", message: "PHP obsolète" }] },
        { siteId: "s10", siteNom: "calme.example", url: "", clientId: "c1", clientNom: "Boulangerie Martin", alertes: [{ code: "wp", niveau: "attention", message: "WordPress en retard" }] },
      ],
      rappelsEnvoyes30j: 4,
    },
    new Date("2026-12-14T08:00:00Z"),
  );
  const ou = (cle: string) => rapport.elements.find((e) => e.cle === cle);

  it("chaque prestation dans la bonne rubrique, avec la bonne priorité", () => {
    expect(ou(`prestation-${expiree.id}`)).toMatchObject({ rubrique: "expires", priorite: "urgent", jours: -13 });
    expect(ou(`prestation-${devisAPreparer.id}`)).toMatchObject({ rubrique: "devis_a_preparer", priorite: "urgent", jours: 4, formuleId: "f1", type: "maintenance" });
    expect(ou(`prestation-${devisLointain.id}`)).toMatchObject({ rubrique: "devis_a_preparer", priorite: "a_prevoir", jours: 48 });
    expect(ou(`prestation-${devisEnvoye.id}`)).toMatchObject({ rubrique: "devis_envoyes", priorite: "a_prevoir", etape: "devis_envoye", clientNom: "Fleuriste Durand" });
    expect(ou(`prestation-${devisSigneProche.id}`)).toMatchObject({ rubrique: "a_confirmer", priorite: "urgent", jours: 6 });
    for (const p of [confirme, resiliee, suspendue, aJour]) expect(ou(`prestation-${p.id}`)).toBeUndefined();
  });

  it("une prestation qui a un rappel à traiter n'apparaît qu'une fois, par son rappel", () => {
    expect(ou(`prestation-${avecRappel.id}`)).toBeUndefined();
    expect(ou("rappel-r1")).toMatchObject({ rubrique: "emails", priorite: "urgent", lien: "/rappels" });
  });

  it("e-mails, relances et alertes techniques", () => {
    expect(ou("email-e1")).toMatchObject({ rubrique: "emails", priorite: "a_prevoir", lien: "/emails/e1" });
    expect(ou("email-e2")).toMatchObject({ rubrique: "emails", priorite: "urgent" });
    expect(ou("prospect-pr1")).toMatchObject({ rubrique: "recontacter", priorite: "urgent", lien: "/prospection/pr1" });
    expect(ou("site-s9")).toMatchObject({ rubrique: "technique", priorite: "urgent", detail: "Certificat SSL expiré (et 1 autre alerte urgente)." });
    expect(ou("site-s10")).toBeUndefined();
  });

  it("urgents d'abord, puis à prévoir ; chiffres et éléments sans intervention", () => {
    const premiersAPrevoir = rapport.elements.findIndex((e) => e.priorite === "a_prevoir");
    expect(rapport.elements.slice(premiersAPrevoir).every((e) => e.priorite === "a_prevoir")).toBe(true);
    expect(rapport.chiffres).toEqual({ urgents: 7, aPrevoir: 3, echeances60: 4, aValider: 1 });
    expect(rapport.sansIntervention.renouveles.nombre).toBe(1);
    expect(rapport.sansIntervention.resilies.nombre).toBe(1);
    expect(rapport.sansIntervention.suspendus.nombre).toBe(1);
    expect(rapport.sansIntervention.a_jour.nombre).toBe(1);
    expect(rapport.sansIntervention.rappels_envoyes.nombre).toBe(4);
    expect(rapport.jour).toBe(AUJ);
    expect(rapport.genereLe).toBe("2026-12-14T08:00:00.000Z");
  });

  it("filtres : client, type, niveau de maintenance, statut, priorité, échéance, dates", () => {
    const e = rapport.elements;
    expect(filtrerElements(e, {}).length).toBe(e.length);
    expect(filtrerElements(e, { client: "c2" }).map((x) => x.cle).sort()).toEqual(["email-e2", `prestation-${devisEnvoye.id}`].sort());
    expect(filtrerElements(e, { type: "maintenance" }).map((x) => x.cle)).toEqual([`prestation-${devisAPreparer.id}`]);
    expect(filtrerElements(e, { formule: "f1" })).toHaveLength(1);
    expect(filtrerElements(e, { etape: "expire" }).map((x) => x.cle)).toEqual([`prestation-${expiree.id}`]);
    expect(filtrerElements(e, { priorite: "a_prevoir" })).toHaveLength(3);
    expect(filtrerElements(e, { horizon: "depasse" }).map((x) => x.rubrique).sort()).toEqual(["expires", "recontacter"]);
    expect(filtrerElements(e, { horizon: "7" }).map((x) => x.rubrique).sort()).toEqual(["a_confirmer", "devis_a_preparer"]);
    expect(filtrerElements(e, { du: "2026-12-15", au: "2026-12-31" }).map((x) => x.rubrique).sort()).toEqual(["a_confirmer", "devis_a_preparer"]);
    expect(filtrerElements(e, { horizon: "n'importe quoi", du: "pas une date" }).length).toBe(e.length);
  });

  it("résumé par e-mail : objet, priorités, lien vers le rapport, aucun client contacté", () => {
    const { objet, corps } = texteResume(rapport, "https://gestor.wf/");
    expect(objet).toBe("Rapport du 14 décembre 2026 — 7 urgents, 3 à prévoir");
    expect(corps).toContain("**Urgent (7)**");
    expect(corps).toContain("Contrats arrivés à échéance :");
    expect(corps).toContain("Rapport complet : https://gestor.wf/rapports/2026-12-14");
    expect(corps).toContain("aucun e-mail n'a été envoyé à vos clients");
    expect(texteResume(construireRapport(vide), "").corps).toContain("**Urgent** : rien.");
  });

  it("résumé mis en page (HTML) : bandeau, tuiles de chiffres, cartes par rubrique avec liens et pastilles, bouton", () => {
    const html = htmlResume(rapport, "https://gestor.wf/");
    expect(html).toContain("Rapport du lundi 14 décembre 2026");
    expect(html).toContain("7 actions urgentes");
    expect(html).toContain(">Urgent</div>");
    expect(html).toContain("⌛&nbsp; Contrats arrivés à échéance");
    expect(html).toContain('href="https://gestor.wf/prestations/');
    expect(html).toMatch(/dépassé de \d+ j|aujourd&#39;hui|dans \d+ j/);
    expect(html).toContain('href="https://gestor.wf/rapports/2026-12-14"');
    expect(html).toContain("aucun e-mail n&#39;a été envoyé à vos clients");
    const calme = htmlResume(construireRapport(vide), "");
    expect(calme).toContain("Journée calme");
    expect(calme).not.toContain("<a href");
    // Texte venant de la base : échappé.
    const piege = { ...rapport, elements: [{ ...rapport.elements[0], titre: "<script>x</script>" }] };
    expect(htmlResume(piege, "")).not.toContain("<script>");
  });

  it("PDF du rapport", async () => {
    const pdf = await genererRapportQuotidien(rapport);
    expect(pdf.subarray(0, 5).toString()).toBe("%PDF-");
    expect(pdf.length).toBeGreaterThan(3000);
  });
});

describe("chiffres de l'accueil", () => {
  it("contrats actifs, hébergements, noms de domaine, maintenances", () => {
    const p = (type: TypePrestation, statut: StatutPrestation = "actif") => ({ type, statut, archiveLe: null, siteArchive: false, clientArchive: false });
    expect(
      compterContrats([
        p("hebergement"), p("hebergement_domaine"), p("hebergement_domaine_maintenance"), p("maintenance"), p("autre"),
        p("maintenance", "suspendu"), p("hebergement", "resilie"), { ...p("maintenance"), siteArchive: true },
      ]),
    ).toEqual({ actifs: 5, hebergements: 3, domaines: 2, maintenances: 2 });
  });

  it("début du mois à Paris, heure d'hiver et heure d'été", () => {
    expect(debutJourParis("2026-12-01").toISOString()).toBe("2026-11-30T23:00:00.000Z");
    expect(debutJourParis("2026-07-01").toISOString()).toBe("2026-06-30T22:00:00.000Z");
    expect(debutJourParis("2027-03-28").toISOString()).toBe("2027-03-27T23:00:00.000Z"); // jour du passage à l'heure d'été
  });
});
