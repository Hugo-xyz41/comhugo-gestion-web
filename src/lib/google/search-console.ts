import { APPEL_REEL, erreurGoogle, jetonAcces, PORTEE_SEARCH_CONSOLE, type Appel, type CompteService } from "./compte-service";
import { dansPerimetre, filtresPages, type FiltrePages, type PerimetreSite } from "@/lib/sites/perimetre";

/**
 * Google Search Console (API « webmasters v3 », lecture seule) : propriétés accessibles, statistiques de recherche, sitemaps.
 * Les fonctions de calcul (choix de la propriété, périodes, synthèse des sitemaps) sont pures et testées sans réseau.
 */

const API = "https://www.googleapis.com/webmasters/v3";

export type Propriete = { adresse: string; droit: string };

// ── Choix de la propriété d'un site ─────────────────────────────────────────

const sansWww = (h: string) => h.toLowerCase().replace(/^www\./, "");

/**
 * Propriété Search Console correspondant à l'adresse d'un site :
 * d'abord une propriété « préfixe d'URL » de même origine (avec ou sans www), sinon une propriété « domaine » (sc-domain:).
 * Les propriétés où le compte n'a aucun droit réel (« siteUnverifiedUser ») sont ignorées.
 */
export function choisirPropriete(adresseSite: string, proprietes: Propriete[]): Propriete | null {
  let url: URL;
  try {
    url = new URL(adresseSite);
  } catch {
    return null;
  }
  const hote = sansWww(url.hostname);
  const utilisables = proprietes.filter((p) => p.droit !== "siteUnverifiedUser");
  const prefixes = utilisables
    .filter((p) => !p.adresse.startsWith("sc-domain:"))
    .filter((p) => {
      try {
        const u = new URL(p.adresse);
        return sansWww(u.hostname) === hote && (u.pathname === "/" || url.pathname.startsWith(u.pathname));
      } catch {
        return false;
      }
    })
    .sort((a, b) => {
      // Même protocole et même hôte exact d'abord, puis chemin le plus long.
      const score = (p: Propriete) => {
        const u = new URL(p.adresse);
        return (u.protocol === url.protocol ? 2 : 0) + (u.hostname.toLowerCase() === url.hostname.toLowerCase() ? 1 : 0) + u.pathname.length / 1000;
      };
      return score(b) - score(a);
    });
  if (prefixes.length) return prefixes[0];
  const domaines = utilisables
    .filter((p) => p.adresse.startsWith("sc-domain:"))
    .filter((p) => {
      const d = p.adresse.slice("sc-domain:".length).toLowerCase();
      return url.hostname.toLowerCase() === d || url.hostname.toLowerCase().endsWith(`.${d}`);
    })
    .sort((a, b) => b.adresse.length - a.adresse.length);
  return domaines[0] ?? null;
}

// ── Périodes ────────────────────────────────────────────────────────────────

const decaler = (iso: string, jours: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + jours * 86_400_000).toISOString().slice(0, 10);

/** Google publie les chiffres avec 2 à 3 jours de retard : la période s'arrête 3 jours avant aujourd'hui. 28 jours, puis les 28 précédents. */
export function periodes(aujourdhui: string): { actuelle: { debut: string; fin: string }; precedente: { debut: string; fin: string } } {
  const fin = decaler(aujourdhui, -3);
  const debut = decaler(fin, -27);
  return { actuelle: { debut, fin }, precedente: { debut: decaler(debut, -28), fin: decaler(debut, -1) } };
}

// ── Statistiques et sitemaps ────────────────────────────────────────────────

export type Totaux = { clics: number; impressions: number; ctr: number | null; position: number | null };
export type LigneRecherche = { cle: string; clics: number; impressions: number; ctr: number | null; position: number | null };

export type Sitemap = {
  adresse: string;
  envoyeLe: string | null;
  luLe: string | null;
  enAttente: boolean;
  index: boolean;
  erreurs: number;
  avertissements: number;
  urlsEnvoyees: number | null;
};

export type AlerteSitemap = { niveau: "attention" | "info"; message: string };

/** Alertes tirées des sitemaps déclarés : aucun sitemap, erreurs, avertissements, jamais lu par Google. */
export function alertesSitemaps(sitemaps: Sitemap[]): AlerteSitemap[] {
  if (!sitemaps.length) return [{ niveau: "attention", message: "Aucun sitemap déclaré dans la Search Console : ajoutez-y l'adresse du sitemap (souvent /sitemap_index.xml ou /wp-sitemap.xml)." }];
  const alertes: AlerteSitemap[] = [];
  for (const s of sitemaps) {
    if (s.erreurs > 0) alertes.push({ niveau: "attention", message: `Sitemap ${s.adresse} : ${s.erreurs} erreur${s.erreurs > 1 ? "s" : ""} signalée${s.erreurs > 1 ? "s" : ""} par Google.` });
    else if (s.avertissements > 0) alertes.push({ niveau: "info", message: `Sitemap ${s.adresse} : ${s.avertissements} avertissement${s.avertissements > 1 ? "s" : ""} de Google.` });
    if (!s.luLe && !s.enAttente) alertes.push({ niveau: "info", message: `Sitemap ${s.adresse} : jamais lu par Google.` });
  }
  return alertes;
}

const nombre = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : typeof v === "string" && v !== "" && Number.isFinite(Number(v)) ? Number(v) : null);

function versLigne(l: unknown): LigneRecherche {
  const o = (l ?? {}) as Record<string, unknown>;
  const cles = Array.isArray(o.keys) ? (o.keys as unknown[]) : [];
  return { cle: String(cles[0] ?? ""), clics: nombre(o.clicks) ?? 0, impressions: nombre(o.impressions) ?? 0, ctr: nombre(o.ctr), position: nombre(o.position) };
}

export function versSitemaps(corps: unknown): Sitemap[] {
  const liste = Array.isArray((corps as { sitemap?: unknown })?.sitemap) ? ((corps as { sitemap: unknown[] }).sitemap) : [];
  return liste.map((x) => {
    const o = (x ?? {}) as Record<string, unknown>;
    const contenus = Array.isArray(o.contents) ? (o.contents as Record<string, unknown>[]) : [];
    const envoyees = contenus.reduce<number | null>((n, c) => (nombre(c.submitted) === null ? n : (n ?? 0) + nombre(c.submitted)!), null);
    const jour = (v: unknown) => (typeof v === "string" && v ? v.slice(0, 10) : null);
    return {
      adresse: String(o.path ?? ""),
      envoyeLe: jour(o.lastSubmitted),
      luLe: jour(o.lastDownloaded),
      enAttente: o.isPending === true,
      index: o.isSitemapsIndex === true,
      erreurs: nombre(o.errors) ?? 0,
      avertissements: nombre(o.warnings) ?? 0,
      urlsEnvoyees: envoyees,
    };
  });
}

export type DonneesSearchConsole = {
  propriete: string;
  periode: { debut: string; fin: string };
  precedente: { debut: string; fin: string };
  totaux: Totaux;
  totauxPrecedents: Totaux;
  requetes: LigneRecherche[];
  pages: LigneRecherche[];
  sitemaps: Sitemap[];
};

/** Client de l'API, avec jeton du compte de service. `appel` est remplaçable pour les essais. */
export class SearchConsole {
  constructor(private compte: CompteService, private appel: Appel = APPEL_REEL) {}

  private async demander(chemin: string, corps?: unknown): Promise<{ ok: true; corps: unknown } | { ok: false; erreur: string }> {
    const j = await jetonAcces(this.compte, PORTEE_SEARCH_CONSOLE, this.appel);
    if (!j.ok) return j;
    let r: Awaited<ReturnType<Appel>>;
    try {
      r = await this.appel(`${API}${chemin}`, {
        method: corps === undefined ? "GET" : "POST",
        headers: { Authorization: `Bearer ${j.jeton}`, ...(corps === undefined ? {} : { "Content-Type": "application/json" }) },
        body: corps === undefined ? undefined : JSON.stringify(corps),
      });
    } catch {
      return { ok: false, erreur: "Google ne répond pas (connexion impossible) ; nouvel essai plus tard." };
    }
    const reponse = await r.json().catch(() => null);
    if (r.status !== 200) return { ok: false, erreur: erreurGoogle(r.status, reponse) };
    return { ok: true, corps: reponse };
  }

  async proprietes(): Promise<{ ok: true; proprietes: Propriete[] } | { ok: false; erreur: string }> {
    const r = await this.demander("/sites");
    if (!r.ok) return r;
    const liste = Array.isArray((r.corps as { siteEntry?: unknown })?.siteEntry) ? (r.corps as { siteEntry: Record<string, unknown>[] }).siteEntry : [];
    return { ok: true, proprietes: liste.map((e) => ({ adresse: String(e.siteUrl ?? ""), droit: String(e.permissionLevel ?? "") })).filter((p) => p.adresse) };
  }

  private recherche(propriete: string, debut: string, fin: string, dimension: "query" | "page" | null, limite: number, filtres: FiltrePages[]) {
    return this.demander(`/sites/${encodeURIComponent(propriete)}/searchAnalytics/query`, {
      startDate: debut,
      endDate: fin,
      ...(dimension ? { dimensions: [dimension], rowLimit: limite } : {}),
      ...(filtres.length ? { dimensionFilterGroups: [{ groupType: "and", filters: filtres }] } : {}),
      dataState: "final",
    });
  }

  /** `perimetre` : site d'un réseau multisite ; la propriété peut couvrir tout le réseau, seules les pages du site sont comptées. */
  async donnees(propriete: string, aujourdhui: string, perimetre: PerimetreSite | null = null): Promise<{ ok: true; donnees: DonneesSearchConsole } | { ok: false; erreur: string }> {
    const p = periodes(aujourdhui);
    const filtres = filtresPages(perimetre);
    const [total, totalAvant, requetes, pages, sitemaps] = await Promise.all([
      this.recherche(propriete, p.actuelle.debut, p.actuelle.fin, null, 1, filtres),
      this.recherche(propriete, p.precedente.debut, p.precedente.fin, null, 1, filtres),
      this.recherche(propriete, p.actuelle.debut, p.actuelle.fin, "query", 10, filtres),
      this.recherche(propriete, p.actuelle.debut, p.actuelle.fin, "page", 10, filtres),
      this.demander(`/sites/${encodeURIComponent(propriete)}/sitemaps`),
    ]);
    for (const r of [total, totalAvant, requetes, pages, sitemaps]) if (!r.ok) return r;
    const lignes = (r: typeof total) => (r.ok && Array.isArray((r.corps as { rows?: unknown })?.rows) ? ((r.corps as { rows: unknown[] }).rows).map(versLigne) : []);
    const totaux = (r: typeof total): Totaux => {
      const l = lignes(r)[0];
      return l ? { clics: l.clics, impressions: l.impressions, ctr: l.ctr, position: l.position } : { clics: 0, impressions: 0, ctr: null, position: null };
    };
    return {
      ok: true,
      donnees: {
        propriete,
        periode: p.actuelle,
        precedente: p.precedente,
        totaux: totaux(total),
        totauxPrecedents: totaux(totalAvant),
        requetes: lignes(requetes),
        pages: lignes(pages),
        sitemaps: sitemaps.ok ? versSitemaps(sitemaps.corps).filter((s) => !perimetre || dansPerimetre(s.adresse, perimetre)) : [],
      },
    };
  }
}
