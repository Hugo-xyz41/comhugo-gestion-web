/** Couleurs des cases (prix, dates, contrat, devis), les mêmes dans les formulaires et sur la fiche du site. */
export const TEINTES_CASE = {
  prix: { fond: "border-violet-200 bg-violet-50", pastille: "bg-violet-600 text-white", texte: "text-violet-900" },
  debut: { fond: "border-sky-200 bg-sky-50", pastille: "bg-sky-600 text-white", texte: "text-sky-900" },
  fin: { fond: "border-amber-200 bg-amber-50", pastille: "bg-amber-500 text-white", texte: "text-amber-900" },
  contrat: { fond: "border-emerald-200 bg-emerald-50", pastille: "bg-emerald-600 text-white", texte: "text-emerald-900" },
  devis: { fond: "border-rose-200 bg-rose-50", pastille: "bg-rose-500 text-white", texte: "text-rose-900" },
  neutre: { fond: "border-filet bg-fond/60", pastille: "bg-encre text-white", texte: "text-encre" },
} as const;

export type Teinte = keyof typeof TEINTES_CASE;
