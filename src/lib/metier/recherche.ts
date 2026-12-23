import { lignes, type Requetable } from "@/lib/db";
import { TYPES_PRESTATION, type TypePrestation } from "./libelles";
import { motifRecherche } from "./validation";

/**
 * Recherche rapide (⌘K, en haut de toutes les pages) : clients (et leurs contacts), sites (avec leurs contrats en cours),
 * e-mails et prospects. Insensible aux accents et aux majuscules (interclassement de la base). Lecture seule.
 */

export type ResultatRecherche = { type: "client" | "site" | "email" | "prospect"; id: string; href: string; titre: string; detail: string | null };

const LIMITE = 6;
export const LONGUEUR_MIN = 2;

const iso = (v: string | Date | null) => (v === null ? null : typeof v === "string" ? v.slice(0, 10) : v.toISOString().slice(0, 10));
const dateFr = (d: string) => d.split("-").reverse().join("/");
const STATUTS_EMAIL: Record<string, string> = { brouillon: "brouillon", envoi_en_cours: "envoi en cours", envoye: "envoyé", erreur: "en erreur", a_verifier: "à vérifier", annule: "annulé" };

export async function rechercher(base: Requetable, saisie: string): Promise<ResultatRecherche[]> {
  const texte = saisie.trim().slice(0, 100);
  if (texte.length < LONGUEUR_MIN) return [];
  const m = motifRecherche(texte);
  const [clients, sites, contrats, emails, prospects] = await Promise.all([
    lignes<{ id: string; name: string; archived_at: Date | null; contact: string | null }>(
      base,
      `SELECT c.id, c.name, c.archived_at,
              (SELECT CONCAT_WS(' ', k.first_name, k.last_name, CONCAT('· ', COALESCE(k.email, k.phone))) FROM contacts k
                WHERE k.client_id = c.id AND k.archived_at IS NULL
                  AND (CONCAT_WS(' ', k.first_name, k.last_name) LIKE ? OR k.email LIKE ? OR k.phone LIKE ?) LIMIT 1) AS contact
         FROM clients c
        WHERE c.name LIKE ?
           OR EXISTS (SELECT 1 FROM contacts k WHERE k.client_id = c.id AND k.archived_at IS NULL
                        AND (CONCAT_WS(' ', k.first_name, k.last_name) LIKE ? OR k.email LIKE ? OR k.phone LIKE ?))
        ORDER BY c.archived_at IS NOT NULL, c.name LIMIT ${LIMITE}`,
      [m, m, m, m, m, m, m],
    ),
    lignes<{ id: string; name: string; url: string; client_name: string; archived_at: Date | null }>(
      base,
      `SELECT s.id, s.name, s.url, c.name AS client_name, s.archived_at FROM sites s JOIN clients c ON c.id = s.client_id
        WHERE s.name LIKE ? OR s.url LIKE ? OR c.name LIKE ?
        ORDER BY s.archived_at IS NOT NULL, s.name LIMIT ${LIMITE}`,
      [m, m, m],
    ),
    // Contrats en cours des sites trouvés : dernière année de chaque prestation active.
    lignes<{ site_id: string; kind: TypePrestation; label: string | null; ends_on: string | Date }>(
      base,
      `SELECT s.id AS site_id, sv.kind, sv.label, p.ends_on FROM services sv
         JOIN sites s ON sv.site_id IN (s.id, s.network_id) JOIN clients c ON c.id = s.client_id
         JOIN service_periods p ON p.id = (SELECT p2.id FROM service_periods p2 WHERE p2.service_id = sv.id ORDER BY p2.starts_on DESC LIMIT 1)
        WHERE sv.status = 'actif' AND sv.archived_at IS NULL AND (s.name LIKE ? OR s.url LIKE ? OR c.name LIKE ?)
        ORDER BY p.ends_on`,
      [m, m, m],
    ),
    lignes<{ id: string; subject: string; to_email: string; status: string; created_at: Date }>(
      base,
      `SELECT e.id, e.subject, e.to_email, e.status, e.created_at FROM outbound_emails e
         LEFT JOIN clients c ON c.id = e.client_id
        WHERE e.subject LIKE ? OR e.to_email LIKE ? OR e.to_name LIKE ? OR c.name LIKE ?
        ORDER BY e.created_at DESC LIMIT ${LIMITE}`,
      [m, m, m, m],
    ),
    lignes<{ id: string; company_name: string; city: string | null; email: string | null }>(
      base,
      `SELECT id, company_name, city, email FROM prospects
        WHERE company_name LIKE ? OR email LIKE ? OR website LIKE ? OR CONCAT_WS(' ', first_name, last_name) LIKE ?
        ORDER BY company_name LIMIT ${LIMITE}`,
      [m, m, m, m],
    ),
  ]);
  return [
    ...clients.map((c) => ({
      type: "client" as const, id: c.id, href: `/clients/${c.id}`, titre: c.name,
      detail: [c.contact?.trim(), c.archived_at ? "archivé" : null].filter(Boolean).join(" · ") || null,
    })),
    ...sites.map((s) => {
      const liste = contrats.filter((c) => c.site_id === s.id).map((c) => `${c.kind === "autre" && c.label ? c.label : TYPES_PRESTATION[c.kind]} jusqu'au ${dateFr(iso(c.ends_on)!)}`);
      return {
        type: "site" as const, id: s.id, href: `/sites/${s.id}`, titre: s.name,
        detail: [s.client_name, liste.length ? liste.join(" · ") : "aucun contrat en cours", s.archived_at ? "archivé" : null].filter(Boolean).join(" · "),
      };
    }),
    ...emails.map((e) => ({
      type: "email" as const, id: e.id, href: `/emails/${e.id}`, titre: e.subject,
      detail: `${e.to_email} · ${STATUTS_EMAIL[e.status] ?? e.status} · ${dateFr(e.created_at.toISOString().slice(0, 10))}`,
    })),
    ...prospects.map((p) => ({
      type: "prospect" as const, id: p.id, href: `/prospection/${p.id}`, titre: p.company_name, detail: [p.city, p.email].filter(Boolean).join(" · ") || null,
    })),
  ];
}
