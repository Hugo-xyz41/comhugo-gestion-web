import { randomUUID } from "node:crypto";
import { z } from "zod";
import { journaliser } from "@/lib/auth/commun";
import { executer, lignes, type Requetable } from "@/lib/db";
import { aujourdhuiParis, joursEntre } from "./dates";
import { analyser, dateValide, echec, estUuid, texteLibre, type Auteur, type ResultatMetier } from "./validation";

/**
 * Mises à jour complètes d'un site, cochées à la main par Hugo (« Site entièrement mis à jour »).
 * Chaque mise à jour est conservée (date et note) : la fiche du site affiche la dernière et l'historique.
 */

export type MiseAJour = { id: string; faiteLe: string; note: string | null; enregistreeLe: Date };

const schema = (aujourdhui: string) =>
  z.object({
    confirme: z.literal("oui", { errorMap: () => ({ message: "Cochez « Site entièrement mis à jour » pour enregistrer." }) }),
    date: z
      .string()
      .trim()
      .refine((v) => v === "" || dateValide(v), "Date invalide.")
      .refine((v) => v === "" || v <= aujourdhui, "La date ne peut pas être dans le futur.")
      .refine((v) => v === "" || v >= "2000-01-01", "Date invalide.")
      .transform((v) => v || aujourdhui),
    note: texteLibre(2000),
  });

export async function enregistrerMiseAJour(
  base: Requetable,
  siteId: string,
  donnees: Record<string, unknown>,
  auteur: Auteur,
  aujourdhui = aujourdhuiParis(),
): Promise<ResultatMetier<{ id: string }>> {
  if (!estUuid(siteId)) return echec("Site introuvable.");
  const [site] = await lignes<{ name: string; client_id: string; archived_at: Date | null }>(base, "SELECT name, client_id, archived_at FROM sites WHERE id = ?", [siteId]);
  if (!site) return echec("Site introuvable.");
  if (site.archived_at) return echec("Ce site est archivé.");
  const analyse = analyser(schema(aujourdhui), donnees);
  if (!analyse.ok) return analyse;
  const v = analyse.valeurs;
  const id = randomUUID();
  await executer(base, "INSERT INTO site_updates (id, site_id, done_on, note, created_by, created_at) VALUES (?, ?, ?, ?, ?, UTC_TIMESTAMP(3))", [
    id, siteId, v.date, v.note, auteur.userId,
  ]);
  await journaliser(base, { ...auteur, action: "site_mis_a_jour", entite: { type: "site", id: siteId }, details: { libelle: `${site.name} entièrement mis à jour le ${v.date}`, client_id: site.client_id, date: v.date } });
  return { ok: true, id };
}

export async function listerMisesAJour(base: Requetable, siteId: string, limite = 20): Promise<MiseAJour[]> {
  if (!estUuid(siteId)) return [];
  const resultat = await lignes<{ id: string; done_on: string; note: string | null; created_at: Date }>(
    base,
    `SELECT id, DATE_FORMAT(done_on, '%Y-%m-%d') AS done_on, note, created_at FROM site_updates WHERE site_id = ?
      ORDER BY done_on DESC, created_at DESC LIMIT ${Math.max(1, Math.min(200, limite))}`,
    [siteId],
  );
  return resultat.map((l) => ({ id: l.id, faiteLe: l.done_on, note: l.note, enregistreeLe: l.created_at }));
}

/** « aujourd'hui », « hier », « il y a 12 jours ». */
export function ancienneteMiseAJour(faiteLe: string, aujourdhui = aujourdhuiParis()): string {
  const jours = joursEntre(faiteLe, aujourdhui);
  return jours <= 0 ? "aujourd'hui" : jours === 1 ? "hier" : `il y a ${jours} jours`;
}
