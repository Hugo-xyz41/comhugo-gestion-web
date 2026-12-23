import { lignes, type Requetable } from "@/lib/db";
import { comparerVersions, faillesExtension, type Alerte } from "@/lib/technique/alertes";
import { aujourdhuiParis } from "./dates";
import { apercuEmailMiseAJour, dernieresMisesAJour, fraicheur, type ApercuEmailMaj, type NiveauFraicheur } from "./mises-a-jour";
import { listerInterventions, lireFailles } from "./technique";

/**
 * « Tournée de maintenance » du mois (demande de Hugo du 15/12/2026) : tous les sites sous contrat de maintenance,
 * du plus en retard au plus récent, avec ce qu'il y a à faire sur chacun (extensions en retard, failles connues,
 * alertes PHP, SSL, WordPress). Le bouton « Fait » de chaque site note la mise à jour et envoie l'e-mail
 * « Votre site web a été mis à jour » au client après confirmation (même règle que le bouton de la fiche du site).
 */

export type ExtensionARetoucher = { nom: string; version: string | null; derniere: string | null; faille: boolean };

export type SiteTournee = {
  id: string;
  nom: string;
  url: string;
  clientId: string;
  clientNom: string;
  formule: string | null;
  /** Autres sites du réseau multisite, mis à jour en même temps. */
  rattaches: string[];
  derniereMaj: string | null;
  jours: number | null;
  niveau: NiveauFraicheur;
  libelle: string;
  faitCeMois: boolean;
  extensions: ExtensionARetoucher[];
  alertes: Alerte[];
  email: ApercuEmailMaj;
};

export type Tournee = { mois: string; debutMois: string; sites: SiteTournee[]; faits: number; total: number };

const MOIS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];

/** Alertes utiles pendant la tournée : la liste des extensions est affichée à part ; la fiche vide n'empêche pas la mise à jour. */
const CODES_A_MASQUER = new Set(["fiche_vide", "extensions_retard"]);

export async function tourneeMaintenance(base: Requetable, aujourdhui = aujourdhuiParis()): Promise<Tournee> {
  const debutMois = `${aujourdhui.slice(0, 7)}-01`;
  const [sites, majs, interventions, extensions, failles, rattaches] = await Promise.all([
    lignes<{ id: string; name: string; url: string; client_id: string; client_name: string; plan_name: string | null }>(
      base,
      `SELECT s.id, s.name, s.url, c.id AS client_id, c.name AS client_name,
              (SELECT mp.name FROM services sv2 LEFT JOIN maintenance_plans mp ON mp.id = sv2.plan_id
                WHERE sv2.site_id = s.id AND sv2.status = 'actif' AND sv2.archived_at IS NULL
                  AND sv2.kind IN ('maintenance', 'hebergement_domaine_maintenance') ORDER BY mp.name IS NULL, sv2.created_at LIMIT 1) AS plan_name
         FROM sites s JOIN clients c ON c.id = s.client_id
        WHERE s.archived_at IS NULL AND c.archived_at IS NULL
          AND EXISTS (SELECT 1 FROM services sv WHERE sv.site_id = s.id AND sv.status = 'actif' AND sv.archived_at IS NULL
                        AND sv.kind IN ('maintenance', 'hebergement_domaine_maintenance'))`,
    ),
    dernieresMisesAJour(base),
    listerInterventions(base, { avecFichesVides: true }),
    lignes<{ site_id: string; name: string; version: string | null; latest_version: string | null; directory_status: string | null; wporg_slug: string | null }>(
      base,
      "SELECT site_id, name, version, latest_version, directory_status, wporg_slug FROM site_plugins ORDER BY name",
    ),
    lireFailles(base),
    lignes<{ network_id: string; name: string }>(base, "SELECT network_id, name FROM sites WHERE network_id IS NOT NULL AND archived_at IS NULL ORDER BY name"),
  ]);
  const alertesParSite = new Map(interventions.map((i) => [i.siteId, i.alertes]));
  const emails = await Promise.all(sites.map((s) => apercuEmailMiseAJour(base, s.id, aujourdhui)));

  const liste: SiteTournee[] = sites.map((s, i) => {
    const derniere = majs.get(s.id) ?? null;
    const f = fraicheur(derniere, aujourdhui);
    const aRetoucher = extensions
      .filter((e) => e.site_id === s.id)
      .map((e) => ({
        nom: e.name,
        version: e.version,
        derniere: e.directory_status === "present" && comparerVersions(e.version, e.latest_version) === -1 ? e.latest_version : null,
        faille: faillesExtension({ version: e.version, identifiant: e.wporg_slug }, failles).length > 0,
      }))
      .filter((e) => e.derniere || e.faille)
      .sort((a, b) => Number(b.faille) - Number(a.faille) || a.nom.localeCompare(b.nom, "fr"));
    return {
      id: s.id,
      nom: s.name,
      url: s.url,
      clientId: s.client_id,
      clientNom: s.client_name,
      formule: s.plan_name,
      rattaches: rattaches.filter((r) => r.network_id === s.id).map((r) => r.name),
      derniereMaj: derniere,
      jours: f.jours,
      niveau: f.niveau,
      libelle: f.libelle,
      faitCeMois: derniere !== null && derniere >= debutMois,
      extensions: aRetoucher,
      alertes: (alertesParSite.get(s.id) ?? []).filter((a) => !CODES_A_MASQUER.has(a.code)),
      email: emails[i],
    };
  });

  // À faire d'abord (jamais mis à jour, puis le plus ancien), les sites déjà faits ce mois-ci à la fin.
  liste.sort(
    (a, b) =>
      Number(a.faitCeMois) - Number(b.faitCeMois) ||
      (a.derniereMaj === null ? -1 : 0) - (b.derniereMaj === null ? -1 : 0) ||
      (a.derniereMaj ?? "").localeCompare(b.derniereMaj ?? "") ||
      a.nom.localeCompare(b.nom, "fr"),
  );
  const [annee, mois] = aujourdhui.split("-");
  return {
    mois: `${MOIS[Number(mois) - 1]} ${annee}`,
    debutMois,
    sites: liste,
    faits: liste.filter((s) => s.faitCeMois).length,
    total: liste.length,
  };
}
