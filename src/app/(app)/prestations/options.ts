import type { Formule } from "@/lib/metier/formules";
import type { TypeSite } from "@/lib/metier/libelles";
import { formaterMontant } from "@/lib/metier/montants";

/** Formules proposées : celles du type du site (toutes si le type est « autre » ou à préciser), plus celle déjà choisie. */
export function optionsFormules(formules: Formule[], typeSite: TypeSite | null, dejaChoisie: string | null = null) {
  return formules
    .filter((f) => !typeSite || typeSite === "autre" || f.typeSite === typeSite || f.id === dejaChoisie)
    .map((f) => ({
      valeur: f.id,
      libelle: `${f.nom}${f.prix !== null ? ` — ${formaterMontant(f.prix)} HT` : f.aCompleter ? " (à compléter)" : ""}`,
    }));
}
