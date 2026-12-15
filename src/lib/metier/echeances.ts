import { lignes, type Requetable } from "@/lib/db";
import { aujourdhuiParis } from "./dates";
import { inclutHebergement, TYPES_PRESTATION, type EtapePeriode, type StatutPrestation, type TypePrestation, type TypeSite } from "./libelles";
import { etatPeriode, type EtatPeriode } from "./renouvellements";

/** Échéances placées sur le calendrier : une par période dont la date d'échéance tombe dans la plage. */
export type Echeance = {
  periodeId: string;
  prestationId: string;
  libelle: string;
  type: TypePrestation;
  heberge: boolean;
  statut: StatutPrestation;
  echeance: string;
  limiteDevis: string;
  ttc: number;
  siteId: string;
  siteNom: string;
  siteUrl: string;
  /** Niveau de la formule de maintenance (1, 2, 3), sinon null. */
  formuleNiveau: number | null;
  siteType: TypeSite | null;
  clientId: string;
  clientNom: string;
  etat: EtatPeriode;
};

export async function listerEcheances(
  base: Requetable,
  debut: string,
  fin: string,
  options: { resiliees?: boolean } = {},
  aujourdhui = aujourdhuiParis(),
): Promise<Echeance[]> {
  const resultat = await lignes<{
    id: string;
    service_id: string;
    ends_on: string;
    quote_deadline: string;
    price_ttc_cents: number;
    stage: EtapePeriode;
    kind: TypePrestation;
    label: string | null;
    status: StatutPrestation;
    site_id: string;
    plan_level: number | null;
    site_name: string;
    site_url: string;
    site_type: TypeSite | null;
    client_id: string;
    client_name: string;
  }>(
    base,
    `SELECT p.id, p.service_id, p.ends_on, p.quote_deadline, p.price_ttc_cents, p.stage,
            sv.kind, sv.label, sv.status, s.id AS site_id, mp.level AS plan_level, s.name AS site_name, s.url AS site_url, s.site_type,
            c.id AS client_id, c.name AS client_name
       FROM service_periods p
       JOIN services sv ON sv.id = p.service_id
       LEFT JOIN maintenance_plans mp ON mp.id = sv.plan_id
       JOIN sites s ON s.id = sv.site_id
       JOIN clients c ON c.id = s.client_id
      WHERE p.ends_on BETWEEN ? AND ?
        AND sv.archived_at IS NULL AND s.archived_at IS NULL AND c.archived_at IS NULL
        AND (? = 1 OR (sv.status <> 'resilie' AND p.stage <> 'resilie'))
      ORDER BY p.ends_on, c.name, s.name
      LIMIT 2000`,
    [debut, fin, options.resiliees ? 1 : 0],
  );
  return resultat.map((l) => ({
    periodeId: l.id,
    prestationId: l.service_id,
    libelle: l.label || TYPES_PRESTATION[l.kind],
    type: l.kind,
    heberge: inclutHebergement(l.kind),
    statut: l.status,
    echeance: l.ends_on,
    limiteDevis: l.quote_deadline,
    ttc: Number(l.price_ttc_cents),
    siteId: l.site_id,
    formuleNiveau: l.plan_level === null ? null : Number(l.plan_level),
    siteNom: l.site_name,
    siteUrl: l.site_url,
    siteType: l.site_type,
    clientId: l.client_id,
    clientNom: l.client_name,
    etat: etatPeriode({ etape: l.stage, echeance: l.ends_on, limiteDevis: l.quote_deadline }, aujourdhui),
  }));
}
