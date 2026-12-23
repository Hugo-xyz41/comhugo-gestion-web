/** Multisite : à quel site du réseau appartient une adresse, audit limité à ce site, filtres Search Console, alertes communes. */
import { describe, expect, it } from "vitest";
import { alertesSite } from "@/lib/technique/alertes";
import { completerProfil, type Profil } from "@/lib/metier/technique";
import { explorer, type OutilsAudit } from "@/lib/seo/robot";
import { dansPerimetre, filtresPages, type PerimetreSite } from "@/lib/sites/perimetre";

const O = "https://exemple.fr";
const principal: PerimetreSite = { site: O, membre: false, autres: [`${O}/paris`, `${O}/lyon/`, "https://boutique.exemple.fr"] };
const paris: PerimetreSite = { site: `${O}/paris/`, membre: true, autres: [O, `${O}/lyon`, "https://boutique.exemple.fr"] };
const boutique: PerimetreSite = { site: "https://boutique.exemple.fr", membre: true, autres: [O, `${O}/paris`] };

describe("périmètre d'un site de réseau", () => {
  it("sous-dossiers : le chemin le plus long l'emporte, sans confondre /paris et /parisien", () => {
    expect(dansPerimetre(`${O}/contact/`, principal)).toBe(true);
    expect(dansPerimetre(`${O}/parisien/`, principal)).toBe(true);
    expect(dansPerimetre(`${O}/paris/contact/`, principal)).toBe(false);
    expect(dansPerimetre(`https://www.exemple.fr/lyon`, principal)).toBe(false);
    expect(dansPerimetre(`${O}/paris/contact/`, paris)).toBe(true);
    expect(dansPerimetre(`${O}/paris?x=1`, paris)).toBe(true);
    expect(dansPerimetre(`${O}/parisien/`, paris)).toBe(false);
    expect(dansPerimetre(`${O}/`, paris)).toBe(false);
  });
  it("Search Console : un site rattaché ne garde que ses pages, le site principal exclut les autres ; rien pour un site indépendant", () => {
    expect(filtresPages(null)).toEqual([]);
    const garde = (p: PerimetreSite, u: string) => filtresPages(p).every((f) => new RegExp(f.expression).test(u) === (f.operator === "includingRegex"));
    expect(garde(paris, `${O}/paris/menu/`)).toBe(true);
    expect(garde(paris, `${O}/parisien/`)).toBe(false);
    expect(garde(paris, `${O}/`)).toBe(false);
    expect(garde(boutique, "https://boutique.exemple.fr/")).toBe(true);
    expect(garde(boutique, `${O}/`)).toBe(false);
    expect(garde(principal, `${O}/`)).toBe(true);
    expect(garde(principal, `https://www.exemple.fr/contact/`)).toBe(true);
    expect(garde(principal, `${O}/lyon/`)).toBe(false);
    expect(garde(principal, "https://boutique.exemple.fr/produit/")).toBe(false);
  });
});

describe("audit SEO d'un multisite en sous-dossiers", () => {
  const page = (...liens: string[]) => `<html><head><title>Page</title></head><body>${liens.map((l) => `<a href="${l}">lien</a>`).join("")}</body></html>`;
  const plan = (...l: string[]) => `<urlset>${l.map((u) => `<url><loc>${u}</loc></url>`).join("")}</urlset>`;
  const corps: Record<string, [string, string]> = {
    [`${O}/robots.txt`]: ["text/plain", `User-agent: *\nDisallow:\nSitemap: ${O}/wp-sitemap.xml`],
    [`${O}/wp-sitemap.xml`]: ["application/xml", plan(`${O}/`, `${O}/contact/`)],
    [`${O}/paris/wp-sitemap.xml`]: ["application/xml", plan(`${O}/paris/`, `${O}/paris/menu/`)],
    [`${O}/`]: ["text/html", page("/contact/", "/paris/")],
    [`${O}/contact/`]: ["text/html", page("/", "/paris/menu/")],
    [`${O}/paris/`]: ["text/html", page("/", "/paris/equipe/")],
    [`${O}/paris/equipe/`]: ["text/html", page("/paris/")],
    [`${O}/paris/menu/`]: ["text/html", page("/paris/")],
  };
  const outils: OutilsAudit = {
    attendre: async () => {},
    lire: async (adresse: string) => {
      const c = corps[adresse];
      return { ok: true, adresse, statut: c ? 200 : 404, type: c?.[0] ?? "text/html", corps: c?.[1] ?? "", redirection: null, robotsTag: null, duree: 10, octets: 100 } as never;
    },
  };
  const lues = async (depart: string, p: PerimetreSite | null) => {
    const e = await explorer(depart, outils, 50, undefined, p);
    return { pages: e.pages.map((x) => x.adresse.replace(O, "")).sort(), sitemap: e.sitemap, nonLues: e.nonLues };
  };
  it("chaque site n'audite que ses pages, avec son propre sitemap", async () => {
    expect(await lues(O, principal)).toEqual({ pages: ["/", "/contact/"], sitemap: { adresse: `${O}/wp-sitemap.xml`, pages: 2, verifie: true }, nonLues: 0 });
    expect(await lues(`${O}/paris/`, paris)).toEqual({ pages: ["/paris/", "/paris/equipe/", "/paris/menu/"], sitemap: { adresse: `${O}/paris/wp-sitemap.xml`, pages: 2, verifie: true }, nonLues: 0 });
  });
  it("site indépendant : exploration inchangée", async () => {
    expect((await lues(O, null)).pages).toEqual(["/", "/contact/", "/paris/", "/paris/equipe/", "/paris/menu/"]);
  });
});

describe("fiche technique d'un site rattaché", () => {
  const vide = { aujourdhui: "2030-05-20", delaiJours: 180, extensions: [], references: { wordpress: "9.0", php: [] } };
  it("alertes : WordPress et fiche à remplir signalés sur le site principal ; certificat signalé même sans fiche", () => {
    expect(alertesSite({ ...vide, profil: null, controle: null, membreReseau: true })).toEqual([]);
    expect(alertesSite({ ...vide, profil: null, controle: { sslExpireLe: "2030-05-25", sslErreur: null }, membreReseau: true }).map((a) => a.code)).toEqual(["ssl_bientot"]);
    const profil = { wpVersion: "8.0", phpVersion: null, cms: "WordPress", sslActif: null, sslExpireLe: null, derniereSauvegardeVerifiee: null, verifieLe: null };
    expect(alertesSite({ ...vide, profil, controle: null, membreReseau: true })).toEqual([]);
    expect(alertesSite({ ...vide, profil, controle: null }).map((a) => a.code)).toContain("wp_retard");
  });
  it("champs vides complétés par la fiche du site principal, sauf ce qui est propre au site", () => {
    const chef = { wpVersion: "9.0", theme: "Divi", themeVersion: "5.1", hebergeur: "o2switch", domaine: "exemple.fr", sslExpireLe: "2031-01-01" } as unknown as Profil;
    expect(completerProfil(null, chef)).toMatchObject({ wpVersion: "9.0", theme: "Divi", hebergeur: "o2switch", domaine: null, sslExpireLe: null });
    expect(completerProfil({ theme: "Astra", themeVersion: null, wpVersion: null, domaine: "lyon.fr" } as unknown as Profil, chef)).toMatchObject({ wpVersion: "9.0", theme: "Astra", themeVersion: null, domaine: "lyon.fr" });
    expect(completerProfil(null, null)).toBeNull();
  });
});
