import type { Requetable } from "@/lib/db";
import { NOMS_MOIS } from "./calendrier";
import { aujourdhuiParis } from "./dates";
import { inclutHebergement, inclutMaintenance, type TypePrestation } from "./libelles";
import { listerPrestations, type Prestation } from "./prestations";
import type { EtatPeriode } from "./renouvellements";
import { listerSites, type Site } from "./sites";
import { listerInterventions, type Intervention } from "./technique";

/**
 * Vue en fiches : une fiche par site, rangée dans la colonne du mois de sa prochaine échéance
 * (la plus proche parmi ses prestations en cours, quelle que soit l'année), puis « Hors suivi » et « Archivés ».
 * Le classement découle des dates : rien ne se déplace à la main.
 */

export type LignePrestationFiche = { id: string; type: TypePrestation; libelle: string; debut: string; echeance: string; etat: EtatPeriode };

/** Code couleur des échéances : hébergement (et domaine) en vert, maintenance en bleu canard, les deux pour la formule complète. */
export type CategorieEcheance = "hebergement" | "complet" | "maintenance" | "autre";
export function categorieEcheance(type: TypePrestation): CategorieEcheance {
  const h = inclutHebergement(type);
  const m = inclutMaintenance(type);
  return h && m ? "complet" : h ? "hebergement" : m ? "maintenance" : "autre";
}

/** Prestations en cours (non résiliées) de chaque site, échéance la plus proche d'abord. */
export function echeancesParSite(prestations: Prestation[]): Map<string, (LignePrestationFiche & { ht: number; niveau: number | null })[]> {
  const parSite = new Map<string, (LignePrestationFiche & { ht: number; niveau: number | null })[]>();
  for (const p of prestations) {
    if (!p.periode || !p.etat || p.etat.code === "resilie") continue;
    const ligne = { id: p.id, type: p.type, libelle: p.libelle, debut: p.periode.debut, echeance: p.periode.echeance, etat: p.etat, ht: p.periode.ht, niveau: p.formuleNiveau };
    parSite.set(p.siteId, [...(parSite.get(p.siteId) ?? []), ligne]);
  }
  for (const l of parSite.values()) l.sort((a, b) => a.echeance.localeCompare(b.echeance));
  return parSite;
}

export type FicheTableau = {
  site: Site;
  prestations: LignePrestationFiche[];
  /** Prestation dont l'échéance est la plus proche (celle qui range la fiche). */
  principale: LignePrestationFiche | null;
  tarifHt: number;
  alertesUrgentes: number;
  alertes: number;
};

export type ColonneTableau = { cle: string; titre: string; mois: number | null; enCours: boolean; fiches: FicheTableau[] };

/** « dans 12 jours », « dans 4 mois », « dépassée depuis 3 jours ». */
export function delaiCourt(jours: number): string {
  if (jours < -1) return `dépassée depuis ${-jours} jours`;
  if (jours === -1) return "dépassée depuis hier";
  if (jours === 0) return "aujourd'hui";
  if (jours === 1) return "demain";
  if (jours <= 60) return `dans ${jours} jours`;
  return `dans ${Math.round(jours / 30.4)} mois`;
}

/** Urgence de l'échéance : rouge (dépassée ou en alerte), orange (moins de 60 jours), vert (renouvellement réglé), neutre. */
export function tonEcheance(etat: EtatPeriode): "rouge" | "orange" | "vert" | "neutre" {
  if (etat.code === "expire" || etat.alerte) return "rouge";
  if (etat.regle || etat.code === "devis_signe") return "vert";
  if (etat.joursAvantEcheance <= 60) return "orange";
  return "neutre";
}

export function construireTableau(
  sites: Site[],
  prestations: Prestation[],
  interventions: Intervention[],
  aujourdhui: string,
): ColonneTableau[] {
  const moisCourant = Number(aujourdhui.slice(5, 7));
  const colonnes: ColonneTableau[] = NOMS_MOIS.map((nom, i) => ({
    cle: `mois-${i + 1}`,
    titre: nom.charAt(0).toUpperCase() + nom.slice(1),
    mois: i + 1,
    enCours: i + 1 === moisCourant,
    fiches: [],
  }));
  const horsSuivi: ColonneTableau = { cle: "hors-suivi", titre: "Hors suivi", mois: null, enCours: false, fiches: [] };
  const archives: ColonneTableau = { cle: "archives", titre: "Archivés", mois: null, enCours: false, fiches: [] };

  const parSite = echeancesParSite(prestations);
  const presents = new Set(sites.map((s) => s.id));
  for (const site of sites) {
    const lignes = parSite.get(site.id) ?? [];
    // Réseau multisite : la fiche du site principal vaut pour tout le réseau (son échéance est commune).
    if (site.reseau && !site.archiveLe && lignes.length === 0 && presents.has(site.reseau)) continue;
    const alertes = interventions.find((i) => i.siteId === site.id)?.alertes.filter((a) => a.code !== "fiche_vide") ?? [];
    const lignesFiche = lignes.map(({ ht: _ht, ...l }) => l);
    const fiche: FicheTableau = {
      site,
      prestations: lignesFiche,
      principale: lignesFiche[0] ?? null,
      tarifHt: lignes.reduce((total, l) => total + l.ht, 0),
      alertesUrgentes: alertes.filter((a) => a.niveau === "urgent").length,
      alertes: alertes.length,
    };
    if (site.archiveLe || site.clientArchive) archives.fiches.push(fiche);
    else if (!fiche.principale) horsSuivi.fiches.push(fiche);
    else colonnes[Number(fiche.principale.echeance.slice(5, 7)) - 1].fiches.push(fiche);
  }
  for (const c of colonnes)
    c.fiches.sort((a, b) => a.principale!.echeance.localeCompare(b.principale!.echeance) || a.site.nom.localeCompare(b.site.nom, "fr"));
  for (const c of [horsSuivi, archives]) c.fiches.sort((a, b) => a.site.nom.localeCompare(b.site.nom, "fr"));
  return [...colonnes, horsSuivi, ...(archives.fiches.length ? [archives] : [])];
}

export async function lireTableau(base: Requetable, options: { archives?: boolean } = {}): Promise<ColonneTableau[]> {
  const aujourdhui = aujourdhuiParis();
  const [sites, prestations, interventions] = await Promise.all([
    listerSites(base, { archives: options.archives }),
    listerPrestations(base, {}, aujourdhui),
    listerInterventions(base),
  ]);
  return construireTableau(sites, prestations, interventions, aujourdhui);
}
