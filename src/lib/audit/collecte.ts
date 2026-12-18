import { parse, type HTMLElement } from "node-html-parser";
import { memeSite, normaliser } from "@/lib/seo/html";

/**
 * Rapport complet de l'audit SEO (demande de Hugo du 17/12/2026) : ce que l'on relève dans chaque page lue.
 * Uniquement ce qui figure réellement dans le code de la page : rien n'est supposé.
 */

export type LienPage = { href: string; texte: string; interne: boolean };
export type ImagePage = { src: string; alt: string | null; differee: boolean };
export type Traceur = { nom: string; bloque: boolean };
/** Lien « tel: » ou « mailto: » : adresse du lien telle qu'écrite, et texte affiché. */
export type LienContact = { type: "tel" | "mailto"; href: string; texte: string };

export type PageCollectee = {
  url: string;
  titre: string | null;
  description: string | null;
  ogImage: string | null;
  langue: string | null;
  titres: { niveau: number; texte: string }[];
  /** Texte visible, un bloc par ligne. */
  texte: string;
  mots: number;
  liens: LienPage[];
  contacts: LienContact[];
  images: ImagePage[];
  /** Types schema.org déclarés en JSON-LD (Organization, Restaurant…). */
  donneesStructurees: string[];
  traceurs: Traceur[];
  /** Outil de consentement aux cookies repéré (Complianz, CookieYes…), ou null. */
  consentement: string | null;
  ressourcesExternes: string[];
  telephones: string[];
  emails: string[];
  adresses: string[];
  pdfs: string[];
};

export const TEXTE_MAX = 12_000;
const LIENS_MAX = 150;
const IMAGES_MAX = 80;

const nettoyer = (t: string | null | undefined) => (t ?? "").replace(/\s+/g, " ").trim();

/** Outils de mesure d'audience ou de publicité qui déposent des cookies (consentement obligatoire). */
const TRACEURS: { nom: string; motif: RegExp }[] = [
  { nom: "Google Analytics / gtag", motif: /googletagmanager\.com\/gtag\/js|google-analytics\.com\/(analytics|ga)\.js|gtag\(\s*['"]config['"]/i },
  { nom: "Google Tag Manager", motif: /googletagmanager\.com\/gtm\.js|\bGTM-[A-Z0-9]{4,}/ },
  { nom: "Pixel Meta (Facebook)", motif: /connect\.facebook\.net\/[^"']*fbevents\.js|fbq\(\s*['"]init/i },
  { nom: "Hotjar", motif: /static\.hotjar\.com|hotjar\.com\/c\/hotjar/i },
  { nom: "Microsoft Clarity", motif: /clarity\.ms\/tag/i },
  { nom: "TikTok Pixel", motif: /analytics\.tiktok\.com/i },
  { nom: "LinkedIn Insight", motif: /snap\.licdn\.com/i },
];

const CONSENTEMENTS: { nom: string; motif: RegExp }[] = [
  { nom: "Complianz", motif: /complianz|cmplz/i },
  { nom: "CookieYes", motif: /cookieyes|cky-consent/i },
  { nom: "Axeptio", motif: /axeptio/i },
  { nom: "tarteaucitron", motif: /tarteaucitron/i },
  { nom: "Didomi", motif: /didomi/i },
  { nom: "Cookiebot", motif: /cookiebot/i },
  { nom: "Borlabs Cookie", motif: /borlabs-cookie|BorlabsCookie/i },
  { nom: "GDPR Cookie Compliance", motif: /moove_gdpr|gdpr-cookie-compliance/i },
  { nom: "Cookie Notice", motif: /cookie-notice|cn-cookie/i },
  { nom: "Real Cookie Banner", motif: /real-cookie-banner/i },
  { nom: "iubenda", motif: /iubenda/i },
  { nom: "OneTrust", motif: /onetrust|optanon/i },
  { nom: "Klaro / Orejime", motif: /klaro|orejime/i },
];

const RESSOURCES_EXTERNES: { nom: string; motif: RegExp }[] = [
  { nom: "Polices Google (fonts.googleapis.com)", motif: /fonts\.googleapis\.com|fonts\.gstatic\.com/i },
  { nom: "Font Awesome (CDN externe)", motif: /(maxcdn|stackpath)\.bootstrapcdn\.com\/font-awesome|use\.fontawesome\.com|kit\.fontawesome\.com|cdnjs\.cloudflare\.com\/ajax\/libs\/font-awesome/i },
  { nom: "Adobe Fonts (Typekit)", motif: /use\.typekit\.net/i },
];

/** Script bloqué jusqu'au consentement : type non exécutable ou marqué par l'outil de consentement. */
function scriptBloque(s: HTMLElement): boolean {
  const type = (s.getAttribute("type") ?? "").toLowerCase().trim();
  if (type && !/javascript|module|^$/.test(type)) return true;
  return Object.keys(s.attributes).some((a) => /^data-(cmplz|cookie|category|service|consent|cookieconsent|borlabs|cky|blocked|type)/i.test(a));
}

export const RE_TELEPHONE = /(?:\+33\s?\(?0?\)?\s?|\b0)[1-9](?:[\s.-]?\d{2}){4}\b/g;
export const RE_EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
const RE_ADRESSE =
  /\b\d{1,4}(?:\s?(?:bis|ter))?,?\s+(?:rue|avenue|av\.|boulevard|bd|place|chemin|route|allée|impasse|quai|cours|faubourg|square|zone|za|zi|lieu-dit|parc|rond-point)\b[^\n]{2,70}?\b\d{5}\s+[A-ZÀ-Ý][\p{L}'’ -]{1,40}/giu;

/** Numéro de téléphone ramené à « 0X XX XX XX XX ». */
export function telephoneNormalise(t: string): string {
  let n = t.replace(/[^\d+]/g, "");
  if (n.startsWith("+330")) n = `0${n.slice(4)}`;
  else if (n.startsWith("+33")) n = `0${n.slice(3)}`;
  return n.length === 10 ? n.replace(/(\d{2})(?=\d)/g, "$1 ") : t;
}

const uniques = <T>(l: T[]) => [...new Set(l)];

export function collecterPage(html: string, url: string): PageCollectee {
  const racine = parse(html, { comment: false, blockTextElements: { script: true, style: false, noscript: false, pre: true } });
  const meta = (attribut: "name" | "property", nom: string) =>
    racine.querySelectorAll("meta").find((m) => (m.getAttribute(attribut) ?? "").toLowerCase() === nom)?.getAttribute("content") ?? null;
  const baseHref = racine.querySelector("base")?.getAttribute("href");
  const base = (baseHref && normaliser(baseHref, url)) || url;

  // Scripts : traceurs (bloqués ou non), données structurées.
  const traceurs = new Map<string, boolean>();
  const donneesStructurees = new Set<string>();
  for (const s of racine.querySelectorAll("script")) {
    const contenu = `${s.getAttribute("src") ?? ""} ${s.getAttribute("data-cmplz-src") ?? ""} ${s.textContent}`;
    if ((s.getAttribute("type") ?? "").toLowerCase() === "application/ld+json") {
      for (const m of s.textContent.matchAll(/"@type"\s*:\s*(\[[^\]]*\]|"[^"]+")/g))
        for (const t of m[1].matchAll(/"([^"]+)"/g)) donneesStructurees.add(t[1]);
      continue;
    }
    for (const t of TRACEURS)
      if (t.motif.test(contenu)) traceurs.set(t.nom, (traceurs.get(t.nom) ?? true) && scriptBloque(s));
  }
  const consentement = CONSENTEMENTS.find((c) => c.motif.test(html))?.nom ?? null;
  const ressourcesExternes = RESSOURCES_EXTERNES.filter((r) => r.motif.test(html)).map((r) => r.nom);

  // Liens, images, PDF.
  const liens: LienPage[] = [];
  const contacts: LienContact[] = [];
  const pdfs = new Set<string>();
  const emails = new Set<string>();
  const telephones = new Set<string>();
  for (const a of racine.querySelectorAll("a[href]")) {
    const href = (a.getAttribute("href") ?? "").trim();
    const texteLien = nettoyer(a.textContent || a.getAttribute("aria-label") || a.getAttribute("title")).slice(0, 120);
    if (/^mailto:/i.test(href)) {
      let adresseMail = href.slice(7).split("?")[0];
      try {
        adresseMail = decodeURIComponent(adresseMail);
      } catch {
        /* adresse laissée telle quelle */
      }
      emails.add(adresseMail.trim());
      if (contacts.length < 40) contacts.push({ type: "mailto", href: adresseMail.trim().slice(0, 200), texte: texteLien });
    }
    if (/^tel:/i.test(href)) {
      telephones.add(telephoneNormalise(href.slice(4)));
      if (contacts.length < 40) contacts.push({ type: "tel", href: href.slice(4).trim().slice(0, 60), texte: texteLien });
    }
    const cible = normaliser(href, base);
    if (!cible) continue;
    if (/\.pdf(\?|$)/i.test(cible)) pdfs.add(cible);
    if (liens.length < LIENS_MAX)
      liens.push({ href: cible, texte: texteLien, interne: memeSite(cible, url) });
  }
  const images = racine.querySelectorAll("img").slice(0, IMAGES_MAX).flatMap((i) => {
    const src = i.getAttribute("src")?.startsWith("data:") ? (i.getAttribute("data-src") ?? i.getAttribute("data-lazy-src") ?? "") : (i.getAttribute("src") ?? i.getAttribute("data-src") ?? "");
    const adresse = src ? normaliser(src, base) : null;
    if (!adresse) return [];
    return [{ src: adresse, alt: i.hasAttribute("alt") ? nettoyer(i.getAttribute("alt")) : null, differee: (i.getAttribute("loading") ?? "").toLowerCase() === "lazy" || i.hasAttribute("data-src") || i.hasAttribute("data-lazy-src") }];
  });

  const titres = racine.querySelectorAll("h1, h2, h3, h4, h5, h6").slice(0, 80).map((h) => ({ niveau: Number(h.tagName.slice(1)), texte: nettoyer(h.textContent).slice(0, 200) || "(titre vide)" }));

  // Texte visible, un bloc par ligne.
  const corps = racine.querySelector("body") ?? racine;
  for (const n of corps.querySelectorAll("script, style, noscript, template, svg, iframe")) n.remove();
  const texteComplet = corps.structuredText.split("\n").map((l) => nettoyer(l)).filter(Boolean).join("\n");
  const texte = texteComplet.slice(0, TEXTE_MAX);
  const mots = texteComplet.split(/\s+/).filter((m) => /[\p{L}\p{N}]/u.test(m)).length;

  for (const m of texteComplet.matchAll(RE_TELEPHONE)) telephones.add(telephoneNormalise(m[0]));
  for (const m of texteComplet.matchAll(RE_EMAIL)) emails.add(m[0]);
  const adresses = uniques([...texteComplet.matchAll(RE_ADRESSE)].map((m) => nettoyer(m[0]))).slice(0, 10);

  return {
    url,
    titre: nettoyer(racine.querySelector("title")?.textContent) || null,
    description: nettoyer(meta("name", "description")) || null,
    ogImage: meta("property", "og:image"),
    langue: racine.querySelector("html")?.getAttribute("lang") ?? null,
    titres,
    texte,
    mots,
    liens,
    contacts,
    images,
    donneesStructurees: [...donneesStructurees],
    traceurs: [...traceurs].map(([nom, bloque]) => ({ nom, bloque })),
    consentement,
    ressourcesExternes,
    telephones: [...telephones].filter((t) => /^0\d( \d{2}){4}$/.test(t)).slice(0, 10),
    emails: [...emails].map((e) => e.toLowerCase()).filter((e, i, l) => l.indexOf(e) === i).slice(0, 10),
    adresses,
    pdfs: [...pdfs].slice(0, 30),
  };
}
