import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { executer, lignes, type Requetable } from "@/lib/db";
import { estUuid } from "./validation";

/**
 * Pièces jointes (devis signés, contrats) : PDF uniquement, 10 Mo au maximum, stockées HORS du dossier public
 * (~/comhugo-gestion/shared/fichiers, compris dans les sauvegardes) sous un nom aléatoire, et servies
 * seulement après contrôle de la session (route /fichiers/[id]).
 */

export const TAILLE_MAXIMUM = 10 * 1024 * 1024;

export function dossierFichiers(): string {
  return process.env.FICHIERS_DIR || path.join(process.env.HOME ?? "", "comhugo-gestion", "shared", "fichiers");
}

export type PieceJointe = { id: string; nom: string; taille: number; typeMime: string };

/** Vérifie qu'un fichier envoyé est un vrai PDF raisonnable. Renvoie un message d'erreur, ou null. */
export async function controlerPdf(fichier: File): Promise<string | null> {
  if (fichier.size === 0) return "Le fichier est vide.";
  if (fichier.size > TAILLE_MAXIMUM) return "Le fichier dépasse 10 Mo.";
  const debut = Buffer.from(await fichier.slice(0, 5).arrayBuffer()).toString("latin1");
  if (debut !== "%PDF-") return "Seuls les fichiers PDF sont acceptés.";
  return null;
}

/** Nom affiché : sans chemin ni caractères de contrôle. */
export function nettoyerNom(nom: string): string {
  const base = nom.split(/[\\/]/).pop() ?? "";
  const propre = base.replace(/[\u0000-\u001f\u007f"<>|]/g, "").trim().slice(0, 200);
  return propre || "document.pdf";
}

export async function enregistrerPdf(
  base: Requetable,
  fichier: File,
  entite: { type: string; id: string },
  userId: string | null,
): Promise<{ ok: true; id: string } | { ok: false; erreur: string }> {
  const probleme = await controlerPdf(fichier);
  if (probleme) return { ok: false, erreur: probleme };
  const contenu = Buffer.from(await fichier.arrayBuffer());
  const id = randomUUID();
  const nomStocke = `${randomUUID()}.pdf`;
  const dossier = dossierFichiers();
  await mkdir(dossier, { recursive: true, mode: 0o700 });
  await writeFile(path.join(dossier, nomStocke), contenu, { mode: 0o600, flag: "wx" });
  await executer(
    base,
    `INSERT INTO attachments (id, entity_type, entity_id, original_name, stored_name, mime_type, size_bytes, sha256, created_by, created_at)
     VALUES (?, ?, ?, ?, ?, 'application/pdf', ?, ?, ?, UTC_TIMESTAMP(3))`,
    [id, entite.type, entite.id, nettoyerNom(fichier.name), nomStocke, contenu.length, createHash("sha256").update(contenu).digest("hex"), userId],
  );
  return { ok: true, id };
}

/** Contenu d'une pièce jointe (la session doit avoir été vérifiée avant). */
export async function lirePieceJointe(base: Requetable, id: string): Promise<(PieceJointe & { contenu: Buffer }) | null> {
  if (!estUuid(id)) return null;
  const [ligne] = await lignes<{ original_name: string; stored_name: string; mime_type: string; size_bytes: number; sha256: string }>(
    base,
    "SELECT original_name, stored_name, mime_type, size_bytes, sha256 FROM attachments WHERE id = ?",
    [id],
  );
  if (!ligne || !/^[0-9a-f-]{36}\.pdf$/.test(ligne.stored_name)) return null;
  const contenu = await readFile(path.join(dossierFichiers(), ligne.stored_name)).catch(() => null);
  if (!contenu || createHash("sha256").update(contenu).digest("hex") !== ligne.sha256) return null;
  return { id, nom: ligne.original_name, taille: Number(ligne.size_bytes), typeMime: ligne.mime_type, contenu };
}
