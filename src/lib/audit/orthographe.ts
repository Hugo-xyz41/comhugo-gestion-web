import type { PageCollectee } from "./collecte";
import type { Bloc, Correctif } from "./contenu";
import { nomPage } from "./controles";

/**
 * Orthographe et grammaire du texte visible des pages, par le correcteur gratuit LanguageTool (service public, sans compte ni clé).
 * Seul le texte public des pages lui est envoyé, en quelques envois espacés (limites du service gratuit respectées).
 * Le correcteur peut se tromper (noms propres, termes métier) : les corrections sont présentées « avant → après », à relire.
 */

export type FauteBrute = { offset: number; longueur: number; propositions: string[]; message: string; type: string };
export type ReponseOrthographe = { ok: true; fautes: FauteBrute[] } | { ok: false; erreur: string };
export type OutilOrthographe = (texte: string, langue: string) => Promise<ReponseOrthographe>;

const ADRESSE = "https://api.languagetool.org/v2/check";
/** Service gratuit : 20 000 caractères par envoi et 75 ko par minute au plus. */
export const PAQUET_MAX = 12_000;
export const PAUSE_ENTRE_ENVOIS_MS = 12_000;
const TEXTE_TOTAL_MAX = 90_000;
const FAUTES_MAX = 150;
const PAR_PAGE_MAX = 15;
/** Types de remarques gardées : fautes de frappe et d'accord, mots répétés (pas la typographie ni le style). */
const TYPES_GARDES = new Set(["misspelling", "grammar", "duplication"]);

export function lireReponse(j: unknown): FauteBrute[] {
  const matches = (j as { matches?: unknown })?.matches;
  if (!Array.isArray(matches)) return [];
  return matches.flatMap((m) => {
    const x = m as { offset?: unknown; length?: unknown; message?: unknown; replacements?: { value?: unknown }[]; rule?: { issueType?: unknown } };
    if (typeof x.offset !== "number" || typeof x.length !== "number") return [];
    return [{
      offset: x.offset, longueur: x.length, message: typeof x.message === "string" ? x.message.slice(0, 200) : "",
      propositions: (x.replacements ?? []).map((r) => r.value).filter((v): v is string => typeof v === "string").slice(0, 3),
      type: typeof x.rule?.issueType === "string" ? x.rule.issueType : "",
    }];
  });
}

export const orthographeReelle: OutilOrthographe = async (texte, langue) => {
  try {
    const r = await fetch(ADRESSE, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json", "User-Agent": "ComHugo-Audit/1.0" },
      body: new URLSearchParams({ text: texte, language: langue }),
      signal: AbortSignal.timeout(45_000),
    });
    if (r.status === 429) return { ok: false, erreur: "trop de demandes au correcteur gratuit pour le moment" };
    if (!r.ok) return { ok: false, erreur: `correcteur indisponible (erreur ${r.status})` };
    return { ok: true, fautes: lireReponse(await r.json()) };
  } catch (e) {
    return { ok: false, erreur: (e as Error).name === "TimeoutError" ? "le correcteur n'a pas répondu à temps" : "correcteur injoignable" };
  }
}

/** Langue du correcteur d'après la langue déclarée par la majorité des pages (français par défaut). */
export function langueCorrecteur(pages: PageCollectee[]): string {
  const compte = new Map<string, number>();
  for (const p of pages) {
    const l = (p.langue ?? "fr").slice(0, 2).toLowerCase();
    compte.set(l, (compte.get(l) ?? 0) + 1);
  }
  const [l] = [...compte].sort((a, b) => b[1] - a[1])[0] ?? ["fr"];
  return ({ fr: "fr", en: "en-US", de: "de-DE", es: "es", it: "it", pt: "pt-PT", nl: "nl" } as Record<string, string>)[l] ?? "auto";
}

export type Ligne = { page: string; texte: string };

/** Ligne qui ressemble à du code affiché par erreur (balises, base64, accolades) : pas relue. */
const CODE = /<\/?[a-z][^>]*>|base64|\{[^}]*\}|function\s*\(|=>/i;
const sansAccents = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

/** Distance d'édition (insertion, suppression, remplacement, inversion de deux lettres). */
export function distance(a: string, b: string): number {
  const d = Array.from({ length: a.length + 1 }, (_, i) => Array.from({ length: b.length + 1 }, (_, j) => (i === 0 ? j : j === 0 ? i : 0)));
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++) {
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
  return d[a.length][b.length];
}

/**
 * Faute de frappe crédible : seuls les accents changent (« ecologique » → « écologique »), ou un mot assez long
 * corrigé d'une ou deux lettres (« comunication » → « communication »). Le reste est souvent un terme métier ou
 * un mot étranger que le dictionnaire ne connaît pas (« roll-up », « trackpad ») : écarté pour ne pas faire perdre de temps.
 */
export function fauteCredible(mot: string, proposition: string): boolean {
  if (sansAccents(mot) === sansAccents(proposition)) return true;
  return mot.length >= 7 && /^\p{L}+$/u.test(proposition) && proposition[0].toLowerCase() === mot[0].toLowerCase() && distance(mot.toLowerCase(), proposition.toLowerCase()) <= 2;
}

/** Lignes de texte à relire : chaque ligne une seule fois sur tout le site (menu et pied de page ne sont lus qu'une fois). */
export function lignesARelire(pages: PageCollectee[]): Ligne[] {
  const vues = new Set<string>();
  const lignes: Ligne[] = [];
  let total = 0;
  for (const p of pages)
    for (const t of p.texte.split("\n")) {
      if (t.length < 12 || !/\p{L}{3}.*\s.*\p{L}{3}/u.test(t) || CODE.test(t) || vues.has(t)) continue;
      if (total + t.length > TEXTE_TOTAL_MAX) return lignes;
      vues.add(t);
      lignes.push({ page: p.url, texte: t });
      total += t.length + 2;
    }
  return lignes;
}

export type Paquet = { texte: string; morceaux: { ligne: Ligne; debut: number }[] };

export function paquets(lignes: Ligne[], max = PAQUET_MAX): Paquet[] {
  const res: Paquet[] = [];
  let courant: Paquet = { texte: "", morceaux: [] };
  for (const l of lignes) {
    if (courant.texte && courant.texte.length + l.texte.length + 2 > max) {
      res.push(courant);
      courant = { texte: "", morceaux: [] };
    }
    if (courant.texte) courant.texte += "\n\n";
    courant.morceaux.push({ ligne: l, debut: courant.texte.length });
    courant.texte += l.texte.slice(0, max);
  }
  if (courant.texte) res.push(courant);
  return res;
}

/** Extrait autour de la faute, coupé sur des mots : assez long pour être retrouvé sur la page (Ctrl+F). */
export function extrait(ligne: string, debut: number, longueur: number, remplacement: string): { before: string; after: string } {
  let a = Math.max(0, debut - 30);
  let b = Math.min(ligne.length, debut + longueur + 30);
  if (a > 0) {
    const espace = ligne.indexOf(" ", a);
    a = espace >= 0 && espace < debut ? espace + 1 : a;
  }
  if (b < ligne.length) {
    const espace = ligne.lastIndexOf(" ", b);
    b = espace > debut + longueur ? espace : b;
  }
  const avant = ligne.slice(a, debut);
  const apres = ligne.slice(debut + longueur, b);
  return { before: `${avant}${ligne.slice(debut, debut + longueur)}${apres}`.trim(), after: `${avant}${remplacement}${apres}`.trim() };
}

const motsDuSite = (pages: PageCollectee[]) => {
  const n = new Map<string, number>();
  for (const p of pages)
    for (const m of p.texte.toLowerCase().match(/[\p{L}-]+/gu) ?? [])
      for (const x of new Set([m, ...m.split("-")])) if (x) n.set(x, (n.get(x) ?? 0) + 1);
  return n;
};

export type ResultatOrthographe = { items: Correctif[]; fautes: number; remarque: string | null };

export async function verifierOrthographe(pages: PageCollectee[], outil: OutilOrthographe, attendre: (ms: number) => Promise<void>): Promise<ResultatOrthographe> {
  const lignes = lignesARelire(pages);
  if (!lignes.length) return { items: [], fautes: 0, remarque: null };
  const langue = langueCorrecteur(pages);
  const frequences = motsDuSite(pages);
  const parPage = new Map<string, Bloc[]>();
  const vues = new Set<string>();
  let fautes = 0;
  let remarque: string | null = null;
  const lots = paquets(lignes);
  for (const [i, lot] of lots.entries()) {
    if (i > 0) await attendre(PAUSE_ENTRE_ENVOIS_MS);
    const r = await outil(lot.texte, langue);
    if (!r.ok) {
      remarque = i === 0 ? `Orthographe non vérifiée : ${r.erreur}. Relancez l'audit plus tard.` : `Orthographe vérifiée en partie seulement (${r.erreur}).`;
      break;
    }
    for (const f of r.fautes) {
      if (!TYPES_GARDES.has(f.type) || !f.propositions.length || fautes >= FAUTES_MAX) continue;
      const m = [...lot.morceaux].reverse().find((x) => x.debut <= f.offset);
      if (!m) continue;
      const debut = f.offset - m.debut;
      const mot = m.ligne.texte.slice(debut, debut + f.longueur);
      if (!mot.trim() || debut + f.longueur > m.ligne.texte.length) continue;
      if (f.type === "misspelling") {
        // Noms propres, marques, sigles, morceaux d'adresse web ou de mot composé, mots collés par la mise en page,
        // et mots employés plusieurs fois sur le site : pas des fautes.
        const avant = m.ligne.texte[debut - 1] ?? " ";
        const apres = m.ligne.texte[debut + f.longueur] ?? " ";
        if (/^\p{Lu}/u.test(mot) || /[\d@./_]/.test(mot) || mot.length < 3 || /\p{Ll}\p{Lu}/u.test(mot)) continue;
        if (/[./@_\\-]/.test(avant) || /[./@_-]/.test(apres) || (frequences.get(mot.toLowerCase()) ?? 0) >= 3) continue;
        if (!fauteCredible(mot, f.propositions[0])) continue;
      }
      if (f.propositions[0].toLowerCase() === mot.toLowerCase()) continue;
      const swap = extrait(m.ligne.texte, debut, f.longueur, f.propositions[0]);
      if (swap.before === swap.after || vues.has(swap.before)) continue;
      vues.add(swap.before);
      fautes++;
      parPage.set(m.ligne.page, [...(parPage.get(m.ligne.page) ?? []), { k: "swap", ...swap }]);
    }
  }
  const items: Correctif[] = [...parPage].map(([page, blocs]) => ({
    id: "",
    type: "fix",
    prio: "important",
    cat: "Orthographe",
    title: `${blocs.length} faute${blocs.length > 1 ? "s" : ""} à corriger : ${nomPage(page)}`,
    where: nomPage(page) === "Accueil" ? "Page d'accueil (et textes communs à toutes les pages : menu, pied de page)" : nomPage(page),
    why:
      "Repérées par le correcteur LanguageTool. Cherchez le texte de gauche sur la page (Ctrl+F) et remplacez-le par celui de droite. " +
      "Le correcteur peut se tromper sur un nom propre ou un terme métier : relisez avant de corriger." +
      (blocs.length > PAR_PAGE_MAX ? ` Les ${PAR_PAGE_MAX} premières sont affichées.` : ""),
    blocks: blocs.slice(0, PAR_PAGE_MAX),
  }));
  return { items, fautes, remarque };
}
