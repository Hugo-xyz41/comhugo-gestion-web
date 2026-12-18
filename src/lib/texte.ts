/** « Éléphant » → « elephant » : minuscules sans accents, pour comparer des textes. */
export const sansAccents = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

/** « Boulangerie Martin » → « boulangerie-martin » : morceau de nom de fichier sûr (« site » si vide). */
export const pourNomFichier = (t: string) => sansAccents(t).replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "site";
