import { journaliser } from "@/lib/auth/commun";
import { executer, lignes, type Requetable } from "@/lib/db";
import { echec, estUuid, type Auteur, type ResultatMetier } from "./validation";

/**
 * Logos des sites. Le navigateur ajuste l'image choisie dans un carré blanc de 256 × 256 pixels et l'envoie en PNG :
 * l'image d'origine n'est jamais envoyée. Le serveur n'accepte qu'un PNG de ce format exact.
 */

export const COTE_LOGO = 256;
export const POIDS_MAX_LOGO = 500_000;

const SIGNATURE_PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

/** Vrai PNG carré de 256 pixels (signature et en-tête IHDR lus directement). */
export function estLogoValide(image: Buffer): boolean {
  if (image.length < 33 || image.length > POIDS_MAX_LOGO) return false;
  if (!image.subarray(0, 8).equals(SIGNATURE_PNG)) return false;
  if (image.toString("latin1", 12, 16) !== "IHDR") return false;
  return image.readUInt32BE(16) === COTE_LOGO && image.readUInt32BE(20) === COTE_LOGO;
}

export async function enregistrerLogo(base: Requetable, siteId: string, image: Buffer, auteur: Auteur): Promise<ResultatMetier> {
  if (!estUuid(siteId)) return echec("Site introuvable.");
  const [site] = await lignes<{ id: string }>(base, "SELECT id FROM sites WHERE id = ?", [siteId]);
  if (!site) return echec("Site introuvable.");
  if (!estLogoValide(image)) return echec("Image non reconnue : choisissez un fichier PNG, JPEG, WebP, GIF ou SVG.");
  await executer(
    base,
    `INSERT INTO site_logos (site_id, image, size_bytes, updated_by, updated_at) VALUES (?, ?, ?, ?, UTC_TIMESTAMP(3))
     ON DUPLICATE KEY UPDATE image = VALUES(image), size_bytes = VALUES(size_bytes), updated_by = VALUES(updated_by), updated_at = VALUES(updated_at)`,
    [siteId, image, image.length, auteur.userId],
  );
  await journaliser(base, { ...auteur, action: "logo_modifie", entite: { type: "site", id: siteId }, details: { octets: image.length } });
  return { ok: true };
}

export async function supprimerLogo(base: Requetable, siteId: string, auteur: Auteur): Promise<ResultatMetier> {
  if (!estUuid(siteId)) return echec("Site introuvable.");
  const r = await executer(base, "DELETE FROM site_logos WHERE site_id = ?", [siteId]);
  if (r.affectedRows !== 1) return echec("Ce site n'a pas de logo.");
  await journaliser(base, { ...auteur, action: "logo_retire", entite: { type: "site", id: siteId }, details: {} });
  return { ok: true };
}

export async function lireLogo(base: Requetable, siteId: string): Promise<Buffer | null> {
  if (!estUuid(siteId)) return null;
  const [l] = await lignes<{ image: Buffer }>(base, "SELECT image FROM site_logos WHERE site_id = ?", [siteId]);
  return l ? l.image : null;
}

/** Adresse du logo ; la version (date de modification) change l'adresse à chaque nouveau logo, ce qui permet de le garder en cache. */
export const adresseLogo = (siteId: string, version: string) => `/logos/${siteId}?v=${encodeURIComponent(version)}`;

/** Expression SQL de la version du logo d'un site (alias s = sites), ou NULL. */
export const SQL_VERSION_LOGO = "(SELECT DATE_FORMAT(sl.updated_at, '%Y%m%d%H%i%s%f') FROM site_logos sl WHERE sl.site_id = s.id)";

/** Délai avant un nouvel essai automatique de récupération du favicon d'un site sans logo. */
export const JOURS_ENTRE_ESSAIS_FAVICON = 30;

/** Sites actifs sans logo dont le favicon n'a pas été cherché depuis un mois (récupération automatique). */
export async function faviconsAChercher(base: Requetable, siteId?: string): Promise<{ id: string; url: string }[]> {
  const sites = await lignes<{ id: string; url: string }>(
    base,
    `SELECT s.id, s.url FROM sites s JOIN clients c ON c.id = s.client_id
      WHERE s.archived_at IS NULL AND c.archived_at IS NULL
        AND NOT EXISTS (SELECT 1 FROM site_logos sl WHERE sl.site_id = s.id)
        AND (s.favicon_checked_at IS NULL OR s.favicon_checked_at < UTC_TIMESTAMP(3) - INTERVAL ? DAY)
        ${siteId ? "AND s.id = ?" : ""}
      ORDER BY s.name LIMIT 50`,
    siteId ? [JOURS_ENTRE_ESSAIS_FAVICON, siteId] : [JOURS_ENTRE_ESSAIS_FAVICON],
  );
  return sites;
}

export async function noterEssaiFavicon(base: Requetable, siteId: string): Promise<void> {
  if (estUuid(siteId)) await executer(base, "UPDATE sites SET favicon_checked_at = UTC_TIMESTAMP(3) WHERE id = ?", [siteId]);
}
