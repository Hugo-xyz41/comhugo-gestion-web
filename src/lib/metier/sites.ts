import { randomUUID } from "node:crypto";
import { SQL_VERSION_LOGO } from "./logos";
import { z } from "zod";
import { journaliser } from "@/lib/auth/commun";
import { executer, lignes, type Requetable } from "@/lib/db";
import { clientNonModifiable, nomComplet } from "./contacts";
import {
  analyser,
  champsModifies,
  cleUrl,
  dateFacultative,
  echec,
  estUuid,
  motifRecherche,
  normaliserUrl,
  texteLibre,
  texteObligatoire,
  type Auteur,
  type ResultatMetier,
} from "./validation";

import { TYPES_SITE, type TypeDebut, type TypeSite } from "./libelles";

export { TYPES_DEBUT, TYPES_SITE, type TypeDebut, type TypeSite } from "./libelles";
const LISTE_TYPES_SITE = Object.keys(TYPES_SITE) as [TypeSite, ...TypeSite[]];

const schemaSite = z.object({
  nom: texteObligatoire(200, "Indiquez le nom du site."),
  url: z
    .string()
    .trim()
    .min(1, "Indiquez l'adresse du site.")
    .max(500, "500 caractères au maximum.")
    .transform((v, ctx) => {
      const url = normaliserUrl(v);
      if (!url) {
        ctx.addIssue({ code: "custom", message: "Adresse invalide (exemple : https://www.exemple.fr)." });
        return z.NEVER;
      }
      return url;
    }),
  type_site: z.enum(LISTE_TYPES_SITE, { message: "Choisissez le type de site." }),
  contact_principal: z
    .string()
    .trim()
    .refine((v) => v === "" || estUuid(v), "Contact invalide.")
    .transform((v) => (v === "" ? null : v)),
  date_debut: dateFacultative,
  type_debut: z
    .enum(["", "creation", "reprise"], { message: "Choix invalide." })
    .transform((v) => (v === "" ? null : (v as TypeDebut))),
  notes: texteLibre(5000),
}).superRefine((v, ctx) => {
  if (v.date_debut && !v.type_debut)
    ctx.addIssue({ code: "custom", path: ["type_debut"], message: "Précisez s'il s'agit d'une création ou d'une reprise." });
});

export type ValeursSite = z.output<typeof schemaSite>;

export type Site = Omit<ValeursSite, "type_site"> & {
  /** null : site saisi avant l'ajout du type, à préciser. */
  type_site: TypeSite | null;
  id: string;
  clientId: string;
  clientNom: string;
  clientArchive: boolean;
  contactNom: string | null;
  contactArchive: boolean;
  /** Version du logo (null : pas de logo), pour construire son adresse. */
  logo: string | null;
  /** Une prestation active comprend l'hébergement ou le nom de domaine (repère vert). */
  heberge: boolean;
  archiveLe: Date | null;
  creeLe: Date;
  modifieLe: Date;
};

type LigneSite = {
  id: string;
  client_id: string;
  client_name: string;
  client_archived: number;
  name: string;
  url: string;
  site_type: TypeSite | null;
  main_contact_id: string | null;
  contact_first_name: string | null;
  contact_last_name: string | null;
  contact_archived: number | null;
  hosted: number;
  logo_version: string | null;
  started_on: string | null;
  start_kind: TypeDebut | null;
  notes: string | null;
  archived_at: Date | null;
  created_at: Date;
  updated_at: Date;
};

const SELECTION = `
  SELECT s.*, c.name AS client_name, c.archived_at IS NOT NULL AS client_archived,
         k.first_name AS contact_first_name, k.last_name AS contact_last_name,
         k.archived_at IS NOT NULL AS contact_archived,
         EXISTS (SELECT 1 FROM services sv WHERE sv.site_id = s.id AND sv.archived_at IS NULL
                    AND sv.status <> 'resilie' AND sv.kind LIKE 'hebergement%') AS hosted,
         ${SQL_VERSION_LOGO} AS logo_version
    FROM sites s
    JOIN clients c ON c.id = s.client_id
    LEFT JOIN contacts k ON k.id = s.main_contact_id`;

const versSite = (l: LigneSite): Site => ({
  id: l.id,
  clientId: l.client_id,
  clientNom: l.client_name,
  clientArchive: Boolean(l.client_archived),
  nom: l.name,
  url: l.url,
  type_site: l.site_type,
  contact_principal: l.main_contact_id,
  contactNom: l.contact_last_name ? nomComplet({ prenom: l.contact_first_name, nom: l.contact_last_name }) : null,
  contactArchive: Boolean(l.contact_archived),
  heberge: Boolean(l.hosted),
  logo: l.logo_version,
  date_debut: l.started_on,
  type_debut: l.start_kind,
  notes: l.notes,
  archiveLe: l.archived_at,
  creeLe: l.created_at,
  modifieLe: l.updated_at,
});

export async function lireSite(base: Requetable, id: string): Promise<Site | null> {
  if (!estUuid(id)) return null;
  const [ligne] = await lignes<LigneSite>(base, `${SELECTION} WHERE s.id = ?`, [id]);
  return ligne ? versSite(ligne) : null;
}

export async function listerSitesClient(base: Requetable, clientId: string): Promise<Site[]> {
  const resultat = await lignes<LigneSite>(
    base,
    `${SELECTION} WHERE s.client_id = ? ORDER BY s.archived_at IS NOT NULL, s.name`,
    [clientId],
  );
  return resultat.map(versSite);
}

/** Tous les sites ; ceux des clients archivés sont masqués sauf si `archives` est demandé. */
export async function listerSites(
  base: Requetable,
  filtres: { recherche?: string; archives?: boolean; type?: TypeSite | null } = {},
): Promise<Site[]> {
  const recherche = (filtres.recherche ?? "").trim().slice(0, 100);
  const motif = motifRecherche(recherche);
  const resultat = await lignes<LigneSite>(
    base,
    `${SELECTION}
      WHERE (? = 1 OR (s.archived_at IS NULL AND c.archived_at IS NULL))
        AND (? = '' OR s.site_type = ?)
        AND (? = '' OR s.name LIKE ? OR s.url LIKE ? OR c.name LIKE ?)
      ORDER BY (s.archived_at IS NOT NULL OR c.archived_at IS NOT NULL), s.name
      LIMIT 500`,
    [filtres.archives ? 1 : 0, filtres.type ?? "", filtres.type ?? "", recherche, motif, motif, motif],
  );
  return resultat.map(versSite);
}

/** Contrôles communs à la création et à la modification. */
async function controler(base: Requetable, clientId: string, v: ValeursSite, saufId: string | null) {
  const champs: Record<string, string> = {};
  if (v.contact_principal) {
    const [contact] = await lignes<{ client_id: string; archived_at: Date | null }>(
      base,
      "SELECT client_id, archived_at FROM contacts WHERE id = ?",
      [v.contact_principal],
    );
    if (!contact || contact.client_id !== clientId) champs.contact_principal = "Ce contact n'appartient pas à ce client.";
    else if (contact.archived_at && saufId === null) champs.contact_principal = "Ce contact est archivé.";
  }
  const [doublon] = await lignes<{ name: string; client_name: string; archived: number }>(
    base,
    `SELECT s.name, c.name AS client_name, s.archived_at IS NOT NULL AS archived
       FROM sites s JOIN clients c ON c.id = s.client_id WHERE s.url_key = ? AND s.id <> ? LIMIT 1`,
    [cleUrl(v.url), saufId ?? ""],
  );
  if (doublon)
    champs.url = `Ce site a déjà une fiche : « ${doublon.name} » (${doublon.client_name}${doublon.archived ? ", archivée" : ""}).`;
  return champs;
}

const colonnes = (v: ValeursSite) => [
  v.nom,
  v.url,
  cleUrl(v.url),
  v.type_site,
  v.contact_principal,
  v.date_debut,
  v.type_debut,
  v.notes,
];

export function estTypeSite(valeur: unknown): valeur is TypeSite {
  return typeof valeur === "string" && valeur in TYPES_SITE;
}

export async function creerSite(
  base: Requetable,
  clientId: string,
  donnees: Record<string, unknown>,
  auteur: Auteur,
): Promise<ResultatMetier<{ id: string }>> {
  const erreur = await clientNonModifiable(base, clientId);
  if (erreur) return echec(erreur);
  const analyse = analyser(schemaSite, donnees);
  if (!analyse.ok) return analyse;
  const v = analyse.valeurs;
  const champs = await controler(base, clientId, v, null);
  if (Object.keys(champs).length) return echec(Object.values(champs)[0], champs);

  const id = randomUUID();
  await executer(
    base,
    `INSERT INTO sites (id, client_id, name, url, url_key, site_type, main_contact_id, started_on, start_kind, notes,
                        created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, UTC_TIMESTAMP(3), UTC_TIMESTAMP(3))`,
    [id, clientId, ...colonnes(v)],
  );
  await executer(base, "UPDATE clients SET updated_at = UTC_TIMESTAMP(3) WHERE id = ?", [clientId]);
  await journaliser(base, {
    ...auteur,
    action: "site_cree",
    entite: { type: "site", id },
    details: { libelle: v.nom, client_id: clientId },
  });
  return { ok: true, id };
}

export async function modifierSite(
  base: Requetable,
  id: string,
  donnees: Record<string, unknown>,
  auteur: Auteur,
): Promise<ResultatMetier> {
  const site = await lireSite(base, id);
  if (!site) return echec("Site introuvable.");
  if (site.archiveLe) return echec("Ce site est archivé : restaurez-le pour le modifier.");
  const erreur = await clientNonModifiable(base, site.clientId);
  if (erreur) return echec(erreur);
  const analyse = analyser(schemaSite, donnees);
  if (!analyse.ok) return analyse;
  const v = analyse.valeurs;
  const champs = await controler(base, site.clientId, v, id);
  // Un contact archivé déjà rattaché peut rester ; on ne peut pas en choisir un nouveau.
  if (v.contact_principal !== site.contact_principal && v.contact_principal) {
    const [contact] = await lignes<{ archived_at: Date | null }>(base, "SELECT archived_at FROM contacts WHERE id = ?", [
      v.contact_principal,
    ]);
    if (contact?.archived_at) champs.contact_principal = "Ce contact est archivé.";
  }
  if (Object.keys(champs).length) return echec(Object.values(champs)[0], champs);

  const modifies = champsModifies(site, v);
  if (modifies.length === 0) return { ok: true };
  await executer(
    base,
    `UPDATE sites SET name = ?, url = ?, url_key = ?, site_type = ?, main_contact_id = ?, started_on = ?, start_kind = ?, notes = ?,
            updated_at = UTC_TIMESTAMP(3)
      WHERE id = ?`,
    [...colonnes(v), id],
  );
  await journaliser(base, {
    ...auteur,
    action: "site_modifie",
    entite: { type: "site", id },
    details: { libelle: v.nom, client_id: site.clientId, champs: modifies },
  });
  return { ok: true };
}

async function changerArchivage(base: Requetable, id: string, archiver: boolean, auteur: Auteur): Promise<ResultatMetier> {
  const site = await lireSite(base, id);
  if (!site) return echec("Site introuvable.");
  const erreur = await clientNonModifiable(base, site.clientId);
  if (erreur) return echec(erreur);
  const maj = await executer(
    base,
    archiver
      ? "UPDATE sites SET archived_at = UTC_TIMESTAMP(3), updated_at = UTC_TIMESTAMP(3) WHERE id = ? AND archived_at IS NULL"
      : "UPDATE sites SET archived_at = NULL, updated_at = UTC_TIMESTAMP(3) WHERE id = ? AND archived_at IS NOT NULL",
    [id],
  );
  if (maj.affectedRows === 1)
    await journaliser(base, {
      ...auteur,
      action: archiver ? "site_archive" : "site_restaure",
      entite: { type: "site", id },
      details: { libelle: site.nom, client_id: site.clientId },
    });
  return { ok: true };
}

export const archiverSite = (base: Requetable, id: string, auteur: Auteur) => changerArchivage(base, id, true, auteur);
export const restaurerSite = (base: Requetable, id: string, auteur: Auteur) => changerArchivage(base, id, false, auteur);
