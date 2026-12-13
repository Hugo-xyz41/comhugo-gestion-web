/** E-mails : mise en page, échappement, variables, règles d'environnement, classement des échecs SMTP. */
import { describe, expect, it } from "vitest";
import { destinationEnvoi, issueEchec, messageEchec } from "@/lib/emails/envoi";
import { ajouterBandeauPreproduction, composerMessage, fragmentHtml, htmlVersTexte, remplirVariables, texteVersHtml, variablesInconnues } from "@/lib/emails/format";
import { SIGNATURE_DEFAUT } from "@/lib/emails/signature";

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
    // Comme une messagerie : une ligne par <div>, une ligne vide entre les paragraphes, aucun style.
    expect(html.match(/<div><br><\/div>/g)).toHaveLength(2);
    expect(html).toContain("<div>Ligne 1</div>\n<div>Ligne <b>2</b></div>");
    expect(html).not.toContain("style=");
    expect(html).toContain('href="https://comhugo.xyz/page?a=1&amp;b=2"');
    expect(html).toContain('href="mailto:contact@comhugo.xyz"');
    // La ponctuation finale ne fait pas partie du lien.
    expect(html).toContain("b=2</a>.");
  });

  it("n'accepte que les liens http(s) : pas de javascript:", () => {
    const html = texteVersHtml("javascript:alert(1) et data:text/html,x");
    expect(html).not.toContain("href");
  });

  it("aucune mise en page : texte simple, puis la signature HTML telle quelle ; version texte avec « -- »", () => {
    const signature = '<table role="presentation"><tr><td><b>Hugo Leroy</b> / Com&#39;Hugo<br><a href="https://www.comhugo.xyz/">www.comhugo.xyz</a></td></tr></table>';
    const m = composerMessage({ objet: "Devis <urgent>", corps: "Merci **beaucoup**", signature });
    expect(m.html).toContain("<title>Devis &lt;urgent&gt;</title>");
    expect(m.html).toContain("<body>\n<div dir=\"ltr\">\n<div>Merci <b>beaucoup</b></div>");
    expect(m.html).toContain(signature);
    // Ni bandeau, ni fond, ni largeur fixe, ni couleurs autour du texte.
    expect(m.html).not.toContain("COM'HUGO");
    expect(m.html.replace(signature, "")).not.toMatch(/style=|background|<table/);
    expect(m.texte).toBe("Merci beaucoup\n\n-- \nHugo Leroy / Com'Hugo\nwww.comhugo.xyz (https://www.comhugo.xyz/)");
  });

  it("signature d'origine : accents, lien du site corrigé, version texte lisible", () => {
    expect(SIGNATURE_DEFAUT).not.toMatch(/<(html|head|body)\b|<!DOCTYPE|\[www/i);
    const texte = htmlVersTexte(SIGNATURE_DEFAUT);
    expect(texte).toContain("Hugo Leroy / Com'Hugo");
    expect(texte).toContain("Graphisme — Webdesign Freelance");
    expect(texte).toContain("Référencement · Stratégie de communication & marketing · Événementiel");
    expect(texte).toContain("+33 (0)6 65 49 36 88 · pro.hugoleroy@gmail.com");
    expect(texte).toContain("www.comhugo.xyz (https://www.comhugo.xyz/)");
    expect(texte).toContain("Déposer un avis Google (https://g.page/r/CWW4HUKk7dEhEBM/review)");
    expect(texte).not.toMatch(/[<>]|&[a-z]+;|\[if/);
  });

  it("une page complète collée comme signature : seul le contenu de <body> est gardé", () => {
    const page = '<!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.0 Transitional//EN">\n<html><head><meta charset="utf-8"><title>x</title></head>\n<body style="margin:0">\n<table><tr><td>Hugo</td></tr></table>\n</body>\n</html>';
    expect(fragmentHtml(page)).toBe("<table><tr><td>Hugo</td></tr></table>");
    expect(fragmentHtml("<p>déjà un fragment</p>")).toBe("<p>déjà un fragment</p>");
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
