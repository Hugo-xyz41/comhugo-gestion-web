/** Libellés partagés entre le serveur et les formulaires (aucune dépendance serveur ici). */

export const STATUTS_CLIENT = {
  actif: "Actif",
  prospect: "Prospect",
  inactif: "Inactif",
  ancien: "Ancien client",
} as const;
export type StatutClient = keyof typeof STATUTS_CLIENT;

export const TYPES_DEBUT = { creation: "Création", reprise: "Reprise" } as const;
export type TypeDebut = keyof typeof TYPES_DEBUT;
