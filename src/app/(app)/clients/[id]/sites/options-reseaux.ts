import type { Site } from "@/lib/metier/sites";

/** Sites du client qui peuvent être le site principal d'un réseau multisite (ni archivés, ni déjà rattachés, ni le site modifié). */
export function optionsReseaux(sites: Site[], saufId: string | null = null) {
  return sites
    .filter((s) => !s.archiveLe && !s.reseau && s.id !== saufId)
    .map((s) => ({ valeur: s.id, libelle: `Oui, dans le réseau de « ${s.nom} »` }));
}
