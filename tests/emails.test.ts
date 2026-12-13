/** E-mails : mise en page, échappement, variables, règles d'environnement, classement des échecs SMTP. */
import { describe, expect, it } from "vitest";
import { destinationEnvoi, issueEchec, messageEchec } from "@/lib/emails/envoi";
import { ajouterBandeauPreproduction, composerMessage, remplirVariables, texteVersHtml, variablesInconnues } from "@/lib/emails/format";

describe("mise en page", () => {
  it("échappe tout le HTML saisi", () => {
    const html = texteVersHtml('<script>alert(1)</script> & "x" <img src=x onerror=alert(1)>');
    expect(html).not.toContain("<script");
    expect(html).not.toContain("<img");
    expect(html).toContain("&lt;script&gt;");
    expect(html).toContain("&amp;");
  });

  it("paragraphes, retours à la ligne, gras et liens", () => {
    const html = texteVersHtml("Bonjour,\n\nLigne 1\nLigne **2**\n\nVoir https://comhugo.xyz/page?a=1&b=2. Écrire à contact@comhugo.xyz");
    expect(html.match(/<p /g)).toHaveLength(3);
    expect(html).toContain("Ligne 1<br>Ligne <strong");
    expect(html).toContain('href="https://comhugo.xyz/page?a=1&amp;b=2"');
    expect(html).toContain('href="mailto:contact@comhugo.xyz"');
    // La ponctuation finale ne fait pas partie du lien.
    expect(html).toContain("b=2</a>.");
  });

  it("n'accepte que les liens http(s) : pas de javascript:", () => {
    const html = texteVersHtml("javascript:alert(1) et data:text/html,x");
    expect(html).not.toContain("href");
  });

  it("le message contient la signature, l'objet échappé et une version texte sans **", () => {
    const m = composerMessage({ objet: "Devis <urgent>", corps: "Merci **beaucoup**", signature: "Hugo Leroy\nCom'Hugo" });
    expect(m.html).toContain("<title>Devis &lt;urgent&gt;</title>");
    expect(m.html).toContain("Hugo Leroy<br>Com&#39;Hugo");
    expect(m.texte).toBe("Merci beaucoup\n\n--\nHugo Leroy\nCom'Hugo");
  });

  it("bandeau de préproduction avec le destinataire prévu", () => {
    const m = ajouterBandeauPreproduction(composerMessage({ objet: "o", corps: "c", signature: null }), "client@exemple.fr");
    expect(m.html).toContain("Essai de préproduction");
    expect(m.html).toContain("client@exemple.fr");
    expect(m.texte.startsWith("[ESSAI DE PRÉPRODUCTION")).toBe(true);
  });
});

describe("variables des modèles", () => {
  it("remplace les variables connues", () => {
    expect(remplirVariables("Échéance le {{echeance}} pour {{ site }}", { echeance: "1er mars 2027", site: "Fleurs" })).toBe(
      "Échéance le 1er mars 2027 pour Fleurs",
    );
  });
  it("une variable vide disparaît sans laisser d'espace, la typographie française est conservée", () => {
    expect(remplirVariables("Bonjour {{prenom}},", { prenom: null })).toBe("Bonjour,");
    expect(remplirVariables("Bonjour {{prenom}},", { prenom: "Anne" })).toBe("Bonjour Anne,");
    expect(remplirVariables("Merci ! Question : oui ?", {})).toBe("Merci ! Question : oui ?");
  });
  it("signale les variables inconnues", () => {
    expect(variablesInconnues("{{client}} {{prix}} {{prix}} {{Echeance}}")).toEqual(["prix", "Echeance"]);
  });
});

describe("règles d'envoi selon l'environnement", () => {
  const base = { destinataire: "client@exemple.fr", copieCachee: "contact@comhugo.xyz" };
  it("production : vrai destinataire et copie cachée", () => {
    expect(destinationEnvoi({ ...base, environnement: "production", redirection: "test@comhugo.xyz" })).toEqual({
      ok: true, a: "client@exemple.fr", cci: "contact@comhugo.xyz", prefixeObjet: "", redirige: false,
    });
  });
  it("production : pas de copie cachée en double si on s'écrit à soi-même", () => {
    const d = destinationEnvoi({ destinataire: "contact@comhugo.xyz", copieCachee: "contact@comhugo.xyz", environnement: "production", redirection: undefined });
    expect(d.ok && d.cci).toBe(null);
  });
  it("préproduction : uniquement l'adresse de test, sans copie, objet préfixé", () => {
    expect(destinationEnvoi({ ...base, environnement: "preproduction", redirection: "test@comhugo.xyz" })).toEqual({
      ok: true, a: "test@comhugo.xyz", cci: null, prefixeObjet: "[PRÉPROD] ", redirige: true,
    });
  });
  it("préproduction sans adresse de test, développement, environnement inconnu : rien ne part", () => {
    expect(destinationEnvoi({ ...base, environnement: "preproduction", redirection: "" }).ok).toBe(false);
    expect(destinationEnvoi({ ...base, environnement: "development", redirection: "test@comhugo.xyz" }).ok).toBe(false);
    expect(destinationEnvoi({ ...base, environnement: "Production", redirection: "" }).ok).toBe(false);
    expect(destinationEnvoi({ ...base, environnement: undefined, redirection: "" }).ok).toBe(false);
  });
});

describe("échecs SMTP", () => {
  it("échec avant la transmission du message → erreur (on peut réessayer)", () => {
    expect(issueEchec({ code: "EAUTH", command: "AUTH PLAIN" })).toBe("erreur");
    expect(issueEchec({ code: "ECONNECTION" })).toBe("erreur");
    expect(issueEchec({ code: "EENVELOPE", command: "RCPT TO" })).toBe("erreur");
    expect(issueEchec({ command: "MAIL FROM" })).toBe("erreur");
  });
  it("échec pendant ou après la transmission → à vérifier (jamais retenté automatiquement)", () => {
    expect(issueEchec({ code: "ETIMEDOUT", command: "DATA" })).toBe("a_verifier");
    expect(issueEchec({ code: "ESOCKET" })).toBe("a_verifier");
    expect(issueEchec(new Error("inconnu"))).toBe("a_verifier");
    expect(issueEchec(null)).toBe("a_verifier");
  });
  it("message lisible et limité", () => {
    expect(messageEchec({ code: "EAUTH", response: "535 5.7.8 Error: authentication failed" })).toBe(
      "identifiant ou mot de passe SMTP refusé (535 5.7.8 Error: authentication failed)",
    );
    expect(messageEchec({ message: "x".repeat(1000) }).length).toBeLessThanOrEqual(500);
  });
});
