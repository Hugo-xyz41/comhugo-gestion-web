import { detecterConstructeur, type Constructeur } from "./astuces";
import { createHash } from "node:crypto";
import { parse } from "node-html-parser";

/** Ce que l'audit relève dans le code HTML d'une page. */
export type AnalysePage = {
  titre: string | null;
  description: string | null;
  h1: number;
  /** Niveaux des titres dans l'ordre de la page (1 pour H1…). */
  titres: number[];
  mots: number;
  images: number;
  imagesSansAlt: number;
  liensInternes: string[];
  liensExternes: string[];
  canonical: string | null;
  robots: string | null;
  viewport: boolean;
  /** Empreinte du texte visible, pour repérer les contenus identiques. */
  empreinte: string | null;
  /** Constructeur de pages repéré dans le code (Divi, Elementor). */
  constructeur: Constructeur | null;
  /** Titres H1 à H6 avec leur texte, dans l'ordre de la page (60 au plus). */
  titresTextes: { niveau: number; texte: string }[];
  /** Premier paragraphe de texte suffisamment long (base des suggestions de description). */
  paragraphe: string | null;
  /** Fichiers des images sans attribut ALT (20 au plus). */
  imagesSansAltSources: string[];
};

const nettoyer = (t: string | undefined | null) => {
  const v = (t ?? "").replace(/\s+/g, " ").trim();
  return v === "" ? null : v;
};

/** Adresse sans fragment (#…) ; null si ce n'est pas une page web. */
export function normaliser(href: string, base: string): string | null {
  try {
    const u = new URL(href, base);
    if (u.protocol !== "http:" && u.protocol !== "https:") return null;
    u.hash = "";
    return u.href;
  } catch {
    return null;
  }
}

/** Même site : même nom d'hôte, avec ou sans « www. ». */
export function memeSite(a: string, b: string): boolean {
  const hote = (u: string) => new URL(u).hostname.toLowerCase().replace(/^www\./, "");
  try {
    return hote(a) === hote(b);
  } catch {
    return false;
  }
}

export function analyserHtml(html: string, adresse: string): AnalysePage {
  const constructeur = detecterConstructeur(html);
  const racine = parse(html, { comment: false, blockTextElements: { script: false, style: false, noscript: false, pre: true } });
  const meta = (nom: string) =>
    racine.querySelectorAll("meta").find((m) => (m.getAttribute("name") ?? "").toLowerCase() === nom)?.getAttribute("content") ?? null;
  const baseHref = racine.querySelector("base")?.getAttribute("href");
  const base = (baseHref && normaliser(baseHref, adresse)) || adresse;

  const internes = new Set<string>();
  const externes = new Set<string>();
  for (const a of racine.querySelectorAll("a[href]")) {
    const cible = normaliser(a.getAttribute("href") ?? "", base);
    if (cible) (memeSite(cible, adresse) ? internes : externes).add(cible);
  }
  internes.delete(adresse);

  const images = racine.querySelectorAll("img");
  const sansAlt = images.filter((i) => !i.hasAttribute("alt"));
  const imagesSansAlt = sansAlt.length;
  const imagesSansAltSources = [...new Set(sansAlt.map((i) => {
    const src = i.getAttribute("src") ?? i.getAttribute("data-src") ?? i.getAttribute("data-lazy-src") ?? "";
    return (src.startsWith("data:") ? "" : normaliser(src, base)) || "(image sans adresse)";
  }))].slice(0, 20);
  const noeudsTitres = racine.querySelectorAll("h1, h2, h3, h4, h5, h6");
  const titres = noeudsTitres.map((h) => Number(h.tagName.slice(1)));
  const titresTextes = noeudsTitres.slice(0, 60).map((h) => ({ niveau: Number(h.tagName.slice(1)), texte: (nettoyer(h.textContent) ?? "(titre vide)").slice(0, 150) }));
  const corps = racine.querySelector("body") ?? racine;
  for (const n of corps.querySelectorAll("script, style, noscript, template, svg")) n.remove();
  const texte = nettoyer(corps.textContent) ?? "";
  const paragraphe = corps.querySelectorAll("p").map((p) => nettoyer(p.textContent) ?? "").find((t) => t.length >= 60)?.slice(0, 400) ?? null;
  const mots = texte === "" ? 0 : texte.split(" ").filter((m) => /[\p{L}\p{N}]/u.test(m)).length;
  const canonical = racine.querySelectorAll("link").find((l) => (l.getAttribute("rel") ?? "").toLowerCase().split(/\s+/).includes("canonical"));

  return {
    titre: nettoyer(racine.querySelector("title")?.textContent),
    description: nettoyer(meta("description")),
    h1: titres.filter((n) => n === 1).length,
    titres,
    mots,
    images: images.length,
    imagesSansAlt,
    liensInternes: [...internes],
    liensExternes: [...externes],
    canonical: canonical ? normaliser(canonical.getAttribute("href") ?? "", base) : null,
    robots: nettoyer(meta("robots")),
    viewport: meta("viewport") !== null,
    empreinte: mots >= 50 ? createHash("sha256").update(texte.toLowerCase()).digest("hex") : null,
    constructeur,
    titresTextes,
    paragraphe,
    imagesSansAltSources,
  };
}

/** Adresses <loc> d'un sitemap XML (pages ou sous-sitemaps). */
export function lireSitemap(xml: string): { pages: string[]; sitemaps: string[] } {
  const locs = (bloc: string) => [...bloc.matchAll(/<loc>\s*(?:<!\[CDATA\[)?\s*([^<\]\s]+)\s*(?:\]\]>)?\s*<\/loc>/gi)].map((m) => m[1].replace(/&amp;/g, "&"));
  if (/<sitemapindex[\s>]/i.test(xml)) return { pages: [], sitemaps: locs(xml) };
  return { pages: locs(xml), sitemaps: [] };
}
