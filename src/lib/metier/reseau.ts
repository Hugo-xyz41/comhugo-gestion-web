import { lignes, type Requetable } from "@/lib/db";
import type { PerimetreSite } from "@/lib/sites/perimetre";
import { estUuid } from "./validation";

/**
 * Réseaux WordPress multisite (demande de Hugo du 23/12/2026) : une seule installation WordPress, plusieurs sites.
 *  - commun au réseau, porté par le site principal : contrat de maintenance, mises à jour, fiche technique, hébergement ;
 *  - propre à chaque site : Mozilla Observatory, audit SEO, Search Console, certificat SSL, surveillance.
 * `sites.network_id` désigne le site principal ; il est vide pour un site indépendant et pour le site principal lui-même.
 */

/** Site qui porte la maintenance : le site principal du réseau, sinon le site lui-même. */
export async function sitePrincipal(base: Requetable, siteId: string): Promise<string> {
  if (!estUuid(siteId)) return siteId;
  const [l] = await lignes<{ network_id: string | null }>(base, "SELECT network_id FROM sites WHERE id = ?", [siteId]);
  return l?.network_id ?? siteId;
}

/** Adresses des sites actifs du réseau ; null si le site n'est pas dans un multisite. */
export async function perimetreDuSite(base: Requetable, siteId: string): Promise<PerimetreSite | null> {
  const principal = await sitePrincipal(base, siteId);
  const sites = await lignes<{ id: string; url: string }>(
    base,
    "SELECT id, url FROM sites WHERE (id = ? OR network_id = ?) AND (archived_at IS NULL OR id = ?)",
    [principal, principal, siteId],
  );
  const site = sites.find((s) => s.id === siteId);
  if (!site || sites.length < 2) return null;
  return { site: site.url, membre: principal !== siteId, autres: sites.filter((s) => s.id !== siteId).map((s) => s.url) };
}

export type SiteReseau = {
  id: string;
  nom: string;
  url: string;
  principal: boolean;
  surveillance: "en_ligne" | "lent" | "hors_ligne" | null;
  /** Note Mozilla Observatory (A+, B…). */
  securite: string | null;
  /** Note globale du dernier audit SEO terminé. */
  seo: number | null;
  auditId: string | null;
  sslExpireLe: string | null;
  sslErreur: string | null;
};

export type Reseau = { principal: { id: string; nom: string; url: string }; sites: SiteReseau[] };

/** Réseau auquel appartient le site (site principal d'abord), avec l'état propre à chaque site ; null si le site est indépendant. */
export async function lireReseau(base: Requetable, siteId: string): Promise<Reseau | null> {
  if (!estUuid(siteId)) return null;
  const principal = await sitePrincipal(base, siteId);
  const l = await lignes<{
    id: string; name: string; url: string; status: SiteReseau["surveillance"]; grade: string | null; audit_id: string | null; score: number | null;
    ssl_expires_on: string | null; ssl_error: string | null;
  }>(
    base,
    `SELECT s.id, s.name, s.url, m.status, o.grade, a.id AS audit_id, a.score_global AS score, t.ssl_expires_on, t.ssl_error
       FROM sites s
       LEFT JOIN site_monitoring m ON m.site_id = s.id
       LEFT JOIN site_observatory o ON o.site_id = s.id
       LEFT JOIN tech_checks t ON t.site_id = s.id
       LEFT JOIN seo_audits a ON a.id = (SELECT a2.id FROM seo_audits a2 WHERE a2.site_id = s.id AND a2.status = 'termine' ORDER BY a2.requested_at DESC LIMIT 1)
      WHERE (s.id = ? OR s.network_id = ?) AND (s.archived_at IS NULL OR s.id = ?)
      ORDER BY s.id <> ?, s.name`,
    [principal, principal, siteId, principal],
  );
  const chef = l.find((x) => x.id === principal);
  if (!chef || l.length < 2) return null;
  return {
    principal: { id: chef.id, nom: chef.name, url: chef.url },
    sites: l.map((x) => ({
      id: x.id, nom: x.name, url: x.url, principal: x.id === principal, surveillance: x.status, securite: x.grade,
      seo: x.score === null ? null : Number(x.score), auditId: x.audit_id, sslExpireLe: x.ssl_expires_on, sslErreur: x.ssl_error,
    })),
  };
}
