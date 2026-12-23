import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { analyserHtml, lireSitemap, memeSite, normaliser, type AnalysePage } from "./html";
import { AGENT_ROBOT, cheminAutorise, lireRobots, type Robots } from "./robots";
import { dansPerimetre, type PerimetreSite } from "@/lib/sites/perimetre";

/**
 * Robot d'audit : lit un site comme un moteur de recherche, poliment.
 * - respecte robots.txt (pages interdites jamais lues, Crawl-delay appliqué) ;
 * - une requête à la fois, au plus une par seconde, nombre de pages limité ;
 * - ne lit que le site audité (et vérifie quelques liens externes) ; refuse les adresses du réseau interne ;
 * - ne contourne aucune protection : une page refusée (403, 429, captcha…) est notée telle quelle.
 */

export type Reponse =
  | { ok: true; adresse: string; statut: number; redirection: string | null; type: string; corps: string | null; octets: number; duree: number; robotsTag: string | null }
  | { ok: false; adresse: string; erreur: string; duree: number };

export type OutilsAudit = {
  lire: (adresse: string, options?: { corps?: boolean; tete?: boolean }) => Promise<Reponse>;
  attendre: (ms: number) => Promise<void>;
};

const DELAI_REPONSE_MS = 15_000;
const POIDS_MAX = 3_000_000;
export const PAUSE_MIN_MS = 1_000;
const PAUSE_MAX_MS = 10_000;
const LIENS_EXTERNES_VERIFIES = 15;
const SITEMAP_MAX_PAGES = 500;

// ── Lecture réelle ───────────────────────────────────────────────────────────

/** Adresse IP du réseau interne (le robot ne doit jamais interroger le serveur lui-même ou son voisinage). */
export function ipInterne(ip: string): boolean {
  if (isIP(ip) === 6) {
    const v = ip.toLowerCase();
    if (v === "::1" || v === "::" || v.startsWith("fe80") || v.startsWith("fc") || v.startsWith("fd")) return true;
    const mappee = v.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
    return mappee ? ipInterne(mappee[1]) : false;
  }
  const [a, b] = ip.split(".").map(Number);
  return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224;
}

const hotesVerifies = new Map<string, boolean>();
async function hotePublic(hote: string): Promise<boolean> {
  if (hotesVerifies.has(hote)) return hotesVerifies.get(hote)!;
  let publicOk = false;
  try {
    const adresses = isIP(hote) ? [{ address: hote }] : await lookup(hote, { all: true });
    publicOk = adresses.length > 0 && adresses.every((a) => !ipInterne(a.address));
  } catch {
    publicOk = false;
  }
  if (hotesVerifies.size > 500) hotesVerifies.clear();
  hotesVerifies.set(hote, publicOk);
  return publicOk;
}

async function lireReel(adresse: string, options: { corps?: boolean; tete?: boolean } = {}): Promise<Reponse> {
  const debut = performance.now();
  const duree = () => Math.round(performance.now() - debut);
  let url: URL;
  try {
    url = new URL(adresse);
  } catch {
    return { ok: false, adresse, erreur: "adresse invalide", duree: 0 };
  }
  if (!(await hotePublic(url.hostname))) return { ok: false, adresse, erreur: "adresse introuvable ou interne", duree: duree() };
  try {
    const reponse = await fetch(url, {
      method: options.tete ? "HEAD" : "GET",
      redirect: "manual",
      signal: AbortSignal.timeout(DELAI_REPONSE_MS),
      headers: { "User-Agent": AGENT_ROBOT, Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,text/plain;q=0.8,*/*;q=0.5", "Accept-Language": "fr-FR,fr;q=0.9" },
    });
    const enTetes = duree();
    const emplacement = reponse.headers.get("location");
    const type = (reponse.headers.get("content-type") ?? "").toLowerCase();
    let corps: string | null = null;
    let octets = Number(reponse.headers.get("content-length")) || 0;
    if (options.corps && !options.tete && reponse.status < 300 && reponse.body) {
      const lecteur = reponse.body.getReader();
      const morceaux: Uint8Array[] = [];
      let total = 0;
      for (;;) {
        const { done, value } = await lecteur.read();
        if (done) break;
        total += value.byteLength;
        if (total > POIDS_MAX) {
          await lecteur.cancel();
          break;
        }
        morceaux.push(value);
      }
      octets = total;
      corps = Buffer.concat(morceaux).toString("utf8");
    } else {
      await reponse.body?.cancel().catch(() => undefined);
    }
    return {
      ok: true,
      adresse,
      statut: reponse.status,
      redirection: emplacement ? normaliser(emplacement, adresse) : null,
      type,
      corps,
      octets,
      duree: enTetes,
      robotsTag: reponse.headers.get("x-robots-tag"),
    };
  } catch (erreur) {
    const e = erreur as { name?: string; cause?: { code?: string } };
    const raison =
      e.name === "TimeoutError" ? "pas de réponse en 15 secondes" : e.cause?.code === "ENOTFOUND" ? "adresse introuvable" : e.cause?.code ? `connexion impossible (${e.cause.code})` : "connexion impossible";
    return { ok: false, adresse, erreur: raison, duree: duree() };
  }
}

export const OUTILS_AUDIT_REELS: OutilsAudit = {
  lire: lireReel,
  attendre: (ms) => new Promise((r) => setTimeout(r, ms)),
};

// ── Exploration ──────────────────────────────────────────────────────────────

export type PageLue = {
  adresse: string;
  statut: number | null;
  redirection: string | null;
  duree: number;
  octets: number;
  html: boolean;
  analyse: AnalysePage | null;
  robotsTag: string | null;
  erreur: string | null;
};

export type Exploration = {
  depart: string;
  robots: { statut: "present" | "absent" | "non_verifie"; bloqueTout: boolean; sitemaps: number };
  sitemap: { adresse: string | null; pages: number; verifie: boolean };
  /** La version http:// renvoie-t-elle vers https:// ? null : non vérifiable. */
  httpVersHttps: boolean | null;
  pages: PageLue[];
  /** Adresses du site trouvées dans le sitemap. */
  dansSitemap: Set<string>;
  /** Liens internes : cible → pages qui y mènent. */
  liens: Map<string, Set<string>>;
  /** Pages interdites par robots.txt (non lues). */
  interdites: string[];
  /** Pages trouvées mais non lues (limite atteinte). */
  nonLues: number;
  externes: { adresse: string; statut: number | null; erreur: string | null; sources: string[] }[];
};

const chemin = (u: string) => {
  const url = new URL(u);
  return url.pathname + url.search;
};

/**
 * `surPage` : reçoit le code de chaque page HTML lue (audit approfondi), sans changer l'exploration.
 * `perimetre` : site d'un réseau multisite ; les pages des autres sites du même domaine ne sont pas lues.
 */
export async function explorer(adresseSite: string, outils: OutilsAudit, limite: number, surPage?: (adresse: string, html: string) => void, perimetre: PerimetreSite | null = null): Promise<Exploration> {
  // « https://exemple.fr » et « https://exemple.fr/ » désignent la même page d'accueil.
  const depart = new URL(adresseSite).href;
  const origine = new URL(depart).origin;
  const auSite = (adresse: string) => memeSite(adresse, depart) && (!perimetre || dansPerimetre(adresse, perimetre));
  let premiere = true;
  let pause = PAUSE_MIN_MS;
  const lire = async (adresse: string, options?: { corps?: boolean; tete?: boolean }) => {
    if (!premiere) await outils.attendre(pause);
    premiere = false;
    return outils.lire(adresse, options);
  };

  // robots.txt
  let robots: Robots = { regles: [], sitemaps: [], delai: null };
  const r = await lire(`${origine}/robots.txt`, { corps: true });
  const statutRobots: Exploration["robots"]["statut"] = !r.ok ? "non_verifie" : r.statut === 200 && !r.type.includes("html") ? "present" : r.statut >= 400 && r.statut < 500 ? "absent" : "non_verifie";
  if (r.ok && statutRobots === "present" && r.corps) robots = lireRobots(r.corps, origine);
  if (robots.delai) pause = Math.min(Math.max(robots.delai * 1000, PAUSE_MIN_MS), PAUSE_MAX_MS);
  const autorise = (u: string) => cheminAutorise(robots, chemin(u));

  // http → https
  let httpVersHttps: boolean | null = null;
  if (depart.startsWith("https://")) {
    const h = await lire(depart.replace(/^https:/, "http:"), { tete: true });
    if (h.ok) httpVersHttps = h.statut >= 300 && h.statut < 400 && (h.redirection ?? "").startsWith("https://");
  }

  // Sitemap : déclaré dans robots.txt, sinon les adresses habituelles (WordPress compris).
  const dansSitemap = new Set<string>();
  let sitemapTrouve: string | null = null;
  let sitemapVerifie = true;
  const habituels = (racine: string) => [`${racine}/sitemap.xml`, `${racine}/sitemap_index.xml`, `${racine}/wp-sitemap.xml`];
  // Site d'un multisite en sous-dossier : son sitemap est dans son dossier, celui de la racine est celui du site principal.
  const sousDossier = perimetre?.membre && new URL(depart).pathname !== "/" ? `${origine}${new URL(depart).pathname.replace(/\/+$/, "")}` : null;
  const declares = sousDossier ? robots.sitemaps.filter(auSite) : robots.sitemaps;
  const candidats = declares.length ? declares.slice(0, 3) : habituels(sousDossier ?? origine);
  for (const candidat of candidats) {
    if (!memeSite(candidat, depart)) continue;
    const s = await lire(candidat, { corps: true });
    if (!s.ok) {
      sitemapVerifie = false;
      continue;
    }
    if (s.statut !== 200 || !s.corps || !/<(urlset|sitemapindex)[\s>]/i.test(s.corps)) continue;
    sitemapTrouve = candidat;
    const contenu = lireSitemap(s.corps);
    contenu.pages.forEach((p) => dansSitemap.add(p));
    for (const sous of contenu.sitemaps.slice(0, 5)) {
      if (!memeSite(sous, depart) || dansSitemap.size >= SITEMAP_MAX_PAGES) continue;
      const ss = await lire(sous, { corps: true });
      if (ss.ok && ss.statut === 200 && ss.corps) lireSitemap(ss.corps).pages.forEach((p) => dansSitemap.add(p));
    }
    break;
  }
  const pagesSitemap = [...dansSitemap].map((p) => normaliser(p, depart)).filter((p): p is string => !!p && auSite(p));

  // Pages : l'accueil, puis les liens trouvés (au fil de la lecture), puis le sitemap.
  const pages: PageLue[] = [];
  const vues = new Set<string>();
  const interdites: string[] = [];
  const liens = new Map<string, Set<string>>();
  const aLire: string[] = [depart];
  const ajouterLien = (cible: string, source: string) => {
    if (!liens.has(cible)) liens.set(cible, new Set());
    liens.get(cible)!.add(source);
  };
  const reserve = [...pagesSitemap];
  while (pages.length < limite && (aLire.length || reserve.length)) {
    const adresse = aLire.shift() ?? reserve.shift()!;
    if (vues.has(adresse)) continue;
    vues.add(adresse);
    if (!autorise(adresse)) {
      interdites.push(adresse);
      continue;
    }
    const p = await lire(adresse, { corps: true });
    if (!p.ok) {
      pages.push({ adresse, statut: null, redirection: null, duree: p.duree, octets: 0, html: false, analyse: null, robotsTag: null, erreur: p.erreur });
      continue;
    }
    const html = p.type.includes("text/html") || p.type.includes("xhtml");
    const analyse = html && p.statut === 200 && p.corps ? analyserHtml(p.corps, adresse) : null;
    if (analyse && surPage) surPage(adresse, p.corps!);
    pages.push({ adresse, statut: p.statut, redirection: p.redirection, duree: p.duree, octets: p.octets, html, analyse, robotsTag: p.robotsTag, erreur: null });
    if (p.redirection && auSite(p.redirection)) aLire.unshift(p.redirection);
    for (const cible of analyse?.liensInternes ?? []) {
      ajouterLien(cible, adresse);
      if (!vues.has(cible) && auSite(cible)) aLire.push(cible);
    }
  }
  const nonLues = new Set([...aLire, ...reserve].filter((a) => !vues.has(a))).size;

  // Quelques liens externes : vérifiés avec une requête légère, un par un.
  const sourcesExternes = new Map<string, Set<string>>();
  for (const p of pages)
    for (const e of p.analyse?.liensExternes ?? []) {
      if (!sourcesExternes.has(e)) sourcesExternes.set(e, new Set());
      sourcesExternes.get(e)!.add(p.adresse);
    }
  const externes: Exploration["externes"] = [];
  for (const [adresse, sources] of [...sourcesExternes].slice(0, LIENS_EXTERNES_VERIFIES)) {
    await outils.attendre(300);
    let e = await outils.lire(adresse, { tete: true });
    if (e.ok && (e.statut === 405 || e.statut === 501)) e = await outils.lire(adresse);
    externes.push({ adresse, statut: e.ok ? e.statut : null, erreur: e.ok ? null : e.erreur, sources: [...sources] });
  }

  return {
    depart,
    robots: { statut: statutRobots, bloqueTout: !cheminAutorise(robots, "/"), sitemaps: robots.sitemaps.length },
    sitemap: { adresse: sitemapTrouve, pages: perimetre ? pagesSitemap.length : dansSitemap.size, verifie: sitemapTrouve !== null || sitemapVerifie },
    httpVersHttps,
    pages,
    dansSitemap: new Set(pagesSitemap),
    liens,
    interdites,
    nonLues,
    externes,
  };
}
