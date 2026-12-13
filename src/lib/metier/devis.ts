import { randomUUID } from "node:crypto";
import type { Pool } from "mysql2/promise";
import { z } from "zod";
import { journaliser } from "@/lib/auth/commun";
import { executer, lignes, transaction, type Requetable } from "@/lib/db";
import { enregistrerPdf } from "./fichiers";
import type { EtapePeriode } from "./libelles";
import { parserMontant } from "./montants";
import { lirePeriode, lirePrestation } from "./prestations";
import { actualiserRappels } from "./rappels";
import { analyser, champsModifies, dateFacultative, echec, estUuid, MESSAGE_CORRECTIONS, texteLibre, type Auteur, type ResultatMetier } from "./validation";

/**
 * Devis de renouvellement d'une période. La signature est enregistrée à la main par Hugo,
 * avec si besoin le PDF du devis signé. L'étape de la période suit automatiquement (sans jamais reculer).
 */

export type Devis = {
  id: string;
  periodeId: string;
  numero: string;
  ht: number | null;
  envoyeLe: string | null;
  signeLe: string | null;
  pieceId: string | null;
  pieceNom: string | null;
  notes: string | null;
};

type Ligne = {
  id: string;
  period_id: string;
  number: string;
  price_ht_cents: number | null;
  sent_on: string | null;
  signed_on: string | null;
  attachment_id: string | null;
  attachment_name: string | null;
  notes: string | null;
};

const versDevis = (l: Ligne): Devis => ({
  id: l.id,
  periodeId: l.period_id,
  numero: l.number,
  ht: l.price_ht_cents === null ? null : Number(l.price_ht_cents),
  envoyeLe: l.sent_on,
  signeLe: l.signed_on,
  pieceId: l.attachment_id,
  pieceNom: l.attachment_name,
  notes: l.notes,
});

const SELECTION = `SELECT q.*, a.original_name AS attachment_name FROM quotes q LEFT JOIN attachments a ON a.id = q.attachment_id`;

export async function listerDevisPrestation(base: Requetable, prestationId: string): Promise<Devis[]> {
  const resultat = await lignes<Ligne>(
    base,
    `${SELECTION} JOIN service_periods p ON p.id = q.period_id WHERE p.service_id = ? ORDER BY q.created_at`,
    [prestationId],
  );
  return resultat.map(versDevis);
}

export async function lireDevis(base: Requetable, id: string): Promise<Devis | null> {
  if (!estUuid(id)) return null;
  const [ligne] = await lignes<Ligne>(base, `${SELECTION} WHERE q.id = ?`, [id]);
  return ligne ? versDevis(ligne) : null;
}

const schemaDevis = z
  .object({
    numero: z.string().trim().min(1, "Indiquez le numéro du devis.").max(50, "50 caractères au maximum."),
    ht: z
      .string()
      .trim()
      .refine((v) => v === "" || parserMontant(v) !== null, "Montant invalide (exemple : 120 ou 120,50).")
      .transform((v) => (v === "" ? null : parserMontant(v))),
    envoye_le: dateFacultative,
    signe_le: dateFacultative,
    notes: texteLibre(5000),
  })
  .superRefine((v, ctx) => {
    if (v.envoye_le && v.signe_le && v.signe_le < v.envoye_le)
      ctx.addIssue({ code: "custom", path: ["signe_le"], message: "La signature ne peut pas précéder l'envoi." });
  });

/** Étape atteinte grâce au devis ; on n'en revient jamais en arrière (confirmé et résilié restent tels quels). */
function etapeSuivante(actuelle: EtapePeriode, devis: { envoye_le: string | null; signe_le: string | null }): EtapePeriode {
  if (devis.signe_le && ["en_cours", "a_preparer", "devis_envoye"].includes(actuelle)) return "devis_signe";
  if (devis.envoye_le && ["en_cours", "a_preparer"].includes(actuelle)) return "devis_envoye";
  return actuelle;
}

async function contexte(base: Requetable, periodeId: string) {
  const periode = await lirePeriode(base, periodeId);
  if (!periode) return { erreur: "Période introuvable." } as const;
  const prestation = (await lirePrestation(base, periode.prestationId))!;
  if (prestation.clientArchive || prestation.siteArchive || prestation.archiveLe)
    return { erreur: "Cette prestation (ou son site, son client) est archivée : restaurez-la pour modifier ses devis." } as const;
  return { periode, prestation } as const;
}

async function numeroPris(base: Requetable, numero: string, saufId: string | null) {
  const [doublon] = await lignes<{ id: string }>(base, "SELECT id FROM quotes WHERE number = ? AND id <> ? LIMIT 1", [numero, saufId ?? ""]);
  return Boolean(doublon);
}

export async function creerDevis(
  base: Pool,
  periodeId: string,
  donnees: Record<string, unknown>,
  piece: File | null,
  auteur: Auteur,
): Promise<ResultatMetier<{ id: string }>> {
  const ctx = await contexte(base, periodeId);
  if ("erreur" in ctx) return echec(ctx.erreur!);
  const analyse = analyser(schemaDevis, donnees);
  if (!analyse.ok) return analyse;
  const v = analyse.valeurs;
  if (await numeroPris(base, v.numero, null)) return echec(MESSAGE_CORRECTIONS, { numero: "Ce numéro de devis est déjà enregistré." });

  const id = randomUUID();
  const resultat = await transaction(base, async (cx) => {
    let pieceId: string | null = null;
    if (piece) {
      const enregistre = await enregistrerPdf(cx, piece, { type: "devis", id }, auteur.userId);
      if (!enregistre.ok) return echec(MESSAGE_CORRECTIONS, { piece: enregistre.erreur });
      pieceId = enregistre.id;
    }
    await executer(
      cx,
      `INSERT INTO quotes (id, period_id, number, price_ht_cents, sent_on, signed_on, attachment_id, notes, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, UTC_TIMESTAMP(3), UTC_TIMESTAMP(3))`,
      [id, periodeId, v.numero, v.ht, v.envoye_le, v.signe_le, pieceId, v.notes],
    );
    await suivreEtape(cx, ctx.periode.id, ctx.periode.etape, v);
    await journaliser(cx, {
      ...auteur,
      action: "devis_cree",
      entite: { type: "devis", id },
      details: { libelle: `${v.numero} (${ctx.prestation.libelle})`, client_id: ctx.prestation.clientId, service_id: ctx.prestation.id },
    });
    return { ok: true as const, id };
  });
  if (resultat.ok) await actualiserRappels(base, { periodeId });
  return resultat;
}

export async function modifierDevis(
  base: Pool,
  id: string,
  donnees: Record<string, unknown>,
  piece: File | null,
  auteur: Auteur,
): Promise<ResultatMetier> {
  const devis = await lireDevis(base, id);
  if (!devis) return echec("Devis introuvable.");
  const ctx = await contexte(base, devis.periodeId);
  if ("erreur" in ctx) return echec(ctx.erreur!);
  const analyse = analyser(schemaDevis, donnees);
  if (!analyse.ok) return analyse;
  const v = analyse.valeurs;
  if (await numeroPris(base, v.numero, id)) return echec(MESSAGE_CORRECTIONS, { numero: "Ce numéro de devis est déjà enregistré." });

  const avant = { numero: devis.numero, ht: devis.ht, envoye_le: devis.envoyeLe, signe_le: devis.signeLe, notes: devis.notes };
  const modifies = champsModifies(avant, v);
  if (modifies.length === 0 && !piece) return { ok: true };
  const resultat = await transaction(base, async (cx) => {
    let pieceId = devis.pieceId;
    if (piece) {
      // L'ancien fichier est conservé (rien n'est supprimé) ; le devis pointe vers le nouveau.
      const enregistre = await enregistrerPdf(cx, piece, { type: "devis", id }, auteur.userId);
      if (!enregistre.ok) return echec(MESSAGE_CORRECTIONS, { piece: enregistre.erreur });
      pieceId = enregistre.id;
      modifies.push("piece");
    }
    await executer(
      cx,
      `UPDATE quotes SET number = ?, price_ht_cents = ?, sent_on = ?, signed_on = ?, attachment_id = ?, notes = ?,
              updated_at = UTC_TIMESTAMP(3) WHERE id = ?`,
      [v.numero, v.ht, v.envoye_le, v.signe_le, pieceId, v.notes, id],
    );
    await suivreEtape(cx, ctx.periode.id, ctx.periode.etape, v);
    await journaliser(cx, {
      ...auteur,
      action: "devis_modifie",
      entite: { type: "devis", id },
      details: { libelle: `${v.numero} (${ctx.prestation.libelle})`, client_id: ctx.prestation.clientId, service_id: ctx.prestation.id, champs: modifies },
    });
    return { ok: true as const };
  });
  if (resultat.ok) await actualiserRappels(base, { periodeId: devis.periodeId });
  return resultat;
}

async function suivreEtape(base: Requetable, periodeId: string, actuelle: EtapePeriode, v: { envoye_le: string | null; signe_le: string | null }) {
  const nouvelle = etapeSuivante(actuelle, v);
  if (nouvelle !== actuelle)
    await executer(base, "UPDATE service_periods SET stage = ?, updated_at = UTC_TIMESTAMP(3) WHERE id = ?", [nouvelle, periodeId]);
}
