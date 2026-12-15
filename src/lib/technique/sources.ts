import { connect } from "node:tls";
import type { CyclePhp } from "./alertes";
import { decoupeurFlux, lireFiche, URL_FLUX_WORDFENCE, type FailleConnue } from "./failles";

/**
 * Sources publiques consultées par les contrôles automatiques (aucun compte, aucune clé) :
 * - api.wordpress.org : dernière version de WordPress, dernière version et statut des extensions de l'annuaire ;
 * - endoflife.date : fin de support de chaque version de PHP ;
 * - le site lui-même : date d'expiration de son certificat SSL ;
 * - Wordfence Intelligence (avec la clé gratuite de Hugo) : failles connues des extensions installées.
 * Chaque appel a un délai maximal ; une source injoignable ne bloque rien (la valeur précédente est conservée).
 */

export type Outils = {
  /** Récupère un document JSON (null si erreur réseau, réponse invalide ou délai dépassé). */
  json: (url: string) => Promise<unknown>;
  /** Lit le certificat SSL présenté par un site. */
  certificat: (hote: string) => Promise<{ expireLe: string; emetteur: string | null } | { erreur: string }>;
  /** Failles connues des extensions dont l'identifiant est donné (flux Wordfence lu au fil de l'eau). */
  failles?: (cle: string, slugs: Set<string>) => Promise<FailleConnue[] | { erreur: string }>;
};

const DELAI_FLUX_MS = 180_000;

async function faillesReelles(cle: string, slugs: Set<string>): Promise<FailleConnue[] | { erreur: string }> {
  try {
    const reponse = await fetch(URL_FLUX_WORDFENCE, {
      signal: AbortSignal.timeout(DELAI_FLUX_MS),
      headers: { Authorization: `Bearer ${cle}`, "User-Agent": "gestion-sites/1.0", Accept: "application/json" },
    });
    if (reponse.status === 401 || reponse.status === 403) return { erreur: "clé Wordfence refusée (à vérifier ou à régénérer)" };
    if (reponse.status === 429) return { erreur: "trop de demandes : Wordfence demande d'attendre (nouvel essai la nuit prochaine)" };
    if (!reponse.ok || !reponse.body) return { erreur: `réponse inattendue de Wordfence (code ${reponse.status})` };
    const trouvees: FailleConnue[] = [];
    let fiches = 0;
    const decoupeur = decoupeurFlux((id, texteFiche) => {
      fiches++;
      // Filtre rapide avant lecture : la fiche doit citer un des identifiants recherchés.
      if (![...slugs].some((s) => texteFiche.includes(`"${s}"`))) return;
      try {
        trouvees.push(...lireFiche(id, JSON.parse(texteFiche), slugs));
      } catch {
        /* fiche illisible : ignorée */
      }
    });
    const lecteur = reponse.body.pipeThrough(new TextDecoderStream()).getReader();
    for (;;) {
      const { value, done } = await lecteur.read();
      if (done) break;
      decoupeur.pousser(value);
    }
    if (fiches < 1000) return { erreur: `flux Wordfence incomplet ou d'un format inconnu (${fiches} fiches lues)` };
    return trouvees;
  } catch (e) {
    return { erreur: (e as Error).name === "TimeoutError" ? "Wordfence n'a pas répondu à temps" : "Wordfence injoignable" };
  }
}

const DELAI_MS = 10_000;

async function jsonReel(url: string): Promise<unknown> {
  try {
    const reponse = await fetch(url, { signal: AbortSignal.timeout(DELAI_MS), headers: { "User-Agent": "gestion-sites/1.0" } });
    if (!reponse.ok && reponse.status !== 404) return null;
    return await reponse.json();
  } catch {
    return null;
  }
}

/** Certificat du site, vérifié comme le ferait un navigateur (chaîne de confiance et nom du site). */
function certificatReel(hote: string): Promise<{ expireLe: string; emetteur: string | null } | { erreur: string }> {
  return new Promise((resoudre) => {
    let fini = false;
    const terminer = (r: { expireLe: string; emetteur: string | null } | { erreur: string }) => {
      if (fini) return;
      fini = true;
      socket.destroy();
      resoudre(r);
    };
    const socket = connect({ host: hote, port: 443, servername: hote, timeout: DELAI_MS }, () => {
      const cert = socket.getPeerCertificate();
      if (!cert?.valid_to) return terminer({ erreur: "aucun certificat présenté" });
      const expire = new Date(cert.valid_to);
      const emetteur = typeof cert.issuer?.O === "string" ? cert.issuer.O : typeof cert.issuer?.CN === "string" ? cert.issuer.CN : null;
      terminer({ expireLe: expire.toISOString().slice(0, 10), emetteur });
    });
    socket.on("timeout", () => terminer({ erreur: "pas de réponse du site" }));
    socket.on("error", (e: NodeJS.ErrnoException) => terminer({ erreur: traduireErreurTls(e) }));
  });
}

function traduireErreurTls(e: NodeJS.ErrnoException): string {
  switch (e.code) {
    case "CERT_HAS_EXPIRED":
      return "certificat expiré";
    case "ERR_TLS_CERT_ALTNAME_INVALID":
      return "certificat établi pour une autre adresse";
    case "DEPTH_ZERO_SELF_SIGNED_CERT":
    case "SELF_SIGNED_CERT_IN_CHAIN":
      return "certificat auto-signé (non reconnu par les navigateurs)";
    case "UNABLE_TO_VERIFY_LEAF_SIGNATURE":
    case "UNABLE_TO_GET_ISSUER_CERT_LOCALLY":
      return "chaîne de certificat incomplète";
    case "ENOTFOUND":
      return "adresse introuvable (nom de domaine)";
    case "ECONNREFUSED":
      return "connexion refusée (pas de HTTPS ?)";
    case "ECONNRESET":
    case "ETIMEDOUT":
      return "pas de réponse du site";
    default:
      return (e.code ?? e.message ?? "erreur inconnue").slice(0, 200);
  }
}

export const OUTILS_REELS: Outils = { json: jsonReel, certificat: certificatReel, failles: faillesReelles };

const objet = (v: unknown): Record<string, unknown> | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null);
const texte = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);

/** Dernière version stable de WordPress. */
export async function derniereVersionWordpress(o: Outils): Promise<string | null> {
  const offres = objet(await o.json("https://api.wordpress.org/core/version-check/1.7/"))?.offers;
  if (!Array.isArray(offres)) return null;
  return texte(objet(offres[0])?.current)?.match(/^\d+(?:\.\d+)*$/)?.[0] ?? null;
}

/** Versions de PHP et leur fin de support. */
export async function cyclesPhp(o: Outils): Promise<CyclePhp[] | null> {
  const liste = await o.json("https://endoflife.date/api/php.json");
  if (!Array.isArray(liste)) return null;
  const cycles = liste
    .map(objet)
    .filter((c): c is Record<string, unknown> => c !== null && typeof c.cycle === "string" && /^\d+\.\d+$/.test(c.cycle))
    .map((c) => ({ cycle: c.cycle as string, finSupport: typeof c.eol === "string" && /^\d{4}-\d{2}-\d{2}$/.test(c.eol) ? c.eol : null }));
  return cycles.length ? cycles : null;
}

const ENTITES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", ndash: "–", mdash: "—", rsquo: "’" };
/** Nom comparable : entités décodées, minuscules, espaces réduits. */
export function nomComparable(nom: string): string {
  return nom
    .replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) =>
      e[0] === "#" ? String.fromCodePoint(e[1].toLowerCase() === "x" ? parseInt(e.slice(2), 16) : Number(e.slice(1))) : (ENTITES[e.toLowerCase()] ?? m))
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Le nom affiché dans l'annuaire correspond-il au nom installé ? Égalité, ou nom de l'annuaire qui commence par le nom
 * installé suivi d'un séparateur (« Yoast SEO » ↔ « Yoast SEO – Advanced SEO with… »).
 */
export function memeExtension(nomInstalle: string, nomAnnuaire: string): boolean {
  const a = nomComparable(nomInstalle);
  const b = nomComparable(nomAnnuaire);
  if (!a) return false;
  return a === b || (b.startsWith(a) && /^\s*[–—\-:|(]/.test(b.slice(a.length)));
}

const API_EXTENSIONS = "https://api.wordpress.org/plugins/info/1.2/";

/** Cherche une extension dans l'annuaire par son nom. null si aucune ne correspond (extension payante ou sur mesure). */
export async function chercherExtension(o: Outils, nom: string): Promise<{ slug: string; version: string | null } | null | undefined> {
  const url = `${API_EXTENSIONS}?action=query_plugins&request[search]=${encodeURIComponent(nom)}&request[per_page]=10`;
  const reponse = objet(await o.json(url));
  if (!reponse || !Array.isArray(reponse.plugins)) return undefined; // source injoignable : on ne conclut rien
  const trouve = reponse.plugins.map(objet).find((p) => p && typeof p.name === "string" && memeExtension(nom, p.name));
  if (!trouve || typeof trouve.slug !== "string") return null;
  return { slug: trouve.slug, version: texte(trouve.version) };
}

/** Statut d'une extension dont l'identifiant est connu. undefined si la source est injoignable. */
export async function infoExtension(
  o: Outils,
  slug: string,
): Promise<{ statut: "present"; version: string | null } | { statut: "ferme" } | { statut: "absent" } | undefined> {
  const url = `${API_EXTENSIONS}?action=plugin_information&request[slug]=${encodeURIComponent(slug)}&request[fields][sections]=0`;
  const reponse = objet(await o.json(url));
  if (!reponse) return undefined;
  if (reponse.closed === true || reponse.error === "closed") return { statut: "ferme" };
  if (typeof reponse.error === "string") return { statut: "absent" };
  return { statut: "present", version: texte(reponse.version) };
}
