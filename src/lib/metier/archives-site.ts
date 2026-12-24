import { journaliser } from "@/lib/auth/commun";
import { executer, type Requetable } from "@/lib/db";
import { clientNonModifiable } from "./contacts";
import { aujourdhuiParis } from "./dates";
import { LIEUX_ARCHIVE, type LieuArchive } from "./libelles";
import { sitePrincipal } from "./reseau";
import { lireSite } from "./sites";
import { dateValide, echec, formaterDate, type Auteur, type ResultatMetier } from "./validation";

const COLONNES: Record<LieuArchive, string> = { serveur: "backup_server_on", ordinateur: "backup_local_on" };

/** Note (ou efface, avec null) la date de la dernière archive d'un site. En multisite, elle vaut pour tout le réseau. Ne crée aucune archive. */
export async function noterArchive(
  base: Requetable,
  siteId: string,
  lieu: unknown,
  date: unknown,
  auteur: Auteur,
  aujourdhui = aujourdhuiParis(),
): Promise<ResultatMetier> {
  if (typeof lieu !== "string" || !Object.hasOwn(LIEUX_ARCHIVE, lieu)) return echec("Type d'archive invalide.");
  if (date !== null && !(typeof date === "string" && dateValide(date))) return echec("Date invalide.");
  if (date !== null && date > aujourdhui) return echec("La date ne peut pas être dans le futur.");
  const site = await lireSite(base, siteId);
  if (!site) return echec("Site introuvable.");
  if (site.archiveLe) return echec("Ce site est archivé : restaurez-le pour le modifier.");
  const erreur = await clientNonModifiable(base, site.clientId);
  if (erreur) return echec(erreur);
  const type = lieu as LieuArchive;
  const avant = site.archives[type];
  if (avant === date) return { ok: true };
  const principal = await sitePrincipal(base, siteId);
  await executer(base, `UPDATE sites SET ${COLONNES[type]} = ?, updated_at = UTC_TIMESTAMP(3) WHERE id = ?`, [date, principal]);
  await journaliser(base, {
    ...auteur,
    action: "archive_site_notee",
    entite: { type: "site", id: principal },
    details: {
      libelle: `${site.reseauNom ?? site.nom}, ${type === "serveur" ? "sur le serveur" : "sur l'ordinateur"}`,
      client_id: site.clientId,
      avant: avant ? formaterDate(avant) : "aucune",
      apres: date ? formaterDate(date) : "aucune",
    },
  });
  return { ok: true };
}
