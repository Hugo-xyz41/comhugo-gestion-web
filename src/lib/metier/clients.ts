import { randomUUID } from "node:crypto";
import { z } from "zod";
import { journaliser } from "@/lib/auth/commun";
import { executer, lignes, type Requetable } from "@/lib/db";
import {
  analyser,
  champsModifies,
  cleNom,
  echec,
  estUuid,
  motifRecherche,
  texteLibre,
  texteObligatoire,
  type Auteur,
  type ResultatMetier,
} from "./validation";

import { STATUTS_CLIENT, type StatutClient } from "./libelles";

export { STATUTS_CLIENT, type StatutClient };
const LISTE_STATUTS = Object.keys(STATUTS_CLIENT) as [StatutClient, ...StatutClient[]];

export function estStatutClient(valeur: unknown): valeur is StatutClient {
  return typeof valeur === "string" && valeur in STATUTS_CLIENT;
}

const schemaClient = z.object({
  nom: texteObligatoire(200, "Indiquez le nom du client."),
  statut: z.enum(LISTE_STATUTS, { message: "Choisissez un statut." }),
  notes: texteLibre(5000),
});

export type Client = {
  id: string;
  nom: string;
  statut: StatutClient;
  notes: string | null;
  archiveLe: Date | null;
  creeLe: Date;
  modifieLe: Date;
};

type LigneClient = {
  id: string;
  name: string;
  status: StatutClient;
  notes: string | null;
  archived_at: Date | null;
  created_at: Date;
  updated_at: Date;
};

const versClient = (l: LigneClient): Client => ({
  id: l.id,
  nom: l.name,
  statut: l.status,
  notes: l.notes,
  archiveLe: l.archived_at,
  creeLe: l.created_at,
  modifieLe: l.updated_at,
});

export async function lireClient(base: Requetable, id: string): Promise<Client | null> {
  if (!estUuid(id)) return null;
  const [ligne] = await lignes<LigneClient>(base, "SELECT * FROM clients WHERE id = ?", [id]);
  return ligne ? versClient(ligne) : null;
}

/** Un autre client actif (non archivé) porte-t-il déjà ce nom ? */
async function doublonNom(base: Requetable, nom: string, saufId: string | null): Promise<string | null> {
  const [ligne] = await lignes<{ name: string }>(
    base,
    "SELECT name FROM clients WHERE name_key = ? AND archived_at IS NULL AND id <> ? LIMIT 1",
    [cleNom(nom), saufId ?? ""],
  );
  return ligne ? `Un client porte déjà ce nom : « ${ligne.name} ».` : null;
}

export async function creerClient(
  base: Requetable,
  donnees: Record<string, unknown>,
  auteur: Auteur,
): Promise<ResultatMetier<{ id: string }>> {
  const analyse = analyser(schemaClient, donnees);
  if (!analyse.ok) return analyse;
  const { nom, statut, notes } = analyse.valeurs;
  const doublon = await doublonNom(base, nom, null);
  if (doublon) return echec(doublon, { nom: doublon });

  const id = randomUUID();
  await executer(
    base,
    `INSERT INTO clients (id, name, name_key, status, notes, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, UTC_TIMESTAMP(3), UTC_TIMESTAMP(3))`,
    [id, nom, cleNom(nom), statut, notes],
  );
  await journaliser(base, { ...auteur, action: "client_cree", entite: { type: "client", id }, details: { libelle: nom } });
  return { ok: true, id };
}

export async function modifierClient(
  base: Requetable,
  id: string,
  donnees: Record<string, unknown>,
  auteur: Auteur,
): Promise<ResultatMetier> {
  const client = await lireClient(base, id);
  if (!client) return echec("Client introuvable.");
  if (client.archiveLe) return echec("Ce client est archivé : restaurez-le pour le modifier.");
  const analyse = analyser(schemaClient, donnees);
  if (!analyse.ok) return analyse;
  const { nom, statut, notes } = analyse.valeurs;
  const doublon = await doublonNom(base, nom, id);
  if (doublon) return echec(doublon, { nom: doublon });

  const modifies = champsModifies({ nom: client.nom, statut: client.statut, notes: client.notes }, { nom, statut, notes });
  if (modifies.length === 0) return { ok: true };
  await executer(
    base,
    "UPDATE clients SET name = ?, name_key = ?, status = ?, notes = ?, updated_at = UTC_TIMESTAMP(3) WHERE id = ?",
    [nom, cleNom(nom), statut, notes, id],
  );
  await journaliser(base, {
    ...auteur,
    action: "client_modifie",
    entite: { type: "client", id },
    details: { libelle: nom, champs: modifies },
  });
  return { ok: true };
}

export async function archiverClient(base: Requetable, id: string, auteur: Auteur): Promise<ResultatMetier> {
  const client = await lireClient(base, id);
  if (!client) return echec("Client introuvable.");
  const maj = await executer(
    base,
    "UPDATE clients SET archived_at = UTC_TIMESTAMP(3), updated_at = UTC_TIMESTAMP(3) WHERE id = ? AND archived_at IS NULL",
    [id],
  );
  if (maj.affectedRows === 1)
    await journaliser(base, { ...auteur, action: "client_archive", entite: { type: "client", id }, details: { libelle: client.nom } });
  return { ok: true };
}

export async function restaurerClient(base: Requetable, id: string, auteur: Auteur): Promise<ResultatMetier> {
  const client = await lireClient(base, id);
  if (!client) return echec("Client introuvable.");
  const doublon = await doublonNom(base, client.nom, id);
  if (doublon) return echec(`Impossible de restaurer : ${doublon.charAt(0).toLowerCase()}${doublon.slice(1)} Renommez l'un des deux.`);
  const maj = await executer(
    base,
    "UPDATE clients SET archived_at = NULL, updated_at = UTC_TIMESTAMP(3) WHERE id = ? AND archived_at IS NOT NULL",
    [id],
  );
  if (maj.affectedRows === 1)
    await journaliser(base, { ...auteur, action: "client_restaure", entite: { type: "client", id }, details: { libelle: client.nom } });
  return { ok: true };
}

export type ClientListe = {
  id: string;
  nom: string;
  statut: StatutClient;
  archiveLe: Date | null;
  modifieLe: Date;
  nbContacts: number;
  nbSites: number;
};

export type FiltresClients = { recherche?: string; statut?: StatutClient | null; archives?: boolean };
export const LIMITE_LISTE = 500;

/**
 * Filtres de la liste des clients (alias « c ») : statut, archives, recherche dans le nom du client,
 * les noms et e-mails des contacts, les noms et adresses des sites. Partagés avec l'export.
 */
export const conditionsClients = {
  sql: `(? = '' OR c.status = ?)
        AND (? = 1 OR c.archived_at IS NULL)
        AND (? = '' OR c.name LIKE ?
             OR EXISTS (SELECT 1 FROM contacts k WHERE k.client_id = c.id
                         AND (CONCAT_WS(' ', k.first_name, k.last_name) LIKE ? OR k.email LIKE ? OR k.email_secondary LIKE ?))
             OR EXISTS (SELECT 1 FROM sites s WHERE s.client_id = c.id AND (s.name LIKE ? OR s.url LIKE ?)))`,
  parametres(filtres: FiltresClients): (string | number)[] {
    const recherche = (filtres.recherche ?? "").trim().slice(0, 100);
    const motif = motifRecherche(recherche);
    return [filtres.statut ?? "", filtres.statut ?? "", filtres.archives ? 1 : 0, recherche, motif, motif, motif, motif, motif, motif];
  },
};

/** Recherche dans le nom du client, les noms et e-mails des contacts, les noms et adresses des sites. */
export async function listerClients(base: Requetable, filtres: FiltresClients = {}): Promise<ClientListe[]> {
  const resultat = await lignes<{
    id: string;
    name: string;
    status: StatutClient;
    archived_at: Date | null;
    updated_at: Date;
    nb_contacts: number;
    nb_sites: number;
  }>(
    base,
    `SELECT c.id, c.name, c.status, c.archived_at, c.updated_at,
            (SELECT COUNT(*) FROM contacts k WHERE k.client_id = c.id AND k.archived_at IS NULL) AS nb_contacts,
            (SELECT COUNT(*) FROM sites s WHERE s.client_id = c.id AND s.archived_at IS NULL) AS nb_sites
       FROM clients c
      WHERE ${conditionsClients.sql}
      ORDER BY c.archived_at IS NOT NULL, c.name
      LIMIT ${LIMITE_LISTE}`,
    conditionsClients.parametres(filtres),
  );
  return resultat.map((l) => ({
    id: l.id,
    nom: l.name,
    statut: l.status,
    archiveLe: l.archived_at,
    modifieLe: l.updated_at,
    nbContacts: Number(l.nb_contacts),
    nbSites: Number(l.nb_sites),
  }));
}

/** Chiffres de l'accueil (fiches non archivées). */
export type Comptes = {
  actifs: number;
  prospects: number;
  clients: number;
  sites: number;
  vitrines: number;
  ecommerce: number;
  autres: number;
};

export async function compterFiches(base: Requetable): Promise<Comptes> {
  const [ligne] = await lignes<Record<keyof Comptes, number>>(
    base,
    `SELECT (SELECT COUNT(*) FROM clients WHERE archived_at IS NULL AND status = 'actif') AS actifs,
            (SELECT COUNT(*) FROM clients WHERE archived_at IS NULL AND status = 'prospect') AS prospects,
            (SELECT COUNT(*) FROM clients WHERE archived_at IS NULL) AS clients,
            COUNT(*) AS sites,
            SUM(s.site_type = 'vitrine') AS vitrines,
            SUM(s.site_type = 'ecommerce') AS ecommerce,
            SUM(s.site_type = 'autre') AS autres
       FROM sites s JOIN clients c ON c.id = s.client_id
      WHERE s.archived_at IS NULL AND c.archived_at IS NULL`,
  );
  return Object.fromEntries(Object.entries(ligne).map(([cle, valeur]) => [cle, Number(valeur ?? 0)])) as Comptes;
}
