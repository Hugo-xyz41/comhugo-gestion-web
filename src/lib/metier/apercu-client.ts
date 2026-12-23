import { lignes, type Requetable } from "@/lib/db";
import { aujourdhuiParis } from "./dates";
import { ETAPES_PERIODE, TYPES_PRESTATION, type EtapePeriode, type TypePrestation } from "./libelles";
import { etatPeriode } from "./renouvellements";
import { estUuid } from "./validation";

/**
 * Aperçu d'un client pendant l'écriture d'un e-mail (demande de Hugo du 15/12/2026) : ses sites, la fin de chaque contrat,
 * l'étape du renouvellement, le prix, la dernière mise à jour, l'état de la surveillance et ses contacts.
 */

export type ContratApercu = {
  periodeId: string;
  libelle: string;
  formule: string | null;
  echeance: string;
  joursAvantEcheance: number;
  etape: string;
  regle: boolean;
  alerte: string | null;
  ttc: number;
};

export type SiteApercu = {
  id: string;
  nom: string;
  url: string;
  type: string | null;
  debut: string | null;
  typeDebut: "creation" | "reprise" | null;
  derniereMaj: string | null;
  surveillance: "en_ligne" | "lent" | "hors_ligne" | null;
  contrats: ContratApercu[];
  /** Réseau multisite : nom du site principal, qui porte la maintenance. */
  reseauNom: string | null;
};

export type ApercuClient = {
  id: string;
  nom: string;
  contacts: { nom: string; email: string | null; telephone: string | null }[];
  sites: SiteApercu[];
};

const iso = (v: string | Date | null) => (v === null ? null : typeof v === "string" ? v.slice(0, 10) : v.toISOString().slice(0, 10));

export async function apercuClient(base: Requetable, clientId: string, aujourdhui = aujourdhuiParis()): Promise<ApercuClient | null> {
  if (!estUuid(clientId)) return null;
  const [client] = await lignes<{ id: string; name: string }>(base, "SELECT id, name FROM clients WHERE id = ?", [clientId]);
  if (!client) return null;
  const [contacts, sites, contrats] = await Promise.all([
    lignes<{ first_name: string | null; last_name: string; email: string | null; phone: string | null }>(
      base, "SELECT first_name, last_name, email, phone FROM contacts WHERE client_id = ? AND archived_at IS NULL ORDER BY created_at LIMIT 6", [clientId]),
    lignes<{ id: string; name: string; url: string; site_type: string | null; started_on: string | Date | null; start_kind: "creation" | "reprise" | null; maj: string | Date | null; status: SiteApercu["surveillance"]; network_name: string | null }>(
      base,
      `SELECT s.id, s.name, s.url, s.site_type, s.started_on, s.start_kind,
              (SELECT MAX(u.done_on) FROM site_updates u WHERE u.site_id IN (s.id, s.network_id)) AS maj,
              (SELECT n.name FROM sites n WHERE n.id = s.network_id) AS network_name,
              (SELECT m.status FROM site_monitoring m WHERE m.site_id = s.id) AS status
         FROM sites s WHERE s.client_id = ? AND s.archived_at IS NULL ORDER BY s.name`,
      [clientId],
    ),
    // Dernière année de chaque prestation active.
    lignes<{ site_id: string; kind: TypePrestation; label: string | null; plan_name: string | null; period_id: string; ends_on: string | Date; quote_deadline: string | Date; stage: EtapePeriode; price_ttc_cents: number }>(
      base,
      `SELECT sv.site_id, sv.kind, sv.label, mp.name AS plan_name, p.id AS period_id, p.ends_on, p.quote_deadline, p.stage, p.price_ttc_cents
         FROM services sv
         JOIN sites s ON s.id = sv.site_id
         LEFT JOIN maintenance_plans mp ON mp.id = sv.plan_id
         JOIN service_periods p ON p.id = (SELECT p2.id FROM service_periods p2 WHERE p2.service_id = sv.id ORDER BY p2.starts_on DESC LIMIT 1)
        WHERE s.client_id = ? AND sv.status = 'actif' AND sv.archived_at IS NULL
        ORDER BY p.ends_on`,
      [clientId],
    ),
  ]);
  return {
    id: client.id,
    nom: client.name,
    contacts: contacts.map((c) => ({ nom: [c.first_name, c.last_name].filter(Boolean).join(" "), email: c.email, telephone: c.phone })),
    sites: sites.map((s) => ({
      id: s.id, nom: s.name, url: s.url, type: s.site_type, debut: iso(s.started_on), typeDebut: s.start_kind, derniereMaj: iso(s.maj), surveillance: s.status, reseauNom: s.network_name,
      contrats: contrats.filter((c) => c.site_id === s.id).map((c) => {
        const etat = etatPeriode({ etape: c.stage, echeance: iso(c.ends_on)!, limiteDevis: iso(c.quote_deadline)! }, aujourdhui);
        return {
          periodeId: c.period_id,
          libelle: c.kind === "autre" && c.label ? c.label : TYPES_PRESTATION[c.kind],
          formule: c.plan_name,
          echeance: iso(c.ends_on)!,
          joursAvantEcheance: etat.joursAvantEcheance,
          etape: etat.code === "expire" ? "Expiré" : ETAPES_PERIODE[c.stage],
          regle: etat.regle,
          alerte: etat.alerte,
          ttc: Number(c.price_ttc_cents),
        };
      }),
    })),
  };
}

/** Contrats en cours d'un client (pour choisir celui d'un modèle HTML). */
export const contratsDuClient = (a: ApercuClient) => a.sites.flatMap((s) => s.contrats.map((c) => ({ ...c, siteId: s.id, siteNom: s.nom })));
