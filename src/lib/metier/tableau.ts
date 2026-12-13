import type { Requetable } from "@/lib/db";
import { NOMS_MOIS } from "./calendrier";
import { aujourdhuiParis } from "./dates";
import { listerPrestations, type Prestation } from "./prestations";
import type { EtatPeriode } from "./renouvellements";
import { listerSites, type Site } from "./sites";
import { listerInterventions, type Intervention } from "./technique";

/**
 * Vue en fiches : une fiche par site, rangée dans la colonne du mois de sa prochaine échéance
 * (la plus proche parmi ses prestations en cours, quelle que soit l'année), puis « Hors suivi » et « Archivés ».
 * Le classement découle des dates : rien ne se déplace à la main.
 */

export type LignePrestationFiche = { id: string; libelle: string; debut: string; echeance: string; etat: EtatPeriode };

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

/** Couleur de l'échéance sur la fiche. */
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

  for (const site of sites) {
    const lignes = prestations
      .filter((p) => p.siteId === site.id && p.periode && p.etat && p.etat.code !== "resilie")
      .map((p) => ({ id: p.id, libelle: p.libelle, debut: p.periode!.debut, echeance: p.periode!.echeance, etat: p.etat!, ht: p.periode!.ht }))
      .sort((a, b) => a.echeance.localeCompare(b.echeance));
    const alertes = interventions.find((i) => i.siteId === site.id)?.alertes.filter((a) => a.code !== "fiche_vide") ?? [];
    const fiche: FicheTableau = {
      site,
      prestations: lignes.map(({ ht: _ht, ...l }) => l),
      principale: lignes[0] ? { id: lignes[0].id, libelle: lignes[0].libelle, debut: lignes[0].debut, echeance: lignes[0].echeance, etat: lignes[0].etat } : null,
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
