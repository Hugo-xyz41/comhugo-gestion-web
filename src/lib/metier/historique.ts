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
  rapports_burst_modifies: "Rapports Burst",
  archive_site_notee: "Dernière archive",
  site_archive: "Site archivé",
  site_restaure: "Site restauré",
  prestation_creee: "Prestation ajoutée",
  prestation_modifiee: "Prestation modifiée",
  prestation_archivee: "Prestation archivée",
  prestation_restauree: "Prestation restaurée",
  prestation_renouvelee: "Renouvellement enregistré",
  periode_modifiee: "Période modifiée",
  etape_modifiee: "Étape du renouvellement modifiée",
  devis_cree: "Devis enregistré",
  devis_modifie: "Devis modifié",
  rappel_traite: "Rappel traité",
  rappel_ignore: "Rappel ignoré",
  rappel_rouvert: "Relance décochée",
  extensions_videes: "Extensions vidées",
  reglages_modifies: "Règles modifiées",
  email_brouillon: "Brouillon d'e-mail créé",
  email_modifie: "Brouillon d'e-mail modifié",
  email_annule: "Brouillon d'e-mail annulé",
  email_envoye: "E-mail envoyé",
  email_renvoye: "E-mail renvoyé",
  email_erreur: "E-mail non envoyé (erreur)",
  email_a_verifier: "E-mail à vérifier (envoi incertain)",
  email_verifie_parti: "E-mail vérifié : bien parti",
  email_verifie_non_parti: "E-mail vérifié : pas parti",
  smtp_modifie: "Réglages d'envoi des e-mails modifiés",
  modele_cree: "Modèle d'e-mail créé",
  modele_modifie: "Modèle d'e-mail modifié",
  prospect_cree: "Prospect ajouté",
  prospect_modifie: "Prospect modifié",
  prospect_statut: "Statut du prospect modifié",
  prospect_opposition: "Opposition enregistrée",
  prospect_converti: "Prospect devenu client",
  prospect_supprime: "Prospect supprimé",
  relance_passee: "Relance passée",
  opposition_ajoutee: "Ajout à la liste d'opposition",
  opposition_retiree: "Retrait de la liste d'opposition",
  audit_seo_demande: "Audit SEO demandé",
  campagne_seo_demandee: "Campagne d'audits SEO lancée",
  cle_pagespeed_modifiee: "Clé Google PageSpeed enregistrée",
  cle_pagespeed_retiree: "Clé Google PageSpeed retirée",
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
  reseau: "réseau multisite",
  contact_principal: "contact principal",
  date_debut: "date",
  type_debut: "création ou reprise",
  type: "type",
  intitule: "intitulé",
  formule: "formule",
  description: "détail de l'offre",
  debut_contrat: "début du contrat",
  debut: "début",
  echeance: "échéance",
  limite_devis: "date limite de signature",
  ht: "tarif HT",
  tva: "TVA",
  notes_periode: "notes de la période",
  numero: "numéro",
  envoye_le: "date d'envoi",
  signe_le: "date de signature",
  piece: "devis signé (PDF)",
  delaisRappels: "délais des rappels",
  rattrapage: "rattrapage",
  arret: "arrêt des rappels",
  heureCalcul: "heure du calcul",
  delaiDevisJours: "date limite proposée",
  tvaDefaut: "TVA proposée",
  relancesProspection: "relances de prospection",
  reverificationTechnique: "délai de revérification des fiches techniques",
  campagneSeo: "campagne d'audits SEO",
};

export type EvenementHistorique = { id: number; quand: Date; texte: string };

const ETAPES: Record<string, string> = {
  en_cours: "contrat en cours",
  a_preparer: "à préparer",
  devis_envoye: "devis envoyé",
  devis_signe: "devis signé",
  confirme: "confirmé",
  resilie: "résilié",
  a_contacter: "à contacter",
  contacte: "contacté",
  interesse: "intéressé",
  gagne: "gagné",
  perdu: "pas intéressé",
  opposition: "opposition",
};

export async function historiqueClient(base: Requetable, clientId: string, limite = 30): Promise<EvenementHistorique[]> {
  return lire(
    base,
    `(entity_type = 'client' AND entity_id = ?)
      OR (entity_type IN ('contact', 'site', 'prestation', 'periode', 'devis', 'rappel', 'email') AND JSON_VALUE(details, '$.client_id') = ?)`,
    [clientId, clientId],
    limite,
  );
}

/** Historique d'un contrat : la prestation, ses périodes et ses devis. */
export async function historiquePrestation(base: Requetable, prestationId: string, limite = 50): Promise<EvenementHistorique[]> {
  return lire(
    base,
    `(entity_type = 'prestation' AND entity_id = ?)
      OR (entity_type IN ('periode', 'devis', 'rappel') AND JSON_VALUE(details, '$.service_id') = ?)`,
    [prestationId, prestationId],
    limite,
  );
}

/** Historique d'une fiche hors client (prospect…) : la fiche et les opérations qui la citent (`details.<cle>`). */
export async function historiqueEntite(base: Requetable, type: string, id: string, cle: string, limite = 50): Promise<EvenementHistorique[]> {
  if (!/^[a-z_]+$/.test(type) || !/^[a-z_]+$/.test(cle)) return [];
  return lire(base, `(entity_type = ? AND entity_id = ?) OR JSON_VALUE(details, '$.${cle}') = ?`, [type, id, id], limite);
}

/** Modifications des règles (page « Règles »). */
export async function historiqueReglages(base: Requetable, limite = 10): Promise<EvenementHistorique[]> {
  return lire(base, "entity_type = 'reglages'", [], limite);
}

async function lire(base: Requetable, condition: string, valeurs: string[], limite: number): Promise<EvenementHistorique[]> {
  const resultat = await lignes<{ id: number; created_at: Date; action: string; details: unknown }>(
    base,
    `SELECT id, created_at, action, details FROM activity_log WHERE ${condition}
      ORDER BY id DESC LIMIT ${Math.min(Math.max(Math.trunc(limite), 1), 200)}`,
    valeurs,
  );
  return resultat.map((l) => {
    const details = (typeof l.details === "string" ? JSON.parse(l.details) : l.details) as {
      libelle?: string;
      champs?: string[];
      avant?: unknown;
      apres?: unknown;
    } | null;
    let texte = LIBELLES[l.action] ?? l.action;
    if (details?.libelle && !l.action.startsWith("client_")) texte += ` : ${details.libelle}`;
    if (l.action.startsWith("rappel_") && typeof (details as { note?: unknown } | null)?.note === "string")
      texte += ` — « ${(details as { note: string }).note} »`;
    if (details?.champs?.length) texte += ` (${details.champs.map((c) => CHAMPS[c] ?? c).join(", ")})`;
    if (typeof details?.avant === "string" && typeof details.apres === "string") texte += ` : ${ETAPES[details.avant] ?? details.avant} → ${ETAPES[details.apres] ?? details.apres}`;
    return { id: Number(l.id), quand: l.created_at, texte };
  });
}
