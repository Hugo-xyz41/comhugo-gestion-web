import { z } from "zod";

/**
 * Contenu du rapport complet d'un audit SEO : la même structure sert pour la base de données et le rapport interactif.
 * Tout est calculé à partir de ce qui a été réellement lu sur le site (aucune IA payante).
 * Textes simples : seuls **gras** et `code` sont mis en forme à l'affichage (tout le reste est échappé).
 */

const texte = (max: number) => z.string().max(max);

export const schemaBloc = z.discriminatedUnion("k", [
  z.object({ k: z.literal("swap"), before: texte(2000), after: texte(2000) }),
  z.object({ k: z.literal("text"), label: texte(200), text: texte(4000) }),
  z.object({ k: z.literal("code"), label: texte(200), code: texte(12_000) }),
  z.object({ k: z.literal("steps"), steps: z.array(texte(1000)).max(15) }),
]);
export type Bloc = z.infer<typeof schemaBloc>;

export const schemaCorrectif = z.object({
  id: texte(20),
  type: z.enum(["fix", "check"]),
  prio: z.enum(["urgent", "important", "bonus"]),
  cat: texte(40),
  title: texte(200),
  where: texte(500),
  why: texte(1500),
  blocks: z.array(schemaBloc).max(20),
});
export type Correctif = z.infer<typeof schemaCorrectif>;

export const schemaOptimisation = z.object({
  id: texte(20),
  impact: z.number().int().min(1).max(3),
  effort: z.number().int().min(1).max(3),
  title: texte(200),
  why: texte(2000),
  how: texte(3000),
  blocks: z.array(schemaBloc).max(20),
  /** Afficher sous cette carte les propositions de titres et descriptions. */
  titres: z.boolean(),
  /** Afficher sous cette carte les blocs de données structurées. */
  donnees: z.boolean(),
});
export type Optimisation = z.infer<typeof schemaOptimisation>;

export const schemaTitre = z.object({
  page: texte(300),
  cur: texte(500),
  new: texte(200),
  curd: texte(1000),
  newd: texte(400),
});
export type PropositionTitre = z.infer<typeof schemaTitre>;

export const schemaDonnee = z.object({ label: texte(100), page: texte(300), code: texte(12_000), note: texte(500) });
export type BlocDonnees = z.infer<typeof schemaDonnee>;

export const schemaPositif = z.object({ title: texte(120), detail: texte(600) });
export type Positif = z.infer<typeof schemaPositif>;

const note = z.number().int().min(0).max(100).nullable();

export const schemaContenu = z.object({
  version: z.literal(1),
  site: z.object({ nom: texte(200), url: texte(500) }),
  date: z.string(),
  pages: z.array(texte(2048)),
  constructeur: z.string().nullable(),
  resume: texte(1500),
  items: z.array(schemaCorrectif),
  seo: z.array(schemaOptimisation),
  titles: z.array(schemaTitre),
  donnees: z.array(schemaDonnee),
  good: z.array(schemaPositif),
  notes: z.object({ globale: note, technique: note, editorial: note, performance: note }),
  /** Ce qui n'a pas pu être vérifié (correcteur indisponible…), affiché en bas du rapport. */
  remarques: z.array(texte(500)),
});
export type ContenuAudit = z.infer<typeof schemaContenu>;
