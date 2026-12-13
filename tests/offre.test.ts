/** Offre de renouvellement de l'e-mail de rappel : formules n°1/2/3 ou hébergement, selon la prestation, sans aucun prix. */
import { describe, expect, it } from "vitest";
import { remplirVariablesHtml } from "@/lib/emails/format";
import { offreRenouvellement } from "@/lib/metier/offre";

const formules = [
  { id: "f3", niveau: 3, resume: "⚡ Performances" },
  { id: "f1", niveau: 1, resume: "🔒 Surveillance\n💾 Sauvegarde mensuelle" },
  { id: "f2", niveau: 2, resume: null },
];

describe("offre de renouvellement", () => {
  it("maintenance : formules dans l'ordre, formule actuelle signalée, résumé seulement s'il existe, option hébergement", () => {
    const t = offreRenouvellement({ type: "maintenance", libelle: null, formuleActuelle: "f1", formules });
    expect(t).toBe(
      "Voici les formules de maintenance proposées pour votre site :\n\n" +
        "**n°1 — Maintenance Essentielle** (votre formule actuelle)\n🔒 Surveillance\n💾 Sauvegarde mensuelle\n\n" +
        "**n°2 — Maintenance Classique**\n\n" +
        "**n°3 — Maintenance Premium**\n⚡ Performances\n\n" +
        "OPTION : 🌐 Gestion du nom de domaine et de l'hébergement",
    );
    expect(t).not.toMatch(/€|HT/);
  });

  it("maintenance sans formule enregistrée ; formule groupée", () => {
    expect(offreRenouvellement({ type: "maintenance", libelle: null, formuleActuelle: null, formules: [] })).toBe("**Maintenance de votre site**");
    const t = offreRenouvellement({ type: "hebergement_domaine_maintenance", libelle: null, formuleActuelle: "f1", formules });
    expect(t.startsWith("**Hébergement, nom de domaine et maintenance de votre site**\n\nVous pouvez aussi changer")).toBe(true);
    expect(t).toContain("**n°1 — Maintenance Essentielle** (votre formule actuelle)");
    expect(t).not.toContain("OPTION");
  });

  it("hébergement, hébergement + domaine, autre prestation", () => {
    expect(offreRenouvellement({ type: "hebergement", libelle: null, formuleActuelle: null, formules: [] })).toBe("🌐 **Hébergement de votre site**");
    expect(offreRenouvellement({ type: "hebergement_domaine", libelle: null, formuleActuelle: null, formules: [] })).toBe(
      "🌐 **Hébergement et nom de domaine de votre site**",
    );
    expect(offreRenouvellement({ type: "autre", libelle: "Licence Elementor Pro", formuleActuelle: null, formules: [] })).toBe("**Licence Elementor Pro**");
  });

  it("dans un modèle HTML : retours à la ligne et gras conservés, valeurs échappées", () => {
    expect(remplirVariablesHtml("<p>{{offre_renouvellement}}</p>", { offre_renouvellement: "**n°1 <b>**\nligne" })).toBe("<p><b>n°1 &lt;b&gt;</b><br>ligne</p>");
  });
});
