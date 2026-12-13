import { z } from "zod";
import { journaliser } from "@/lib/auth/commun";
import { executer, lignes, type Requetable } from "@/lib/db";
import type { TailleFormule } from "./libelles";
import { parserMontant } from "./montants";
import { analyser, champsModifies, echec, estUuid, texteLibre, type Auteur, type ResultatMetier } from "./validation";

/** Catalogue des formules de maintenance : 4 tailles de site × 3 niveaux, noms fixes, contenu modifiable par Hugo. */

export type Formule = {
  id: string;
  code: string;
  typeSite: "vitrine" | "ecommerce";
  taille: TailleFormule;
  niveau: number;
  nom: string;
  description: string | null;
  prix: number | null;
  inclus: string | null;
  conditions: string | null;
  /** Résumé court affiché dans l'e-mail de rappel (liste des formules proposées). */
  resume: string | null;
  modifieLe: Date;
  /** Vrai tant que Hugo n'a rien saisi. */
  aCompleter: boolean;
};

type Ligne = {
  id: string;
  code: string;
  site_type: "vitrine" | "ecommerce";
  size: TailleFormule;
  level: number;
  name: string;
  description: string | null;
  annual_price_cents: number | null;
  included: string | null;
  conditions: string | null;
  email_summary: string | null;
  created_at: Date;
  updated_at: Date;
};

const versFormule = (l: Ligne): Formule => ({
  id: l.id,
  code: l.code,
  typeSite: l.site_type,
  taille: l.size,
  niveau: Number(l.level),
  nom: l.name,
  description: l.description,
  prix: l.annual_price_cents === null ? null : Number(l.annual_price_cents),
  inclus: l.included,
  conditions: l.conditions,
  resume: l.email_summary,
  modifieLe: l.updated_at,
  aCompleter: !l.description && l.annual_price_cents === null && !l.included && !l.conditions,
});

export async function listerFormules(base: Requetable): Promise<Formule[]> {
  const resultat = await lignes<Ligne>(base, "SELECT * FROM maintenance_plans ORDER BY FIELD(size, 'standard', 'importante', 'petite', 'grosse'), level");
  return resultat.map(versFormule);
}

export async function lireFormule(base: Requetable, id: string): Promise<Formule | null> {
  if (!estUuid(id)) return null;
  const [ligne] = await lignes<Ligne>(base, "SELECT * FROM maintenance_plans WHERE id = ?", [id]);
  return ligne ? versFormule(ligne) : null;
}

const schemaFormule = z.object({
  description: texteLibre(5000),
  prix: z
    .string()
    .trim()
    .refine((v) => v === "" || parserMontant(v) !== null, "Montant invalide (exemple : 480 ou 480,00).")
    .transform((v) => (v === "" ? null : parserMontant(v))),
  inclus: texteLibre(10000),
  conditions: texteLibre(10000),
  resume: texteLibre(2000),
});

export async function modifierFormule(
  base: Requetable,
  id: string,
  donnees: Record<string, unknown>,
  auteur: Auteur,
): Promise<ResultatMetier> {
  const formule = await lireFormule(base, id);
  if (!formule) return echec("Formule introuvable.");
  // Résumé absent de la saisie : celui enregistré est conservé.
  const analyse = analyser(schemaFormule, { resume: formule.resume ?? "", ...donnees });
  if (!analyse.ok) return analyse;
  const v = analyse.valeurs;
  const modifies = champsModifies(formule, v);
  if (modifies.length === 0) return { ok: true };
  await executer(
    base,
    `UPDATE maintenance_plans SET description = ?, annual_price_cents = ?, included = ?, conditions = ?, email_summary = ?, updated_at = UTC_TIMESTAMP(3)
      WHERE id = ?`,
    [v.description, v.prix, v.inclus, v.conditions, v.resume, id],
  );
  await journaliser(base, {
    ...auteur,
    action: "formule_modifiee",
    entite: { type: "formule", id },
    details: { libelle: formule.nom, champs: modifies },
  });
  return { ok: true };
}
