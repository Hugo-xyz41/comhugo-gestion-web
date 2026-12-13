import { NIVEAUX_FORMULE, type TypePrestation } from "./libelles";
import { formaterMontant } from "./montants";

/**
 * Bloc « offre de renouvellement » de l'e-mail de rappel (variable {{offre_renouvellement}}) :
 * selon la prestation, les formules de maintenance n°1, n°2, n°3 avec leur prix et leur résumé, ou l'hébergement.
 * Le client répond par son choix ; le devis est fait ensuite par Hugo dans son logiciel de facturation.
 * Seules des données saisies dans l'application sont utilisées : un prix ou un résumé absent n'est pas affiché.
 */

export type FormuleProposee = { id: string; niveau: number; prix: number | null; resume: string | null };

export type DonneesOffre = {
  type: TypePrestation;
  libelle: string | null;
  /** Prix HT de la période qui se termine (prix propre au client, remises comprises). */
  prixActuel: number | null;
  formuleActuelle: string | null;
  /** Formules du catalogue pour la même taille de site que la formule actuelle. */
  formules: FormuleProposee[];
};

/** « 480 € HT/an », « 480,50 € HT/an » ; vide si pas de prix. */
export function prixAnnuel(centimes: number | null): string {
  if (centimes === null) return "";
  return `${formaterMontant(centimes).replace(/,00 €$/, " €")} HT/an`;
}

const avecPrix = (titre: string, centimes: number | null) => (centimes === null ? titre : `${titre} : ${prixAnnuel(centimes)}`);

function listeFormules(d: DonneesOffre, prixActuelInclusHebergement: boolean): string {
  return [...d.formules]
    .sort((a, b) => a.niveau - b.niveau)
    .map((f) => {
      const actuelle = f.id === d.formuleActuelle;
      const nom = NIVEAUX_FORMULE[f.niveau as keyof typeof NIVEAUX_FORMULE] ?? `niveau ${f.niveau}`;
      // Formule actuelle : le prix du client (remises comprises), sauf s'il englobe aussi l'hébergement.
      const prix = actuelle && !prixActuelInclusHebergement && d.prixActuel !== null ? d.prixActuel : f.prix;
      const titre = `${avecPrix(`**n°${f.niveau} — Maintenance ${nom}**`, prix)}${actuelle ? " (votre formule actuelle)" : ""}`;
      return f.resume?.trim() ? `${titre}\n${f.resume.trim()}` : titre;
    })
    .join("\n\n");
}

export function offreRenouvellement(d: DonneesOffre): string {
  switch (d.type) {
    case "maintenance":
      if (d.formules.length === 0) return avecPrix("**Maintenance de votre site**", d.prixActuel);
      return `Voici les formules de maintenance proposées pour votre site :\n\n${listeFormules(d, false)}\n\nOPTION : 🌐 Gestion du nom de domaine et de l'hébergement`;
    case "hebergement_domaine_maintenance": {
      const actuel = avecPrix("**Hébergement, nom de domaine et maintenance de votre site**", d.prixActuel);
      if (d.formules.length === 0) return actuel;
      return `${actuel}\n\nVous pouvez aussi changer de niveau de maintenance. Voici les formules proposées (prix de la maintenance seule) :\n\n${listeFormules(d, true)}`;
    }
    case "hebergement":
      return avecPrix("🌐 **Hébergement de votre site**", d.prixActuel);
    case "hebergement_domaine":
      return avecPrix("🌐 **Hébergement et nom de domaine de votre site**", d.prixActuel);
    default:
      return avecPrix(`**${d.libelle?.trim() || "Renouvellement de la prestation"}**`, d.prixActuel);
  }
}
