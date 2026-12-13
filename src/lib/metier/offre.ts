import { NIVEAUX_FORMULE, type TypePrestation } from "./libelles";

/**
 * Bloc « offre de renouvellement » de l'e-mail de rappel (variable {{offre_renouvellement}}) :
 * selon la prestation, les formules de maintenance n°1, n°2, n°3 avec leur résumé, ou l'hébergement.
 * Aucun prix (choix de Hugo) : le prix figure uniquement sur le devis, fait ensuite dans son logiciel de facturation.
 * Seules des données saisies dans l'application sont utilisées : un résumé absent n'est pas affiché.
 */

export type FormuleProposee = { id: string; niveau: number; resume: string | null };

export type DonneesOffre = {
  type: TypePrestation;
  libelle: string | null;
  formuleActuelle: string | null;
  /** Formules du catalogue pour la même taille de site que la formule actuelle. */
  formules: FormuleProposee[];
};

function listeFormules(d: DonneesOffre): string {
  return [...d.formules]
    .sort((a, b) => a.niveau - b.niveau)
    .map((f) => {
      const nom = NIVEAUX_FORMULE[f.niveau as keyof typeof NIVEAUX_FORMULE] ?? `niveau ${f.niveau}`;
      const titre = `**n°${f.niveau} — Maintenance ${nom}**${f.id === d.formuleActuelle ? " (votre formule actuelle)" : ""}`;
      return f.resume?.trim() ? `${titre}\n${f.resume.trim()}` : titre;
    })
    .join("\n\n");
}

export function offreRenouvellement(d: DonneesOffre): string {
  switch (d.type) {
    case "maintenance":
      if (d.formules.length === 0) return "**Maintenance de votre site**";
      return `Voici les formules de maintenance proposées pour votre site :\n\n${listeFormules(d)}\n\nOPTION : 🌐 Gestion du nom de domaine et de l'hébergement`;
    case "hebergement_domaine_maintenance": {
      const actuel = "**Hébergement, nom de domaine et maintenance de votre site**";
      if (d.formules.length === 0) return actuel;
      return `${actuel}\n\nVous pouvez aussi changer de niveau de maintenance. Voici les formules proposées :\n\n${listeFormules(d)}`;
    }
    case "hebergement":
      return "🌐 **Hébergement de votre site**";
    case "hebergement_domaine":
      return "🌐 **Hébergement et nom de domaine de votre site**";
    default:
      return `**${d.libelle?.trim() || "Renouvellement de la prestation"}**`;
  }
}
