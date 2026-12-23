import { lignes, type Requetable } from "@/lib/db";
import { aujourdhuiParis, debutJourParis } from "./dates";
import { inclutHebergement, inclutMaintenance, type TypePrestation } from "./libelles";
import type { Prestation } from "./prestations";

/** Chiffres du tableau de bord (cahier des charges, § 10) qui ne sont pas déjà calculés ailleurs. */

export type ComptesContrats = {
  /** Prestations actives (non suspendues, non résiliées, non archivées). */
  actifs: number;
  hebergements: number;
  domaines: number;
  maintenances: number;
};

export const inclutDomaine = (type: TypePrestation) => type.includes("domaine");

/** Calcul pur, à partir des prestations actives. */
export function compterContrats(prestations: Pick<Prestation, "type" | "statut" | "archiveLe" | "siteArchive" | "clientArchive">[]): ComptesContrats {
  const actives = prestations.filter((p) => p.statut === "actif" && !p.archiveLe && !p.siteArchive && !p.clientArchive);
  return {
    actifs: actives.length,
    hebergements: actives.filter((p) => inclutHebergement(p.type)).length,
    domaines: actives.filter((p) => inclutDomaine(p.type)).length,
    maintenances: actives.filter((p) => inclutMaintenance(p.type)).length,
  };
}

export type ComptesAccueil = {
  /** Sites suivis (non archivés) sans aucune prestation de maintenance active. */
  sitesSansMaintenance: number;
  /** E-mails envoyés depuis le 1er du mois (heure de Paris), essais et rapports exclus. */
  emailsMois: number;
  auditsSeo: number;
};

export async function compterAccueil(base: Requetable, aujourdhui = aujourdhuiParis()): Promise<ComptesAccueil> {
  const debutMois = debutJourParis(`${aujourdhui.slice(0, 8)}01`);
  const [[sites], [emails], [audits]] = await Promise.all([
    lignes<{ n: number }>(
      base,
      `SELECT COUNT(*) AS n FROM sites s JOIN clients c ON c.id = s.client_id
        WHERE s.archived_at IS NULL AND c.archived_at IS NULL
          AND NOT EXISTS (SELECT 1 FROM services sv WHERE sv.site_id IN (s.id, s.network_id) AND sv.status = 'actif' AND sv.archived_at IS NULL
                            AND sv.kind IN ('maintenance', 'hebergement_domaine_maintenance'))`,
    ),
    lignes<{ n: number }>(
      base,
      "SELECT COUNT(*) AS n FROM outbound_emails WHERE status = 'envoye' AND kind NOT IN ('essai', 'rapport', 'alerte') AND sent_at >= ?",
      [debutMois],
    ),
    lignes<{ n: number }>(base, "SELECT COUNT(*) AS n FROM seo_audits WHERE status = 'termine'"),
  ]);
  return { sitesSansMaintenance: Number(sites?.n ?? 0), emailsMois: Number(emails?.n ?? 0), auditsSeo: Number(audits?.n ?? 0) };
}
