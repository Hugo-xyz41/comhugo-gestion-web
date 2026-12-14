/** Modèles HTML : variables échappées, délai avant l'échéance, nettoyage, version texte, bandeau de préproduction. */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  ajouterAvantFinCorps,
  ajouterBandeauPreproduction,
  delaiEcheance,
  htmlVersTexte,
  nettoyerHtml,
  remplirVariablesHtml,
  rendreModeleHtml,
  variablesInconnues,
} from "@/lib/emails/format";

const MODELE_HUGO = readFileSync(new URL("../modeles/maintenance-fin-de-contrat.html", import.meta.url), "utf8");

describe("délai avant l'échéance", () => {
  it("dans N jours, demain, aujourd'hui, dépassée", () => {
    expect(delaiEcheance(30)).toBe("dans 30 jours");
    expect(delaiEcheance(2)).toBe("dans 2 jours");
    expect(delaiEcheance(1)).toBe("demain");
    expect(delaiEcheance(0)).toBe("aujourd'hui");
    expect(delaiEcheance(-1)).toBe("dépassée depuis 1 jour");
    expect(delaiEcheance(-4)).toBe("dépassée depuis 4 jours");
  });
});

describe("modèle de Hugo", () => {
  it("« Fin du contrat dans 30 jours » est variable ; aucune variable inconnue", () => {
    expect(MODELE_HUGO).toContain("Fin du contrat {{delai_echeance}}");
    expect(MODELE_HUGO).not.toContain("dans 30 jours");
    expect(variablesInconnues(MODELE_HUGO)).toEqual([]);
    // Prénom absent : « Bonjour ! » sans espace en trop.
    expect(remplirVariablesHtml(MODELE_HUGO, { site: "Boulangerie", echeance: "30 juin 2030" })).toContain("Bonjour ! Petit message amical : le contrat de maintenance de votre site Boulangerie se termine le 30 juin 2030.");
    expect(remplirVariablesHtml(MODELE_HUGO, { delai_echeance: delaiEcheance(15) })).toContain("Fin du contrat dans 15 jours");
  });
  it("rempli pour l'envoi : notes de travail retirées, commentaires Outlook conservés", () => {
    const html = rendreModeleHtml(MODELE_HUGO, { delai_echeance: "dans 30 jours" });
    expect(html).not.toMatch(/\{\{|Konstantin|MESSAGE SUBJECT/);
    expect(html).toContain("<!--[if mso]>");
    expect(html.startsWith("<!DOCTYPE")).toBe(true);
  });
  it("le nettoyage ne change rien à sa mise en page", () => {
    expect(nettoyerHtml(MODELE_HUGO)).toBe(MODELE_HUGO);
  });
  it("version texte lisible : textes, boutons et liens, sans balises ni styles", () => {
    const texte = htmlVersTexte(remplirVariablesHtml(MODELE_HUGO, { delai_echeance: "dans 30 jours" }));
    expect(texte).toContain("Le contrat de maintenance de votre site web arrive bientôt à expiration.");
    expect(texte).toContain("Fin du contrat dans 30 jours");
    expect(texte).toContain("EN SAVOIR PLUS (https://www.comhugo.xyz/prestations/webmastering/)");
    expect(texte).toContain("Sécurité");
    expect(texte).toContain("✓");
    expect(texte).not.toMatch(/[<>{}]|mso|border-collapse/);
    expect(texte).not.toMatch(/\n{3,}/);
  });
  it("bandeau de préproduction placé en haut du message", () => {
    const m = ajouterBandeauPreproduction({ html: MODELE_HUGO, texte: "t" }, "client@exemple.fr");
    const corps = m.html.indexOf("<body");
    expect(m.html.indexOf("Essai de préproduction")).toBeGreaterThan(corps);
    expect(m.html.indexOf("Essai de préproduction")).toBeLessThan(m.html.indexOf("PREHEADER"));
  });
});

describe("sécurité des modèles HTML", () => {
  it("valeurs échappées : un nom de client ne peut pas injecter de balises", () => {
    expect(remplirVariablesHtml("<p>{{client}} {{ prenom }}{{absent}}</p>", { client: "Martin & <Fils>", prenom: "Zoé" })).toBe("<p>Martin &amp; &lt;Fils&gt; Zoé</p>");
  });
  it("scripts, cadres, formulaires, attributs on… et liens javascript: retirés", () => {
    const sale = `<html><head><meta http-equiv="refresh" content="0;url=https://x"><script>alert(1)</script></head>
<body onload="x()"><a href="javascript:alert(1)" onclick='y()'>a</a><iframe src="https://x"></iframe><form action="/x"><input></form>
<img src="https://ok.example/i.png" onerror=z()><p style="color:red">ok</p></body></html>`;
    const propre = nettoyerHtml(sale);
    expect(propre).not.toMatch(/script|iframe|<form|onload|onclick|onerror|javascript:|refresh/i);
    expect(propre).toContain('<img src="https://ok.example/i.png">');
    expect(propre).toContain('<p style="color:red">ok</p>');
  });
  it("fragment ajouté avant </body>", () => {
    expect(ajouterAvantFinCorps("<body><p>a</p></body>", "<p>STOP</p>")).toBe("<body><p>a</p><p>STOP</p>\n</body>");
    expect(ajouterAvantFinCorps("<p>a</p>", "<p>STOP</p>")).toBe("<p>a</p>\n<p>STOP</p>");
  });
});
