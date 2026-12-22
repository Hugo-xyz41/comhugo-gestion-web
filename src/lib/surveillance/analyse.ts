import { parse } from "node-html-parser";
import type { Visite } from "./lecture";

/**
 * Règles de la surveillance (calculs purs, testés sans réseau).
 *  - Disponibilité : le site répond-il normalement, vite, sans afficher d'erreur ?
 *  - Sécurité : la page d'accueil présente-t-elle des signes connus de piratage ?
 * Prudence : l'absence de signe n'est pas une garantie ; on écrit « aucun signe de piratage détecté », jamais « sain ».
 */

// ── Disponibilité ───────────────────────────────────────────────────────────

export type EtatDisponibilite = "en_ligne" | "lent" | "hors_ligne";
export const ETATS_DISPONIBILITE: Record<EtatDisponibilite, string> = { en_ligne: "En ligne", lent: "Lent", hors_ligne: "Hors ligne" };

/** Au-delà, le site est signalé « lent » (sans incident). */
export const SEUIL_LENT_MS = 5_000;
/** Un site qui répond est revu toutes les 30 minutes ; un site en échec est revu à chaque passage (15 minutes). */
export const MINUTES_ENTRE_VISITES = 30;
/**
 * Un incident (et l'alerte à Hugo) seulement après 4 échecs de suite ET environ 45 minutes sans réponse : une lenteur ou une
 * coupure passagère ne déclenche rien (demande de Hugo du 22/12/2026). 40 minutes en pratique : les passages ne tombent pas à la seconde près.
 */
export const ECHECS_AVANT_INCIDENT = 4;
export const MINUTES_AVANT_INCIDENT = 40;

const ERREUR_AFFICHEE =
  /Error establishing a database connection|Erreur lors de la connexion à la base de données|Il y a eu une erreur critique sur ce site|There has been a critical error on (this|your) website|<b>(Fatal|Parse) error<\/b>|^\s*(Fatal|Parse) error: /im;

export type Controle = { ok: boolean; etat: EtatDisponibilite; statut: number | null; duree: number; erreur: string | null; urlFinale: string };

export function evaluerDisponibilite(v: Visite): Controle {
  if (!v.ok) return { ok: false, etat: "hors_ligne", statut: null, duree: v.duree, erreur: v.erreur, urlFinale: v.urlFinale };
  const base = { statut: v.statut, duree: v.duree, urlFinale: v.urlFinale };
  if (v.statut >= 500) return { ...base, ok: false, etat: "hors_ligne", erreur: `erreur du serveur (code ${v.statut})` };
  // 401, 403, 429 : le site répond mais refuse le robot (pare-feu) ; ce n'est pas une panne pour les visiteurs.
  if ([401, 403, 429].includes(v.statut)) return { ...base, ok: true, etat: v.duree > SEUIL_LENT_MS ? "lent" : "en_ligne", erreur: `répond, mais refuse la vérification (code ${v.statut})` };
  if (v.statut >= 400) return { ...base, ok: false, etat: "hors_ligne", erreur: v.statut === 404 || v.statut === 410 ? `page d'accueil introuvable (code ${v.statut})` : `erreur (code ${v.statut})` };
  if (ERREUR_AFFICHEE.test(v.corps.slice(0, 300_000))) return { ...base, ok: false, etat: "hors_ligne", erreur: "le site affiche un message d'erreur (base de données ou PHP)" };
  if (v.corps.trim().length < 50) return { ...base, ok: false, etat: "hors_ligne", erreur: "page d'accueil vide (écran blanc)" };
  return { ...base, ok: true, etat: v.duree > SEUIL_LENT_MS ? "lent" : "en_ligne", erreur: null };
}

// ── Sécurité ────────────────────────────────────────────────────────────────

export type NiveauSecurite = "ras" | "a_verifier" | "suspect";
export const NIVEAUX_SECURITE: Record<NiveauSecurite, string> = {
  ras: "Aucun signe de piratage détecté",
  a_verifier: "À vérifier",
  suspect: "Signe de piratage possible",
};

export type Constat = {
  code: string;
  niveau: "a_verifier" | "suspect";
  titre: string;
  detail: string;
  /** Identifie ce constat précis (ex. « scripts:cdn.exemple.com ») : sert à ne plus le signaler une fois vérifié par Hugo. */
  signature: string;
  /** Texte à rechercher dans les fichiers et la base pour trouver l'injection (mot, domaine, morceau de code). */
  indice?: string;
};

export type Reference = {
  /** Hôtes des scripts externes connus (relevés à la première analyse, puis complétés par Hugo). */
  scripts: string[];
  /** Constats déjà vérifiés par Hugo (signatures). */
  verifies: string[];
};

export const REFERENCE_VIDE: Reference = { scripts: [], verifies: [] };

const sansWww = (h: string) => h.toLowerCase().replace(/^www\./, "");
const hoteDe = (adresse: string) => {
  try {
    return sansWww(new URL(adresse).hostname);
  } catch {
    return "";
  }
};

function texteVisible(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;|&#160;/g, " ")
    .replace(/\s+/g, " ");
}

const extrait = (texte: string, index: number) => texte.slice(Math.max(0, index - 40), index + 60).replace(/\s+/g, " ").trim();

/**
 * Mots entiers, lettres accentuées comprises : « \b » ne connaît que l'alphabet anglais, si bien que « cialis » était trouvé
 * dans « Spécialisé » (le « é » passait pour une séparation). Ici, toute lettre ou chiffre, accentué ou non, prolonge le mot.
 */
const motsEntiers = (alternatives: string) => new RegExp(`(?<![\\p{L}\\p{N}_])(${alternatives})(?![\\p{L}\\p{N}_])`, "iu");

const DEFIGURATION = motsEntiers("hacked by|defaced by|h[a4]ck[e3]d by|owned by|was here|greetz to");
const PHARMA = motsEntiers("viagra|cialis|levitra|kamagra|tadalafil|sildenafil");
const JEUX_PIRATAGE = motsEntiers("slot gacor|situs slot|judi online|togel|bandar togel|slot88|maxwin");
const SPAM_DIVERS = motsEntiers("online casino|casino en ligne|payday loans?|replica watches|porn|xxx|escort girls?");
const CJK = /[぀-ヿ㐀-䶿一-鿿가-힯]/g;

const SCRIPTS_MALVEILLANTS: [RegExp, string][] = [
  [/eval\s*\(\s*(atob|unescape|String\.fromCharCode|decodeURIComponent\s*\(\s*escape)\s*\(/i, "code caché exécuté (eval d'un texte décodé)"],
  [/document\.write\s*\(\s*unescape\s*\(/i, "code caché écrit dans la page (document.write + unescape)"],
  [/String\.fromCharCode\s*\(\s*(\d+\s*,\s*){40,}/i, "longue suite de codes de caractères (code dissimulé)"],
  [/coinhive|coin-hive|cryptoloot|crypto-loot|webminepool|minero\.cc/i, "script de minage de cryptomonnaie"],
];

/** Signes repérés dans un code HTML (sans comparaison). */
function signes(html: string, adresseSite: string): Constat[] {
  const constats: Constat[] = [];
  const texte = texteVisible(html);
  const ajouter = (c: Omit<Constat, "signature">, cle = "") => constats.push({ ...c, signature: `${c.code}${cle ? `:${cle}` : ""}` });

  let m = DEFIGURATION.exec(texte);
  if (m) ajouter({ code: "defiguration", niveau: "suspect", titre: "Message de pirate sur la page", detail: `Texte repéré : « ${extrait(texte, m.index)} ».`, indice: m[1] });
  m = PHARMA.exec(html);
  if (m) ajouter({ code: "spam_pharma", niveau: "suspect", titre: "Publicité pharmaceutique cachée", detail: `Mot repéré : « ${m[1]} » (typique des piratages qui injectent des liens de spam).`, indice: m[1] });
  m = JEUX_PIRATAGE.exec(html);
  if (m) ajouter({ code: "spam_jeux", niveau: "suspect", titre: "Spam de jeux d'argent", detail: `Mot repéré : « ${m[1]} » (typique des piratages qui injectent des pages de casino).`, indice: m[1] });
  m = SPAM_DIVERS.exec(texte);
  if (m) ajouter({ code: "spam_divers", niveau: "a_verifier", titre: "Mots souvent liés au spam", detail: `Mot repéré : « ${m[1]} ». Normal si le site en parle ; sinon, signe d'injection de spam.`, indice: m[1] }, m[1].toLowerCase());

  const lettres = (texte.match(/\p{L}/gu) ?? []).length;
  const cjk = (texte.match(CJK) ?? []).length;
  if (cjk > 50 && lettres > 0 && cjk / lettres > 0.05)
    ajouter({ code: "texte_asiatique", niveau: "suspect", titre: "Texte en japonais ou chinois inattendu", detail: `${cjk} caractères asiatiques sur la page d'accueil (piratage « japanese keyword hack » fréquent sur WordPress).` });

  const racine = parse(html, { blockTextElements: { script: true, style: true } });
  const hoteSite = hoteDe(adresseSite);
  const externe = (src: string | undefined) => {
    if (!src || !/^(https?:)?\/\//i.test(src.trim())) return null;
    let h = "";
    try {
      h = hoteDe(new URL(src.trim(), adresseSite).href);
    } catch {
      return null;
    }
    return h && h !== hoteSite && !h.endsWith(`.${hoteSite}`) ? h : null;
  };

  const inline = racine.querySelectorAll("script").filter((s) => !s.getAttribute("src")).map((s) => s.text).join("\n");
  for (const [motif, libelle] of SCRIPTS_MALVEILLANTS) {
    const trouve = motif.exec(inline);
    if (!trouve) continue;
    const morceau = trouve[0].replace(/\s+/g, " ").slice(0, 40);
    ajouter({ code: "script_malveillant", niveau: "suspect", titre: "Script suspect dans la page", detail: `${libelle}. Début du code : « ${morceau} ».`, indice: morceau.replace(/\s*\($/, "").slice(0, 30) }, libelle.slice(0, 30));
  }

  for (const f of racine.querySelectorAll("iframe")) {
    const h = externe(f.getAttribute("src"));
    const style = (f.getAttribute("style") ?? "").replace(/\s/g, "").toLowerCase();
    const minuscule = ["0", "1"].includes((f.getAttribute("width") ?? "").trim()) || ["0", "1"].includes((f.getAttribute("height") ?? "").trim());
    if (h && (minuscule || style.includes("display:none") || style.includes("visibility:hidden")))
      ajouter({ code: "iframe_cachee", niveau: "suspect", titre: "Cadre invisible vers un autre site", detail: `Un cadre caché charge ${h}.`, indice: h }, h);
  }

  for (const bloc of racine.querySelectorAll("[style]")) {
    const style = (bloc.getAttribute("style") ?? "").replace(/\s/g, "").toLowerCase();
    if (!/display:none|visibility:hidden|left:-\d{3,}px|font-size:0/.test(style)) continue;
    const liens = bloc.querySelectorAll("a").map((a) => externe(a.getAttribute("href"))).filter(Boolean) as string[];
    if (liens.length >= 3) {
      ajouter({ code: "liens_caches", niveau: "a_verifier", titre: "Liens cachés vers d'autres sites", detail: `${liens.length} liens invisibles vers : ${[...new Set(liens)].slice(0, 5).join(", ")}.`, indice: liens[0] }, liens[0]);
      break;
    }
  }
  return constats;
}

/** Hôtes des scripts externes de la page. */
export function hotesScripts(html: string, adresseSite: string): string[] {
  const racine = parse(html);
  const hoteSite = hoteDe(adresseSite);
  const hotes = new Set<string>();
  for (const s of racine.querySelectorAll("script[src]")) {
    try {
      const h = hoteDe(new URL(s.getAttribute("src")!, adresseSite).href);
      if (h && h !== hoteSite && !h.endsWith(`.${hoteSite}`)) hotes.add(h);
    } catch {
      /* adresse de script illisible : ignorée */
    }
  }
  return [...hotes].sort();
}

export type AnalyseSecurite = { niveau: NiveauSecurite; constats: Constat[]; reference: Reference; comparaisonGoogle: boolean };

/**
 * Analyse de la page d'accueil, vue par un visiteur et par Google.
 * `reference` : scripts connus et constats déjà vérifiés par Hugo (null : première analyse, la référence est créée).
 */
export function analyserSecurite(p: { adresseSite: string; visiteur: Visite; google: Visite | null; reference: Reference | null }): AnalyseSecurite {
  const constats: Constat[] = [];
  const hoteSite = hoteDe(p.adresseSite);
  const ref = p.reference ?? REFERENCE_VIDE;

  if (!p.visiteur.ok) return { niveau: "ras", constats: [], reference: ref, comparaisonGoogle: false };
  const hoteFinal = hoteDe(p.visiteur.urlFinale);
  if (hoteFinal && hoteFinal !== hoteSite)
    constats.push({ code: "redirection_externe", niveau: "suspect", titre: "Le site renvoie vers un autre site", detail: `Les visiteurs arrivent sur ${hoteFinal} au lieu de ${hoteSite}.`, signature: `redirection_externe:${hoteFinal}`, indice: hoteFinal });

  const html = p.visiteur.corps;
  const propres = signes(html, p.visiteur.urlFinale);
  constats.push(...propres);

  // Ce que voit Google : un piratage peut ne montrer son contenu qu'au robot de Google (« cloaking »).
  let comparaisonGoogle = false;
  if (p.google?.ok && p.google.statut < 400) {
    comparaisonGoogle = true;
    const hoteGoogle = hoteDe(p.google.urlFinale);
    if (hoteGoogle && hoteGoogle !== hoteSite && hoteGoogle !== hoteFinal)
      constats.push({ code: "dissimulation", niveau: "suspect", titre: "Google est renvoyé vers un autre site", detail: `Google arrive sur ${hoteGoogle}, les visiteurs non : signe classique de piratage.`, signature: `dissimulation:${hoteGoogle}`, indice: hoteGoogle });
    const codesVisiteur = new Set(propres.map((c) => c.code));
    for (const c of signes(p.google.corps, p.google.urlFinale).filter((c) => c.niveau === "suspect" && !codesVisiteur.has(c.code)))
      constats.push({ ...c, code: "dissimulation", titre: `Contenu caché montré à Google : ${c.titre.toLowerCase()}`, detail: `${c.detail} Visible seulement par Google.`, signature: `dissimulation:${c.signature}` });
  }

  const scripts = hotesScripts(html, p.visiteur.urlFinale);
  let reference = ref;
  if (!p.reference) reference = { scripts, verifies: [] };
  else {
    const nouveaux = scripts.filter((h) => !ref.scripts.includes(h));
    for (const h of nouveaux)
      constats.push({ code: "nouveau_script", niveau: "a_verifier", titre: "Nouveau script externe", detail: `La page charge désormais un script de ${h}. Normal après l'ajout d'une extension ou d'un service ; sinon, à examiner.`, signature: `nouveau_script:${h}`, indice: h });
  }

  const restants = constats.filter((c) => !reference.verifies.includes(c.signature));
  const niveau: NiveauSecurite = restants.some((c) => c.niveau === "suspect") ? "suspect" : restants.length ? "a_verifier" : "ras";
  return { niveau, constats: restants, reference, comparaisonGoogle };
}

/** Hugo a vérifié : les constats actuels ne seront plus signalés ; les scripts actuels deviennent la référence. */
export function marquerVerifies(reference: Reference | null, constats: Constat[], scriptsActuels: string[] | null): Reference {
  const ref = reference ?? REFERENCE_VIDE;
  const verifies = [...new Set([...ref.verifies, ...constats.filter((c) => c.code !== "nouveau_script").map((c) => c.signature)])].slice(-200);
  const scripts = [...new Set([...ref.scripts, ...(scriptsActuels ?? []), ...constats.filter((c) => c.code === "nouveau_script").map((c) => c.signature.slice("nouveau_script:".length))])].sort();
  return { scripts, verifies };
}
