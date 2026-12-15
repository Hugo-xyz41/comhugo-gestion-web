/** Failles connues des extensions (Wordfence) : lecture du flux fiche par fiche, plages de versions, alertes. */
import { describe, expect, it } from "vitest";
import { alertesSite, faillesExtension } from "@/lib/technique/alertes";
import { decoupeurFlux, lireFiche, versionTouchee, type FailleConnue } from "@/lib/technique/failles";

const FICHE = {
  id: "a1b2c3",
  title: "Contact Form 7 <= 6.0.5 - Unauthenticated Arbitrary File Upload",
  software: [
    {
      type: "plugin", name: "Contact Form 7", slug: "contact-form-7",
      affected_versions: { "* - 6.0.5": { from_version: "*", from_inclusive: true, to_version: "6.0.5", to_inclusive: true } },
      patched: true, patched_versions: ["6.0.6"],
    },
    { type: "theme", name: "Divi", slug: "divi", affected_versions: { "* - 4.0": { from_version: "*", from_inclusive: true, to_version: "4.0", to_inclusive: true } } },
  ],
  informational: false,
  references: ["https://example.org/x", "https://www.wordfence.com/threat-intel/vulnerabilities/id/a1b2c3"],
  cvss: { vector: "CVSS:3.1/AV:N", score: 9.8, rating: "Critical" },
  cve: "CVE-2026-0001",
  published: "2026-10-02 00:00:00",
};

describe("lecture d'une fiche Wordfence", () => {
  it("garde seulement les extensions recherchées, avec plages, correctif, gravité et lien Wordfence", () => {
    expect(lireFiche("a1b2c3", FICHE, new Set(["contact-form-7", "divi"]))).toEqual([{
      id: "a1b2c3", slug: "contact-form-7", titre: FICHE.title, gravite: 9.8, niveau: "Critical", cve: "CVE-2026-0001",
      plages: [{ de: "*", deInclus: true, a: "6.0.5", aInclus: true }], corrigeeEn: ["6.0.6"],
      lien: "https://www.wordfence.com/threat-intel/vulnerabilities/id/a1b2c3", publieeLe: "2026-10-02",
    }]);
    expect(lireFiche("a1b2c3", FICHE, new Set(["yoast"]))).toEqual([]);
    expect(lireFiche("x", { ...FICHE, informational: true }, new Set(["contact-form-7"]))).toEqual([]);
    expect(lireFiche("x", "n'importe quoi", new Set(["contact-form-7"]))).toEqual([]);
    expect(lireFiche("x", { ...FICHE, cvss: null }, new Set(["contact-form-7"]))[0].gravite).toBeNull();
  });

  it("versions touchées : bornes incluses ou non, « * », versions illisibles", () => {
    const p = [{ de: "*", deInclus: true, a: "6.0.5", aInclus: true }];
    expect(versionTouchee("6.0.5", p)).toBe(true);
    expect(versionTouchee("5.9", p)).toBe(true);
    expect(versionTouchee("6.0.6", p)).toBe(false);
    expect(versionTouchee("6.1", p)).toBe(false);
    expect(versionTouchee("6.0.5", [{ de: "*", deInclus: true, a: "6.0.5", aInclus: false }])).toBe(false);
    expect(versionTouchee("2.0", [{ de: "2.0", deInclus: false, a: "3.0", aInclus: true }])).toBe(false);
    expect(versionTouchee("2.5", [{ de: "2.0", deInclus: false, a: "3.0", aInclus: true }])).toBe(true);
    expect(versionTouchee(null, p)).toBe(false);
    expect(versionTouchee("inconnue", p)).toBe(false);
  });
});

describe("découpage du flux au fil de l'eau", () => {
  it("retrouve chaque fiche quel que soit le découpage des morceaux (accolades et guillemets dans les textes)", () => {
    const flux = JSON.stringify({
      a1b2c3: FICHE,
      "d4\"e5": { id: "d4", title: "Titre avec { accolade } et \"guillemets\" \\ et ]", software: [] },
      f6: { id: "f6", title: "x", software: [{ slug: "yoast" }] },
    });
    for (const taille of [1, 3, 7, 50, 100000]) {
      const vues: [string, unknown][] = [];
      const d = decoupeurFlux((cle, texte) => vues.push([cle, JSON.parse(texte)]));
      for (let i = 0; i < flux.length; i += taille) d.pousser(flux.slice(i, i + taille));
      expect(vues.map(([c]) => c)).toEqual(["a1b2c3", "d4\\\"e5", "f6"]);
      expect(vues[0][1]).toEqual(FICHE);
      expect((vues[1][1] as { title: string }).title).toBe("Titre avec { accolade } et \"guillemets\" \\ et ]");
    }
  });
});

describe("alertes « faille connue »", () => {
  const faille: FailleConnue = lireFiche("a1b2c3", FICHE, new Set(["contact-form-7"]))[0];
  const base = {
    aujourdhui: "2026-12-15", delaiJours: 180, controle: null,
    profil: { wpVersion: null, phpVersion: null, cms: "WordPress", sslActif: null, sslExpireLe: null, derniereSauvegardeVerifiee: null, verifieLe: "2026-12-01" },
  };
  const ext = (version: string, identifiant: string | null = "contact-form-7") => ({ nom: "Contact Form 7", version, derniereVersion: "6.1", annuaire: "present" as const, identifiant });

  it("urgent quand la version installée est touchée par une faille grave, avec la version qui corrige", () => {
    const a = alertesSite({ ...base, extensions: [ext("6.0.1")], references: { wordpress: null, php: [], failles: [faille] } });
    expect(a[0]).toMatchObject({ code: "extension_faille", niveau: "urgent" });
    expect(a[0].message).toBe("Faille connue dans Contact Form 7 6.0.1 : Contact Form 7 <= 6.0.5 - Unauthenticated Arbitrary File Upload — gravité 9,8/10 ; corrigée en 6.0.6 : mettez à jour.");
  });

  it("rien si la version est corrigée, si l'identifiant est inconnu ou sans relevé ; « à prévoir » si la faille est moyenne", () => {
    expect(alertesSite({ ...base, extensions: [ext("6.0.6")], references: { wordpress: null, php: [], failles: [faille] } }).map((a) => a.code)).not.toContain("extension_faille");
    expect(faillesExtension(ext("6.0.1", null), [faille])).toEqual([]);
    expect(alertesSite({ ...base, extensions: [ext("6.0.1")], references: { wordpress: null, php: [] } }).map((a) => a.code)).not.toContain("extension_faille");
    const moyenne = { ...faille, gravite: 5.3, corrigeeEn: [] };
    const a = alertesSite({ ...base, extensions: [ext("6.0.1")], references: { wordpress: null, php: [], failles: [moyenne] } });
    expect(a.find((x) => x.code === "extension_faille")).toMatchObject({ niveau: "attention" });
    expect(a.find((x) => x.code === "extension_faille")!.message).toContain("pas encore de correctif publié : désactivez ou remplacez l'extension");
  });
});
