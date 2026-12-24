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

import { TYPES_SITE, type FrequenceBurst, type LieuArchive, type RapportsBurst, type TypeDebut, type TypeSite } from "./libelles";

export { TYPES_SITE, type TypeDebut, type TypeSite } from "./libelles";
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
  /** Site principal du réseau WordPress multisite (vide : site indépendant, ou site principal). */
  reseau: z
    .string()
    .trim()
    .default("")
    .refine((v) => v === "" || estUuid(v), "Réseau invalide.")
    .transform((v) => (v === "" ? null : v)),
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
  /** Nom du site principal, si ce site est rattaché à un réseau multisite. */
  reseauNom: string | null;
  /** Sites rattachés (non archivés) quand ce site est le site principal d'un réseau. */
  nbRattaches: number;
  /** Rapports automatiques Burst Statistics (notés à la main). */
  burst: RapportsBurst;
  /** Dates de la dernière archive (copie complète) ; celles du site principal pour un site rattaché. */
  archives: Record<LieuArchive, string | null>;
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
  network_id: string | null;
  network_name: string | null;
  attached: number;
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
  burst_frequency: FrequenceBurst | null;
  burst_client_copy: number | null;
  network_backup_server_on: string | null;
  network_backup_local_on: string | null;
  archived_at: Date | null;
  created_at: Date;
  updated_at: Date;
};

const SELECTION = `
  SELECT s.*, c.name AS client_name, c.archived_at IS NOT NULL AS client_archived,
         k.first_name AS contact_first_name, k.last_name AS contact_last_name,
         k.archived_at IS NOT NULL AS contact_archived,
         (SELECT n.name FROM sites n WHERE n.id = s.network_id) AS network_name,
         (SELECT n.backup_server_on FROM sites n WHERE n.id = COALESCE(s.network_id, s.id)) AS network_backup_server_on,
         (SELECT n.backup_local_on FROM sites n WHERE n.id = COALESCE(s.network_id, s.id)) AS network_backup_local_on,
         (SELECT COUNT(*) FROM sites n WHERE n.network_id = s.id AND n.archived_at IS NULL) AS attached,
         EXISTS (SELECT 1 FROM services sv WHERE sv.site_id IN (s.id, s.network_id) AND sv.archived_at IS NULL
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
  reseau: l.network_id,
  reseauNom: l.network_name,
  nbRattaches: Number(l.attached),
  logo: l.logo_version,
  date_debut: l.started_on,
  type_debut: l.start_kind,
  notes: l.notes,
  burst: { frequence: l.burst_frequency, copieClient: l.burst_client_copy === null ? null : Boolean(l.burst_client_copy) },
  archives: { serveur: l.network_backup_server_on, ordinateur: l.network_backup_local_on },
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

/** Pourquoi ce site ne peut pas rejoindre ce réseau (null : il le peut). */
async function refusReseau(base: Requetable, clientId: string, principalId: string, siteId: string | null): Promise<string | null> {
  if (principalId === siteId) return "Un site ne peut pas être rattaché à lui-même.";
  const [principal] = await lignes<{ client_id: string; network_id: string | null; archived_at: Date | null }>(
    base,
    "SELECT client_id, network_id, archived_at FROM sites WHERE id = ?",
    [principalId],
  );
  if (!principal || principal.client_id !== clientId) return "Ce site principal n'appartient pas à ce client.";
  if (principal.archived_at) return "Ce site principal est archivé.";
  if (principal.network_id) return "Choisissez le site principal du réseau, pas un site rattaché.";
  if (!siteId) return null;
  const [rattache] = await lignes<{ name: string }>(base, "SELECT name FROM sites WHERE network_id = ? LIMIT 1", [siteId]);
  if (rattache) return `Ce site est lui-même le site principal d'un réseau (« ${rattache.name} » y est rattaché).`;
  const [contrat] = await lignes<{ id: string }>(
    base,
    `SELECT id FROM services WHERE site_id = ? AND archived_at IS NULL AND status <> 'resilie'
        AND kind IN ('maintenance', 'hebergement_domaine_maintenance') LIMIT 1`,
    [siteId],
  );
  return contrat
    ? "Ce site a son propre contrat de maintenance. Dans un réseau, il n'y en a qu'un, sur le site principal : archivez d'abord celui-ci, ou choisissez ce site comme site principal."
    : null;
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
  if (v.reseau) {
    const erreur = await refusReseau(base, clientId, v.reseau, saufId);
    if (erreur) champs.reseau = erreur;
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
  v.reseau,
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
    `INSERT INTO sites (id, client_id, name, url, url_key, site_type, main_contact_id, started_on, start_kind, notes, network_id,
                        created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, UTC_TIMESTAMP(3), UTC_TIMESTAMP(3))`,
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
  // Sans indication de réseau, le rattachement actuel est gardé.
  const analyse = analyser(schemaSite, { ...donnees, reseau: donnees.reseau ?? site.reseau ?? "" });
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
    `UPDATE sites SET name = ?, url = ?, url_key = ?, site_type = ?, main_contact_id = ?, started_on = ?, start_kind = ?, notes = ?, network_id = ?,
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
  if (archiver && site.nbRattaches > 0)
    return echec("Ce site porte la maintenance d'un réseau multisite : archivez ou détachez d'abord les sites qui y sont rattachés.");
  if (!archiver && site.reseau) {
    const [principal] = await lignes<{ archived_at: Date | null }>(base, "SELECT archived_at FROM sites WHERE id = ?", [site.reseau]);
    if (principal?.archived_at) return echec(`Restaurez d'abord le site principal du réseau (« ${site.reseauNom} »).`);
  }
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
