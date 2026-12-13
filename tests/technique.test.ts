/** Fiche technique : lecture de « Santé du site », comparaison de versions, alertes, reconnaissance des extensions. */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { alertesSite, comparerVersions, type DonneesAlertes } from "@/lib/technique/alertes";
import { lireSanteSite } from "@/lib/technique/sante-site";
import { memeExtension } from "@/lib/technique/sources";

const EXEMPLE = readFileSync(new URL("./exemples/sante-site.txt", import.meta.url), "utf8");

describe("lecture de « Santé du site »", () => {
  it("versions, thème enfant, constructeur, serveur et extensions actives/inactives", () => {
    const s = lireSanteSite(EXEMPLE)!;
    expect(s).toMatchObject({
      wpVersion: "6.8.1",
      theme: "Divi Enfant (enfant de Divi)",
      themeVersion: "1.0.0",
      constructeur: "Divi",
      phpVersion: "8.1.31",
      dbVersion: "MariaDB 10.6.21",
      serveur: "LiteSpeed",
    });
    expect(s.extensions).toEqual([
      { nom: "Contact Form 7", version: "6.0.6", active: true, majAuto: false },
      { nom: "LiteSpeed Cache", version: "7.1", active: true, majAuto: true },
      { nom: "Yoast SEO", version: "25.1", active: true, majAuto: false },
      { nom: "Monarch Plugin", version: "1.4.14", active: true, majAuto: false },
      { nom: "Hello Dolly", version: "1.7.2", active: false, majAuto: false },
    ]);
  });

  it("texte qui n'est pas « Santé du site » : refusé ; Elementor reconnu ; MySQL ; nom avec « : »", () => {
    expect(lireSanteSite("Bonjour, voici mon site")).toBeNull();
    const s = lireSanteSite(
      "### wp-core ###\nversion: 6.7\n### wp-active-theme ###\nname: Hello Elementor (hello-elementor)\nversion: 3.1\n" +
        "### wp-plugins-active (2) ###\nElementor: version: 3.25.0, author: Elementor.com, Auto-updates disabled\n" +
        "Akismet Anti-spam: Spam Protection: version: 5.3, author: Automattic - Anti-spam Team, Auto-updates disabled\n" +
        "### wp-database ###\nserver_version: 8.0.36\n",
    )!;
    expect(s.constructeur).toBe("Elementor");
    expect(s.dbVersion).toBe("MySQL 8.0.36");
    expect(s.phpVersion).toBeNull();
    expect(s.extensions[1]).toMatchObject({ nom: "Akismet Anti-spam: Spam Protection", version: "5.3" });
  });
});

describe("versions et extensions", () => {
  it("compare les numéros de version", () => {
    expect(comparerVersions("6.7.1", "6.10")).toBe(-1);
    expect(comparerVersions("7.2", "7.2.0")).toBe(0);
    expect(comparerVersions("25.1", "24.9.3")).toBe(1);
    expect(comparerVersions("bêta", "1.0")).toBeNull();
  });

  it("reconnaît une extension de l'annuaire par son nom", () => {
    expect(memeExtension("Yoast SEO", "Yoast SEO &#8211; Advanced SEO with real-time guidance")).toBe(true);
    expect(memeExtension("Contact Form 7", "Contact Form 7")).toBe(true);
    expect(memeExtension("Yoast SEO", "Yoast SEO Premium Toolkit")).toBe(false);
    expect(memeExtension("Akismet", "All in One SEO")).toBe(false);
  });
});

describe("alertes", () => {
  const base: DonneesAlertes = {
    aujourdhui: "2026-12-13",
    delaiJours: 90,
    profil: { wpVersion: "7.2", phpVersion: "8.4.2", cms: "WordPress", sslActif: true, sslExpireLe: null, derniereSauvegardeVerifiee: null, verifieLe: "2026-12-01" },
    extensions: [{ nom: "Contact Form 7", version: "6.2.6", derniereVersion: "6.2.6", annuaire: "present" }],
    controle: { sslExpireLe: "2027-03-01", sslErreur: null },
    references: { wordpress: "7.2", php: [{ cycle: "8.4", finSupport: "2028-12-31" }, { cycle: "8.1", finSupport: "2025-12-31" }, { cycle: "8.2", finSupport: "2027-01-31" }] },
  };

  it("tout est à jour : aucune alerte ; fiche vide : à remplir", () => {
    expect(alertesSite(base)).toEqual([]);
    expect(alertesSite({ ...base, profil: null })).toEqual([{ code: "fiche_vide", niveau: "info", message: "Fiche technique à remplir." }]);
  });

  it("urgences d'abord : certificat expiré, PHP plus maintenu, extension retirée ; puis retards et revérification", () => {
    const a = alertesSite({
      ...base,
      profil: { ...base.profil!, wpVersion: "6.8.1", phpVersion: "8.1.31", verifieLe: "2026-08-01", derniereSauvegardeVerifiee: "2026-01-15" },
      extensions: [
        { nom: "Contact Form 7", version: "6.0.6", derniereVersion: "6.2.6", annuaire: "present" },
        { nom: "WP File Manager", version: "6.0", derniereVersion: null, annuaire: "ferme" },
        { nom: "Monarch Plugin", version: "1.4.14", derniereVersion: null, annuaire: "absent" },
      ],
      controle: { sslExpireLe: "2026-12-10", sslErreur: null },
    });
    expect(a.map((x) => [x.code, x.niveau])).toEqual([
      ["ssl_expire", "urgent"],
      ["php_obsolete", "urgent"],
      ["extension_fermee", "urgent"],
      ["wp_retard", "attention"],
      ["extensions_retard", "attention"],
      ["fiche_a_verifier", "attention"],
      ["sauvegarde_ancienne", "attention"],
    ]);
    expect(a[1].message).toBe("PHP 8.1 n'est plus maintenu depuis le 31/12/2025 (failles non corrigées).");
    expect(a[4].message).toBe("1 extension à mettre à jour : Contact Form 7.");
  });

  it("bientôt : certificat dans 30 jours, fin de support de PHP dans 90 jours ; erreur de certificat prioritaire", () => {
    const a = alertesSite({ ...base, profil: { ...base.profil!, phpVersion: "8.2.20" }, controle: { sslExpireLe: "2027-01-05", sslErreur: null } });
    expect(a.map((x) => x.code)).toEqual(["ssl_bientot", "php_bientot"]);
    expect(a[0].message).toBe("Certificat SSL : expire le 05/01/2027 (dans 23 jours).");
    const b = alertesSite({ ...base, controle: { sslExpireLe: null, sslErreur: "certificat auto-signé (non reconnu par les navigateurs)" } });
    expect(b[0]).toMatchObject({ code: "ssl_erreur", niveau: "urgent" });
    // Sans contrôle automatique : la date saisie, puis « pas de SSL ».
    expect(alertesSite({ ...base, controle: null, profil: { ...base.profil!, sslExpireLe: "2026-12-20" } })[0].code).toBe("ssl_bientot");
    expect(alertesSite({ ...base, controle: null, profil: { ...base.profil!, sslActif: false } })[0].code).toBe("ssl_absent");
  });

  it("CMS autre que WordPress : pas de comparaison avec la version de WordPress", () => {
    expect(alertesSite({ ...base, profil: { ...base.profil!, cms: "Shopify", wpVersion: "1.0" } })).toEqual([]);
  });
});
