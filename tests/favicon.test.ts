/** Favicon d'un site : choix de l'icône dans la page, type réel de l'image, essais successifs (sans réseau). */
import { describe, expect, it } from "vitest";
import { chercherFavicon, icones, typeImage } from "@/lib/sites/favicon";
import type { Lecteur, Telechargeur } from "@/lib/surveillance/lecture";

const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(40)]);
const ICO = Buffer.from([0, 0, 1, 0, 1, 0, 16, 16, 0, 0, 1, 0, 32, 0]);
const SVG = Buffer.from('<?xml version="1.0"?>\n<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"></svg>');
const HTML = Buffer.from("<!doctype html><html><head><title>x</title></head></html>");

describe("type réel de l'image", () => {
  it("reconnaît PNG, JPEG, GIF, WebP, ICO et SVG ; refuse une page HTML", () => {
    expect(typeImage(PNG)).toBe("image/png");
    expect(typeImage(Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0]))).toBe("image/jpeg");
    expect(typeImage(Buffer.from("GIF89a\0\0"))).toBe("image/gif");
    expect(typeImage(Buffer.concat([Buffer.from("RIFF"), Buffer.alloc(4), Buffer.from("WEBPVP8 ")]))).toBe("image/webp");
    expect(typeImage(ICO)).toBe("image/x-icon");
    expect(typeImage(SVG)).toBe("image/svg+xml");
    expect(typeImage(HTML)).toBeNull();
    expect(typeImage(Buffer.alloc(0))).toBeNull();
  });
});

describe("icônes déclarées dans la page", () => {
  it("la plus grande d'abord (SVG, apple-touch-icon), adresses absolues, puis /favicon.ico", () => {
    const page = `<head>
      <link rel="icon" href="/wp-content/uploads/cropped-logo-32x32.png" sizes="32x32">
      <link rel="icon" href="/wp-content/uploads/cropped-logo-192x192.png" sizes="192x192">
      <link rel="apple-touch-icon" href="https://cdn.site.fr/apple.png">
      <link rel="stylesheet" href="/style.css">
      <link rel="icon" href="data:image/png;base64,AAAA">
      <link rel="shortcut icon" href="favicon.svg" type="image/svg+xml">
    </head>`;
    expect(icones(page, "https://www.site.fr/accueil/")).toEqual([
      "https://www.site.fr/accueil/favicon.svg",
      "https://www.site.fr/wp-content/uploads/cropped-logo-192x192.png",
      "https://cdn.site.fr/apple.png",
      "https://www.site.fr/wp-content/uploads/cropped-logo-32x32.png",
      "https://www.site.fr/favicon.ico",
    ]);
    expect(icones("", "https://site.fr")).toEqual(["https://site.fr/favicon.ico"]);
    expect(icones('<link rel="icon" href="javascript:alert(1)">', "https://site.fr")).toEqual(["https://site.fr/favicon.ico"]);
  });
});

describe("recherche du favicon", () => {
  const page = (html: string, urlFinale = "https://www.site.fr/"): Lecteur => async () => ({ ok: true, statut: 200, urlFinale, redirections: [], duree: 10, corps: html });
  const fichiers = (contenus: Record<string, { statut?: number; octets: Buffer; tronque?: boolean }>, appels: string[] = []): Telechargeur => async (adresse) => {
    appels.push(adresse);
    const f = contenus[adresse];
    if (!f) return { ok: false, erreur: "connexion impossible", duree: 1, urlFinale: adresse, redirections: [] };
    return { ok: true, statut: f.statut ?? 200, urlFinale: adresse, redirections: [], duree: 1, octets: f.octets, type: null, tronque: f.tronque ?? false };
  };

  it("passe à l'icône suivante si une adresse ne renvoie pas une vraie image", async () => {
    const appels: string[] = [];
    const r = await chercherFavicon("https://site.fr", {
      page: page('<link rel="apple-touch-icon" href="/apple.png"><link rel="icon" href="/icon.png" sizes="32x32">'),
      image: fichiers({ "https://www.site.fr/apple.png": { statut: 404, octets: HTML }, "https://www.site.fr/icon.png": { octets: PNG } }, appels),
    });
    expect(r).toEqual({ ok: true, type: "image/png", image: PNG, source: "https://www.site.fr/icon.png" });
    expect(appels).toEqual(["https://www.site.fr/apple.png", "https://www.site.fr/icon.png"]);
  });

  it("à défaut, /favicon.ico ; image trop lourde ou page HTML refusée", async () => {
    expect(await chercherFavicon("https://site.fr", { page: page("<html></html>"), image: fichiers({ "https://www.site.fr/favicon.ico": { octets: ICO } }) }))
      .toMatchObject({ ok: true, type: "image/x-icon" });
    expect(await chercherFavicon("https://site.fr", { page: page("<html></html>"), image: fichiers({ "https://www.site.fr/favicon.ico": { octets: PNG, tronque: true } }) }))
      .toEqual({ ok: false, erreur: "Aucun favicon trouvé sur ce site." });
    expect(await chercherFavicon("https://site.fr", { page: page("<html></html>"), image: fichiers({ "https://www.site.fr/favicon.ico": { octets: HTML } }) }))
      .toEqual({ ok: false, erreur: "Aucun favicon trouvé sur ce site." });
  });

  it("site injoignable : essaie quand même /favicon.ico, sinon le dit", async () => {
    const injoignable: Lecteur = async (a) => ({ ok: false, erreur: "pas de réponse en 15 secondes", duree: 15000, urlFinale: a, redirections: [] });
    expect(await chercherFavicon("https://site.fr", { page: injoignable, image: fichiers({}) })).toEqual({ ok: false, erreur: "Site injoignable (pas de réponse en 15 secondes)." });
    expect(await chercherFavicon("https://site.fr", { page: injoignable, image: fichiers({ "https://site.fr/favicon.ico": { octets: ICO } }) })).toMatchObject({ ok: true, type: "image/x-icon" });
  });
});
