import { journaliser } from "@/lib/auth/commun";
import { lignes, type Requetable } from "@/lib/db";
import { ecrireCsv, ecrireXlsx, type Tableau } from "@/lib/exports/tableur";
import { conditionsClients, STATUTS_CLIENT, type FiltresClients, type StatutClient } from "./clients";
import { aujourdhuiParis } from "./dates";
import type { Auteur } from "./validation";

/**
 * Export « Clients et contacts » (CSV ou Excel) : une ligne par contact, avec les informations de son client ;
 * un client sans contact a une ligne, colonnes du contact vides. Mêmes filtres que la page Clients (sans limite de nombre).
 * Archives : exclues, sauf si la case « Archivés » est cochée (clients et contacts archivés alors inclus et signalés).
 * Chaque export est inscrit au journal (données personnelles).
 */

export const COLONNES_EXPORT_CLIENTS = [
  "Client",
  "Statut",
  "Client archivé",
  "Prénom",
  "Nom",
  "Fonction",
  "E-mail",
  "E-mail secondaire",
  "Téléphone",
  "Adresse",
  "Code postal",
  "Ville",
  "Pays",
  "Contact archivé",
  "Contact principal des sites",
  "Sites du client",
  "Client créé le",
] as const;

type Ligne = {
  client_id: string;
  client_name: string;
  status: StatutClient;
  client_archived: Date | null;
  client_created: Date;
  contact_id: string | null;
  first_name: string | null;
  last_name: string | null;
  job_title: string | null;
  email: string | null;
  email_secondary: string | null;
  phone: string | null;
  address: string | null;
  postal_code: string | null;
  city: string | null;
  country: string | null;
  contact_archived: Date | null;
};

/** « 14/12/2026 » (jour de Paris). */
const jourParis = (d: Date) => aujourdhuiParis(d).split("-").reverse().join("/");

export async function tableauClients(base: Requetable, filtres: FiltresClients): Promise<{ tableau: Tableau; clients: number; contacts: number }> {
  const resultat = await lignes<Ligne>(
    base,
    `SELECT c.id AS client_id, c.name AS client_name, c.status, c.archived_at AS client_archived, c.created_at AS client_created,
            k.id AS contact_id, k.first_name, k.last_name, k.job_title, k.email, k.email_secondary, k.phone,
            k.address, k.postal_code, k.city, k.country, k.archived_at AS contact_archived
       FROM clients c
       LEFT JOIN contacts k ON k.client_id = c.id AND (? = 1 OR k.archived_at IS NULL)
      WHERE ${conditionsClients.sql}
      ORDER BY c.archived_at IS NOT NULL, c.name, c.id, k.archived_at IS NOT NULL, k.last_name, k.first_name, k.id`,
    [filtres.archives ? 1 : 0, ...conditionsClients.parametres(filtres)],
  );
  const idsClients = [...new Set(resultat.map((l) => l.client_id))];
  const sites = idsClients.length
    ? await lignes<{ client_id: string; name: string; url: string; main_contact_id: string | null }>(
        base,
        `SELECT client_id, name, url, main_contact_id FROM sites
          WHERE archived_at IS NULL AND client_id IN (${idsClients.map(() => "?").join(", ")}) ORDER BY name`,
        idsClients,
      )
    : [];
  const sitesDuClient = new Map<string, string[]>();
  const principalDe = new Map<string, string[]>();
  for (const s of sites) {
    sitesDuClient.set(s.client_id, [...(sitesDuClient.get(s.client_id) ?? []), `${s.name} (${s.url})`]);
    if (s.main_contact_id) principalDe.set(s.main_contact_id, [...(principalDe.get(s.main_contact_id) ?? []), s.name]);
  }
  const ouiNon = (d: Date | null) => (d ? "oui" : "non");
  const tableau: Tableau = {
    entetes: [...COLONNES_EXPORT_CLIENTS],
    lignes: resultat.map((l) => [
      l.client_name,
      STATUTS_CLIENT[l.status],
      ouiNon(l.client_archived),
      l.first_name,
      l.last_name,
      l.job_title,
      l.email,
      l.email_secondary,
      l.phone,
      l.address,
      l.postal_code,
      l.city,
      l.country,
      l.contact_id ? ouiNon(l.contact_archived) : null,
      l.contact_id ? (principalDe.get(l.contact_id) ?? []).join(", ") || null : null,
      (sitesDuClient.get(l.client_id) ?? []).join(", ") || null,
      jourParis(l.client_created),
    ]),
  };
  return { tableau, clients: idsClients.length, contacts: resultat.filter((l) => l.contact_id).length };
}

export type FormatExport = "csv" | "xlsx";

export async function exporterClients(
  base: Requetable,
  format: FormatExport,
  filtres: FiltresClients,
  auteur: Auteur,
  maintenant = new Date(),
): Promise<{ fichier: Buffer; nom: string; type: string; clients: number; contacts: number }> {
  const { tableau, clients, contacts } = await tableauClients(base, filtres);
  const jour = aujourdhuiParis(maintenant);
  const fichier = format === "csv" ? ecrireCsv(tableau) : ecrireXlsx(tableau, "Clients et contacts");
  await journaliser(base, {
    ...auteur,
    action: "export_clients",
    details: { libelle: `Export clients et contacts (${format.toUpperCase()}) : ${clients} client${clients > 1 ? "s" : ""}, ${contacts} contact${contacts > 1 ? "s" : ""}`, format, filtres: { ...filtres } },
  });
  return {
    fichier,
    nom: `clients-et-contacts-${jour}.${format}`,
    type: format === "csv" ? "text/csv; charset=utf-8" : "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    clients,
    contacts,
  };
}
