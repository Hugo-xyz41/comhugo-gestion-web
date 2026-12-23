import { z } from "zod";
import { journaliser } from "@/lib/auth/commun";
import { executer, lignes, type Requetable } from "@/lib/db";
import { AUTRE, estO2switch, FOURNISSEURS, type Hebergement } from "./libelles";
import { sitePrincipal } from "./reseau";
import { analyser, echec, estUuid, texteLibre, type Auteur, type ResultatMetier } from "./validation";

export { AUTRE, choixFournisseur, estO2switch, FOURNISSEURS, TITULAIRES, type Hebergement, type Titulaire } from "./libelles";

/**
 * Où est le site (carte « Hébergement et nom de domaine », haut de la fiche du site) : chez qui est le nom de domaine,
 * chez qui est l'hébergement, qui est titulaire de chaque contrat, et pour o2switch le serveur et la lune.
 * Rangé dans la fiche technique (`tech_profiles`) : hébergeur et registrar y étaient déjà.
 */

const titulaire = z.enum(["", "hugo", "client"], { message: "Choix invalide." }).transform((v) => (v === "" ? null : v));
const choix = z.string().trim().refine((v) => v === "" || v === AUTRE || (FOURNISSEURS as readonly string[]).includes(v), "Choix invalide.");

const schema = z
  .object({
    registrar: choix,
    registrar_autre: texteLibre(150),
    registrar_titulaire: titulaire,
    hebergeur: choix,
    hebergeur_autre: texteLibre(150),
    hebergeur_titulaire: titulaire,
    serveur: texteLibre(100),
    lune: texteLibre(100),
  })
  .superRefine((v, ctx) => {
    if (v.registrar === AUTRE && !v.registrar_autre) ctx.addIssue({ code: "custom", path: ["registrar_autre"], message: "Indiquez chez qui est le nom de domaine." });
    if (v.hebergeur === AUTRE && !v.hebergeur_autre) ctx.addIssue({ code: "custom", path: ["hebergeur_autre"], message: "Indiquez l'hébergeur." });
  })
  .transform((v) => {
    const hebergeur = v.hebergeur === AUTRE ? v.hebergeur_autre : v.hebergeur || null;
    const o2 = estO2switch(hebergeur);
    return {
      registrar: v.registrar === AUTRE ? v.registrar_autre : v.registrar || null,
      registrarTitulaire: v.registrar_titulaire,
      hebergeur,
      hebergeurTitulaire: v.hebergeur_titulaire,
      serveur: o2 ? v.serveur : null,
      lune: o2 ? v.lune : null,
    } satisfies Hebergement;
  });

export const CHAMPS_HEBERGEMENT = ["registrar", "registrar_autre", "registrar_titulaire", "hebergeur", "hebergeur_autre", "hebergeur_titulaire", "serveur", "lune"];

export async function modifierHebergement(base: Requetable, siteId: string, donnees: Record<string, unknown>, auteur: Auteur): Promise<ResultatMetier> {
  if (!estUuid(siteId)) return echec("Site introuvable.");
  const [site] = await lignes<{ name: string }>(base, "SELECT name FROM sites WHERE id = ?", [siteId]);
  if (!site) return echec("Site introuvable.");
  const analyse = analyser(schema, Object.fromEntries(CHAMPS_HEBERGEMENT.map((c) => [c, donnees[c] ?? ""])));
  if (!analyse.ok) return analyse;
  const h = analyse.valeurs;
  // Site rattaché à un multisite : ce qui est identique au site principal n'est pas recopié, pour suivre ses changements d'hébergement.
  const principal = await sitePrincipal(base, siteId);
  if (principal !== siteId) {
    const [p] = await lignes<{ host: string | null; host_holder: string | null; host_server: string | null; host_lune: string | null }>(
      base,
      "SELECT host, host_holder, host_server, host_lune FROM tech_profiles WHERE site_id = ?",
      [principal],
    );
    if (p && h.hebergeur === p.host && h.hebergeurTitulaire === p.host_holder && h.serveur === p.host_server && h.lune === p.host_lune)
      Object.assign(h, { hebergeur: null, hebergeurTitulaire: null, serveur: null, lune: null });
  }
  await executer(
    base,
    `INSERT INTO tech_profiles (site_id, registrar, registrar_holder, host, host_holder, host_server, host_lune, updated_by, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, UTC_TIMESTAMP(3), UTC_TIMESTAMP(3))
     ON DUPLICATE KEY UPDATE registrar = VALUES(registrar), registrar_holder = VALUES(registrar_holder), host = VALUES(host), host_holder = VALUES(host_holder),
       host_server = VALUES(host_server), host_lune = VALUES(host_lune), updated_by = VALUES(updated_by), updated_at = VALUES(updated_at)`,
    [siteId, h.registrar, h.registrarTitulaire, h.hebergeur, h.hebergeurTitulaire, h.serveur, h.lune, auteur.userId],
  );
  await journaliser(base, { ...auteur, action: "hebergement_modifie", entite: { type: "site", id: siteId }, details: { libelle: `Hébergement de ${site.name} modifié`, ...h } });
  return { ok: true };
}

/** Serveurs et lunes o2switch déjà saisis sur les autres sites : proposés à la saisie pour garder les mêmes noms. */
export async function serveursConnus(base: Requetable): Promise<{ serveurs: string[]; lunes: string[] }> {
  const l = await lignes<{ host_server: string | null; host_lune: string | null }>(
    base,
    "SELECT DISTINCT host_server, host_lune FROM tech_profiles WHERE host_server IS NOT NULL OR host_lune IS NOT NULL",
  );
  const tri = (v: (string | null)[]) => [...new Set(v.filter((x): x is string => Boolean(x)))].sort((a, b) => a.localeCompare(b, "fr"));
  return { serveurs: tri(l.map((x) => x.host_server)), lunes: tri(l.map((x) => x.host_lune)) };
}
