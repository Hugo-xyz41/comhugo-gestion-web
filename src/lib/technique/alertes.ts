/**
 * Alertes internes de la fiche technique (aucun e-mail) : calculées à l'affichage à partir de la fiche, des extensions,
 * du dernier contrôle automatique et des références publiques (dernière version de WordPress, fin de support de PHP).
 */

import { versionTouchee, type FailleConnue } from "./failles";

/** Compare deux numéros de version (« 6.7.1 » < « 6.10 »). null si l'un n'est pas lisible. */
export function comparerVersions(a: string | null | undefined, b: string | null | undefined): number | null {
  const lire = (v: string | null | undefined) => v?.trim().match(/^v?(\d+(?:\.\d+)*)/i)?.[1].split(".").map(Number) ?? null;
  const x = lire(a);
  const y = lire(b);
  if (!x || !y) return null;
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    const d = (x[i] ?? 0) - (y[i] ?? 0);
    if (d) return d < 0 ? -1 : 1;
  }
  return 0;
}

/** Branche de PHP (« 8.2 ») et sa fin de support (source : endoflife.date). */
export type CyclePhp = { cycle: string; finSupport: string | null };
export type References = { wordpress: string | null; php: CyclePhp[]; failles?: FailleConnue[] };

export type NiveauAlerte = "urgent" | "attention" | "info";
export type Alerte = { code: string; niveau: NiveauAlerte; message: string };

export type DonneesAlertes = {
  /** Jour de Paris, AAAA-MM-JJ. */
  aujourdhui: string;
  /** Délai au-delà duquel une fiche (ou une sauvegarde) non revérifiée est signalée. */
  delaiJours: number;
  profil: {
    wpVersion: string | null;
    phpVersion: string | null;
    cms: string | null;
    sslActif: boolean | null;
    sslExpireLe: string | null;
    derniereSauvegardeVerifiee: string | null;
    verifieLe: string | null;
  } | null;
  extensions: { nom: string; version: string | null; derniereVersion: string | null; annuaire: "present" | "absent" | "ferme" | null; identifiant?: string | null; active?: boolean }[];
  controle: { sslExpireLe: string | null; sslErreur: string | null } | null;
  references: References;
  /** Site rattaché à un réseau multisite : WordPress, PHP, sauvegardes et vérification sont signalés sur le site principal. */
  membreReseau?: boolean;
};

/** Seuil d'alerte avant l'expiration du certificat SSL. */
export const JOURS_ALERTE_SSL = 30;
/** Seuil d'alerte avant la fin de support d'une version de PHP. */
export const JOURS_ALERTE_PHP = 90;

const jours = (de: string, a: string) => Math.round((Date.parse(`${a}T00:00:00Z`) - Date.parse(`${de}T00:00:00Z`)) / 86_400_000);
const dateFr = (iso: string) => {
  const [a, m, j] = iso.split("-");
  return `${j}/${m}/${a}`;
};
const pluriel = (n: number, mot: string) => `${n} ${mot}${n > 1 ? "s" : ""}`;

/** Failles connues touchant la version installée d'une extension, la plus grave d'abord. */
export function faillesExtension(e: { version: string | null; identifiant?: string | null }, failles: FailleConnue[]): FailleConnue[] {
  if (!e.identifiant || !e.version) return [];
  const slug = e.identifiant.toLowerCase();
  return failles
    .filter((f) => f.slug === slug && versionTouchee(e.version, f.plages))
    .sort((a, b) => (b.gravite ?? 10) - (a.gravite ?? 10));
}

/** Alertes communes à tout un réseau multisite : signalées une seule fois, sur le site principal. */
const CODES_COMMUNS = new Set(["fiche_vide", "php_obsolete", "php_bientot", "wp_retard", "extensions_retard", "fiche_a_verifier", "sauvegarde_ancienne"]);
const PROFIL_VIDE = { wpVersion: null, phpVersion: null, cms: null, sslActif: null, sslExpireLe: null, derniereSauvegardeVerifiee: null, verifieLe: null };

export function alertesSite(d: DonneesAlertes): Alerte[] {
  if (!d.membreReseau) return calculerAlertes(d);
  return calculerAlertes({ ...d, profil: d.profil ?? PROFIL_VIDE }).filter((a) => !CODES_COMMUNS.has(a.code));
}

function calculerAlertes(d: DonneesAlertes): Alerte[] {
  const alertes: Alerte[] = [];
  const p = d.profil;
  if (!p) return [{ code: "fiche_vide", niveau: "info", message: "Fiche technique à remplir." }];

  // Certificat SSL : la date relevée sur le site fait foi ; sinon la date saisie.
  if (d.controle?.sslErreur) {
    alertes.push({ code: "ssl_erreur", niveau: "urgent", message: `Certificat SSL invalide ou site injoignable : ${d.controle.sslErreur}` });
  } else {
    const expiration = d.controle?.sslExpireLe ?? p.sslExpireLe;
    if (expiration) {
      const reste = jours(d.aujourdhui, expiration);
      if (reste < 0) alertes.push({ code: "ssl_expire", niveau: "urgent", message: `Certificat SSL expiré depuis le ${dateFr(expiration)}.` });
      else if (reste <= JOURS_ALERTE_SSL)
        alertes.push({ code: "ssl_bientot", niveau: "attention", message: `Certificat SSL : expire le ${dateFr(expiration)} (dans ${pluriel(reste, "jour")}).` });
    } else if (p.sslActif === false) alertes.push({ code: "ssl_absent", niveau: "urgent", message: "Pas de certificat SSL actif." });
  }

  // PHP : version plus maintenue, ou bientôt.
  const branche = p.phpVersion?.match(/^(\d+\.\d+)/)?.[1];
  const cycle = branche ? d.references.php.find((c) => c.cycle === branche) : undefined;
  if (cycle?.finSupport) {
    const reste = jours(d.aujourdhui, cycle.finSupport);
    if (reste < 0) alertes.push({ code: "php_obsolete", niveau: "urgent", message: `PHP ${branche} n'est plus maintenu depuis le ${dateFr(cycle.finSupport)} (failles non corrigées).` });
    else if (reste <= JOURS_ALERTE_PHP)
      alertes.push({ code: "php_bientot", niveau: "attention", message: `PHP ${branche} ne sera plus maintenu à partir du ${dateFr(cycle.finSupport)}.` });
  }

  // WordPress en retard sur la dernière version publiée.
  const estWordpress = !p.cms || /wordpress/i.test(p.cms);
  if (estWordpress && p.wpVersion && d.references.wordpress && comparerVersions(p.wpVersion, d.references.wordpress) === -1)
    alertes.push({ code: "wp_retard", niveau: "attention", message: `WordPress ${p.wpVersion} : la version ${d.references.wordpress} est disponible.` });

  // Extensions.
  const fermees = d.extensions.filter((e) => e.annuaire === "ferme");
  if (fermees.length)
    alertes.push({
      code: "extension_fermee",
      niveau: "urgent",
      message: `Extension retirée de l'annuaire WordPress (souvent pour une faille) : ${fermees.map((e) => e.nom).join(", ")}.`,
    });
  // Failles connues (Wordfence) touchant la version installée : urgent si la gravité est élevée ou critique (7 et plus).
  for (const e of d.extensions) {
    const touchees = faillesExtension(e, d.references.failles ?? []);
    if (!touchees.length) continue;
    const pire = touchees[0];
    const correctif = pire.corrigeeEn.length ? `corrigée en ${pire.corrigeeEn.join(" / ")} : mettez à jour` : "pas encore de correctif publié : désactivez ou remplacez l'extension";
    alertes.push({
      code: "extension_faille",
      niveau: pire.gravite === null || pire.gravite >= 7 ? "urgent" : "attention",
      message: `Faille connue dans ${e.nom} ${e.version}${touchees.length > 1 ? ` (${touchees.length} failles)` : ""} : ${pire.titre}${pire.gravite !== null ? ` — gravité ${String(pire.gravite).replace(".", ",")}/10` : ""} ; ${correctif}.`,
    });
  }
  const enRetard = d.extensions.filter((e) => e.annuaire === "present" && comparerVersions(e.version, e.derniereVersion) === -1);
  if (enRetard.length)
    alertes.push({ code: "extensions_retard", niveau: "attention", message: `${pluriel(enRetard.length, "extension")} à mettre à jour : ${enRetard.map((e) => e.nom).join(", ")}.` });

  // Informations à revérifier.
  if (!p.verifieLe) alertes.push({ code: "fiche_a_verifier", niveau: "attention", message: "Fiche technique jamais vérifiée." });
  else if (jours(p.verifieLe, d.aujourdhui) > d.delaiJours)
    alertes.push({ code: "fiche_a_verifier", niveau: "attention", message: `Fiche technique à revérifier (dernière vérification le ${dateFr(p.verifieLe)}).` });
  if (p.derniereSauvegardeVerifiee && jours(p.derniereSauvegardeVerifiee, d.aujourdhui) > d.delaiJours)
    alertes.push({ code: "sauvegarde_ancienne", niveau: "attention", message: `Dernière sauvegarde vérifiée le ${dateFr(p.derniereSauvegardeVerifiee)} : à contrôler.` });

  const ordre: Record<NiveauAlerte, number> = { urgent: 0, attention: 1, info: 2 };
  return alertes.sort((a, b) => ordre[a.niveau] - ordre[b.niveau]);
}
