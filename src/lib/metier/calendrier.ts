import { ajouterJours, ajouterMois, jourSemaine } from "./dates";

/** Découpage du calendrier des renouvellements (vues mois, trimestre, année), en dates pures. */

export type Vue = "mois" | "trimestre" | "annee";
export const VUES: Record<Vue, string> = { mois: "Mois", trimestre: "Trimestre", annee: "Année" };
export const NOMS_MOIS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];

export type Plage = {
  vue: Vue;
  /** Premier et dernier jour affichés (inclus). */
  debut: string;
  fin: string;
  /** Premier jour de chaque mois de la plage. */
  mois: string[];
  titre: string;
  /** Ancre (AAAA-MM) des plages précédente et suivante. */
  precedente: string;
  suivante: string;
};

export const estVue = (v: unknown): v is Vue => typeof v === "string" && v in VUES;

/** « 2027-03 » → 1er mars 2027 ; toute saisie invalide donne le mois en cours. */
export function lireAncre(saisie: unknown, aujourdhui: string): string {
  if (typeof saisie === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(saisie)) {
    const annee = Number(saisie.slice(0, 4));
    if (annee >= 1990 && annee <= 2100) return `${saisie}-01`;
  }
  return `${aujourdhui.slice(0, 7)}-01`;
}

export const nomMois = (premier: string, avecAnnee = true) =>
  `${NOMS_MOIS[Number(premier.slice(5, 7)) - 1]}${avecAnnee ? ` ${premier.slice(0, 4)}` : ""}`;

export function plage(vue: Vue, ancre: string): Plage {
  const annee = ancre.slice(0, 4);
  const mois = Number(ancre.slice(5, 7));
  let premier: string;
  let nombre: number;
  let titre: string;
  if (vue === "mois") {
    premier = ancre;
    nombre = 1;
    titre = nomMois(ancre);
    titre = titre.charAt(0).toUpperCase() + titre.slice(1);
  } else if (vue === "trimestre") {
    const t = Math.floor((mois - 1) / 3);
    premier = `${annee}-${String(t * 3 + 1).padStart(2, "0")}-01`;
    nombre = 3;
    titre = `${t + 1}${t === 0 ? "er" : "e"} trimestre ${annee}`;
  } else {
    premier = `${annee}-01-01`;
    nombre = 12;
    titre = `Année ${annee}`;
  }
  const liste = Array.from({ length: nombre }, (_, i) => ajouterMois(premier, i));
  return {
    vue,
    debut: premier,
    fin: ajouterJours(ajouterMois(premier, nombre), -1),
    mois: liste,
    titre,
    precedente: ajouterMois(premier, -nombre).slice(0, 7),
    suivante: ajouterMois(premier, nombre).slice(0, 7),
  };
}

/** Semaines (lundi → dimanche) couvrant un mois ; les jours hors du mois sont null. */
export function semainesDuMois(premier: string): (string | null)[][] {
  const dernier = ajouterJours(ajouterMois(premier, 1), -1);
  const jours: (string | null)[] = Array.from({ length: jourSemaine(premier) }, () => null);
  for (let d = premier; d <= dernier; d = ajouterJours(d, 1)) jours.push(d);
  while (jours.length % 7) jours.push(null);
  return Array.from({ length: jours.length / 7 }, (_, i) => jours.slice(i * 7, i * 7 + 7));
}
