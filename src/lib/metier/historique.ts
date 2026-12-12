import { lignes, type Requetable } from "@/lib/db";

/** Historique lisible d'une fiche client (client, ses contacts et ses sites), à partir du journal. */

const LIBELLES: Record<string, string> = {
  client_cree: "Client créé",
  client_modifie: "Fiche client modifiée",
  client_archive: "Client archivé",
  client_restaure: "Client restauré",
  contact_cree: "Contact ajouté",
  contact_modifie: "Contact modifié",
  contact_archive: "Contact archivé",
  contact_restaure: "Contact restauré",
  site_cree: "Site ajouté",
  site_modifie: "Site modifié",
  site_archive: "Site archivé",
  site_restaure: "Site restauré",
};

const CHAMPS: Record<string, string> = {
  nom: "nom",
  statut: "statut",
  notes: "notes",
  prenom: "prénom",
  fonction: "fonction",
  email: "e-mail",
  email_secondaire: "e-mail secondaire",
  telephone: "téléphone",
  adresse: "adresse",
  code_postal: "code postal",
  ville: "ville",
  pays: "pays",
  url: "adresse du site",
  type_site: "type de site",
  contact_principal: "contact principal",
  date_debut: "date",
  type_debut: "création ou reprise",
};

export type EvenementHistorique = { id: number; quand: Date; texte: string };

export async function historiqueClient(base: Requetable, clientId: string, limite = 30): Promise<EvenementHistorique[]> {
  const resultat = await lignes<{ id: number; created_at: Date; action: string; details: unknown }>(
    base,
    `SELECT id, created_at, action, details FROM activity_log
      WHERE (entity_type = 'client' AND entity_id = ?)
         OR (entity_type IN ('contact', 'site') AND JSON_VALUE(details, '$.client_id') = ?)
      ORDER BY id DESC
      LIMIT ${Math.min(Math.max(Math.trunc(limite), 1), 200)}`,
    [clientId, clientId],
  );
  return resultat.map((l) => {
    const details = (typeof l.details === "string" ? JSON.parse(l.details) : l.details) as {
      libelle?: string;
      champs?: string[];
    } | null;
    let texte = LIBELLES[l.action] ?? l.action;
    if (details?.libelle && !l.action.startsWith("client_")) texte += ` : ${details.libelle}`;
    if (details?.champs?.length) texte += ` (${details.champs.map((c) => CHAMPS[c] ?? c).join(", ")})`;
    return { id: Number(l.id), quand: l.created_at, texte };
  });
}
