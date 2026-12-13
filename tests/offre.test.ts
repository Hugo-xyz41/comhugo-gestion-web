/** Offre de renouvellement de l'e-mail de rappel : formules n°1/2/3 ou hébergement, selon la prestation. */
import { describe, expect, it } from "vitest";
import { remplirVariablesHtml } from "@/lib/emails/format";
import { offreRenouvellement, prixAnnuel } from "@/lib/metier/offre";

const formules = [
  { id: "f3", niveau: 3, prix: 144000, resume: "⚡ Performances" },
  { id: "f1", niveau: 1, prix: 36000, resume: "🔒 Surveillance\n💾 Sauvegarde mensuelle" },
  { id: "f2", niveau: 2, prix: 72000, resume: null },
];

describe("offre de renouvellement", () => {
  it("prix annuel sans décimales inutiles", () => {
    expect(prixAnnuel(48000)).toBe("480 € HT/an");
    expect(prixAnnuel(48050)).toBe("480,50 € HT/an");
    expect(prixAnnuel(144000)).toBe("1 440 € HT/an");
    expect(prixAnnuel(null)).toBe("");
  });

  it("maintenance : formules dans l'ordre, prix du client pour sa formule, résumé seulement s'il existe, option hébergement", () => {
    const t = offreRenouvellement({ type: "maintenance", libelle: null, prixActuel: 30000, formuleActuelle: "f1", formules });
    expect(t).toBe(
      "Voici les formules de maintenance proposées pour votre site :\n\n" +
        "**n°1 — Maintenance Essentielle** : 300 € HT/an (votre formule actuelle)\n🔒 Surveillance\n💾 Sauvegarde mensuelle\n\n" +
        "**n°2 — Maintenance Classique** : 720 € HT/an\n\n" +
        "**n°3 — Maintenance Premium** : 1 440 € HT/an\n⚡ Performances\n\n" +
        "OPTION : 🌐 Gestion du nom de domaine et de l'hébergement",
    );
  });

  it("maintenance sans formule enregistrée : seulement la maintenance et son prix", () => {
    expect(offreRenouvellement({ type: "maintenance", libelle: null, prixActuel: 50000, formuleActuelle: null, formules: [] })).toBe(
      "**Maintenance de votre site** : 500 € HT/an",
    );
  });

  it("formule groupée : prix total actuel, formules au prix catalogue (maintenance seule)", () => {
    const t = offreRenouvellement({ type: "hebergement_domaine_maintenance", libelle: null, prixActuel: 60000, formuleActuelle: "f1", formules });
    expect(t.startsWith("**Hébergement, nom de domaine et maintenance de votre site** : 600 € HT/an\n\nVous pouvez aussi changer")).toBe(true);
    expect(t).toContain("**n°1 — Maintenance Essentielle** : 360 € HT/an (votre formule actuelle)");
    expect(t).not.toContain("OPTION");
  });

  it("hébergement, hébergement + domaine, autre prestation", () => {
    expect(offreRenouvellement({ type: "hebergement", libelle: null, prixActuel: 12000, formuleActuelle: null, formules: [] })).toBe(
      "🌐 **Hébergement de votre site** : 120 € HT/an",
    );
    expect(offreRenouvellement({ type: "hebergement_domaine", libelle: null, prixActuel: null, formuleActuelle: null, formules: [] })).toBe(
      "🌐 **Hébergement et nom de domaine de votre site**",
    );
    expect(offreRenouvellement({ type: "autre", libelle: "Licence Elementor Pro", prixActuel: 5900, formuleActuelle: null, formules: [] })).toBe(
      "**Licence Elementor Pro** : 59 € HT/an",
    );
  });

  it("dans un modèle HTML : retours à la ligne et gras conservés, valeurs échappées", () => {
    expect(remplirVariablesHtml("<p>{{offre_renouvellement}}</p>", { offre_renouvellement: "**n°1 <b>** : 1 €\nligne" })).toBe(
      "<p><b>n°1 &lt;b&gt;</b> : 1 €<br>ligne</p>",
    );
  });
});
