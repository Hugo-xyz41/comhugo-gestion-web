import type { Formule } from "@/lib/metier/formules";
import type { TypeSite } from "@/lib/metier/libelles";
import { formaterMontant } from "@/lib/metier/montants";

/**
 * Picto de chaque niveau dans les listes de choix (une liste déroulante n'affiche pas d'image) :
 * bouclier pour l'Essentielle, pinceau pour la Classique, fusée pour la Premium — vitrine comme e-commerce.
 */
export const PICTOS_NIVEAU: Record<number, string> = { 1: "🛡️", 2: "🖌️", 3: "🚀" };

/** Formules proposées : celles du type du site (toutes si le type est « autre » ou à préciser), plus celle déjà choisie. */
export function optionsFormules(formules: Formule[], typeSite: TypeSite | null, dejaChoisie: string | null = null) {
  return formules
    .filter((f) => !typeSite || typeSite === "autre" || f.typeSite === typeSite || f.id === dejaChoisie)
    .map((f) => ({
      valeur: f.id,
      libelle: `${PICTOS_NIVEAU[f.niveau] ? `${PICTOS_NIVEAU[f.niveau]} ` : ""}${f.nom}${f.prix !== null ? ` — ${formaterMontant(f.prix)} HT` : f.aCompleter ? " (à compléter)" : ""}`,
    }));
}
