import { randomUUID } from "node:crypto";
import type { Pool } from "mysql2/promise";
import { z } from "zod";
import { journaliser } from "@/lib/auth/commun";
import { executer, lignes, transaction, type Requetable } from "@/lib/db";
import { alertesSite, type Alerte, type CyclePhp, type References } from "@/lib/technique/alertes";
import type { FailleConnue } from "@/lib/technique/failles";
import { chiffrer, dechiffrer } from "@/lib/securite/chiffrement";
import { lireSanteSite, TAILLE_MAX_SANTE, type SanteSite } from "@/lib/technique/sante-site";
import { chercherExtension, cyclesPhp, derniereVersionWordpress, infoExtension, OUTILS_REELS, type Outils } from "@/lib/technique/sources";
import type { AlerteSitemap } from "@/lib/google/search-console";
import { alertesSitemapsParSite, searchConsoleDuSite } from "./search-console";
import { aujourdhuiParis } from "./dates";
import { lireReglages } from "./reglages";
import { sitePrincipal } from "./reseau";
import { heureParis } from "./rappels";
import { analyser, dateFacultative, echec, estUuid, texteLibre, type Auteur, type ResultatMetier } from "./validation";
import type { Titulaire } from "./libelles";

/**
 * Étape 5 : fiche technique de chaque site, extensions WordPress, contrôles automatiques de nuit et alertes internes.
 * Jamais de mot de passe : seulement une référence vers le gestionnaire de mots de passe de Hugo.
 * Les contrôles automatiques ne consultent que des sources publiques et n'envoient aucun e-mail.
 */

// ── Fiche technique ─────────────────────────────────────────────────────────

export type Profil = {
  cms: string | null;
  wpVersion: string | null;
  theme: string | null;
  themeVersion: string | null;
  constructeur: string | null;
  phpVersion: string | null;
  baseVersion: string | null;
  hebergeur: string | null;
  serveur: string | null;
  typeHebergement: string | null;
  domaine: string | null;
  registrar: string | null;
  /** Carte « Hébergement et nom de domaine » (voir hebergement.ts). */
  registrarTitulaire: Titulaire | null;
  hebergeurTitulaire: Titulaire | null;
  serveurO2switch: string | null;
  lune: string | null;
  sslActif: boolean | null;
  sslExpireLe: string | null;
  parefeu: string | null;
  antispam: string | null;
  extensionSecurite: string | null;
  sauvegardesAuto: boolean | null;
  frequenceSauvegardes: string | null;
  derniereSauvegardeVerifiee: string | null;
  protectionAdmin: string | null;
  doubleAuthentification: boolean | null;
  autresSecurite: string | null;
  referenceAcces: string | null;
  notes: string | null;
  verifieLe: string | null;
  modifieLe: Date;
};

type LigneProfil = {
  cms: string | null; wp_version: string | null; theme: string | null; theme_version: string | null; builder: string | null;
  php_version: string | null; db_version: string | null; host: string | null; server: string | null; hosting_type: string | null;
  domain: string | null; registrar: string | null; registrar_holder: Titulaire | null; host_holder: Titulaire | null;
  host_server: string | null; host_lune: string | null; ssl_active: number | null; ssl_expires_on: string | null; firewall: string | null;
  antispam: string | null; security_plugin: string | null; auto_backups: number | null; backup_frequency: string | null;
  last_backup_checked_on: string | null; admin_protection: string | null; two_factor: number | null; other_security: string | null;
  password_ref: string | null; notes: string | null; checked_on: string | null; updated_at: Date;
};

const booleen = (v: number | null) => (v === null ? null : Boolean(v));

const versProfil = (l: LigneProfil): Profil => ({
  cms: l.cms, wpVersion: l.wp_version, theme: l.theme, themeVersion: l.theme_version, constructeur: l.builder,
  phpVersion: l.php_version, baseVersion: l.db_version, hebergeur: l.host, serveur: l.server, typeHebergement: l.hosting_type,
  domaine: l.domain, registrar: l.registrar, registrarTitulaire: l.registrar_holder, hebergeurTitulaire: l.host_holder,
  serveurO2switch: l.host_server, lune: l.host_lune, sslActif: booleen(l.ssl_active), sslExpireLe: l.ssl_expires_on, parefeu: l.firewall,
  antispam: l.antispam, extensionSecurite: l.security_plugin, sauvegardesAuto: booleen(l.auto_backups), frequenceSauvegardes: l.backup_frequency,
  derniereSauvegardeVerifiee: l.last_backup_checked_on, protectionAdmin: l.admin_protection, doubleAuthentification: booleen(l.two_factor),
  autresSecurite: l.other_security, referenceAcces: l.password_ref, notes: l.notes, verifieLe: l.checked_on, modifieLe: l.updated_at,
});

/** Champs du formulaire → colonnes. */
const COLONNES = {
  cms: "cms", wp_version: "wp_version", theme: "theme", theme_version: "theme_version", constructeur: "builder", php_version: "php_version",
  base_version: "db_version", serveur: "server", type_hebergement: "hosting_type", domaine: "domain",
  ssl_actif: "ssl_active", ssl_expire_le: "ssl_expires_on", parefeu: "firewall", antispam: "antispam", extension_securite: "security_plugin",
  sauvegardes_auto: "auto_backups", frequence_sauvegardes: "backup_frequency", derniere_sauvegarde: "last_backup_checked_on",
  protection_admin: "admin_protection", double_authentification: "two_factor", autres_securite: "other_security", reference_acces: "password_ref",
  notes: "notes",
} as const;
export const CHAMPS_FICHE = Object.keys(COLONNES);

const court = (max: number) => texteLibre(max);
const ouiNon = z.enum(["", "oui", "non"], { message: "Choix invalide." }).transform((v) => (v === "" ? null : v === "oui" ? 1 : 0));
/** Une référence n'est pas un mot de passe : on refuse ce qui ressemble à « mot de passe : … ». */
const SEMBLE_SECRET = /(mot\s*de\s*passe|password|passwd|mdp|pwd|identifiant|login)\s*[:=]/i;

const schemaProfil = z.object({
  cms: court(60), wp_version: court(30), theme: court(150), theme_version: court(30), constructeur: court(100), php_version: court(30),
  base_version: court(60), serveur: court(150), type_hebergement: court(100), domaine: court(253),
  ssl_actif: ouiNon, ssl_expire_le: dateFacultative, parefeu: court(200), antispam: court(200), extension_securite: court(200),
  sauvegardes_auto: ouiNon, frequence_sauvegardes: court(100), derniere_sauvegarde: dateFacultative, protection_admin: court(300),
  double_authentification: ouiNon, autres_securite: texteLibre(3000),
  reference_acces: texteLibre(300).refine((v) => !v || !SEMBLE_SECRET.test(v), "Indiquez seulement où trouver l'accès (ex. « Bitwarden › Clients › Boulangerie »), jamais le mot de passe."),
  notes: texteLibre(5000),
  verifiee: z.enum(["", "oui"]).optional(),
});

async function controlerSite(base: Requetable, siteId: string): Promise<boolean> {
  return (await adresseDuSite(base, siteId)) !== null;
}

async function adresseDuSite(base: Requetable, siteId: string): Promise<string | null> {
  if (!estUuid(siteId)) return null;
  const [site] = await lignes<{ url: string }>(base, "SELECT url FROM sites WHERE id = ?", [siteId]);
  return site ? site.url : null;
}

export async function lireProfil(base: Requetable, siteId: string): Promise<Profil | null> {
  if (!estUuid(siteId)) return null;
  const [l] = await lignes<LigneProfil>(base, "SELECT * FROM tech_profiles WHERE site_id = ?", [siteId]);
  return l ? versProfil(l) : null;
}

/** Crée ou modifie la fiche. « verifiee » = Hugo a tout vérifié aujourd'hui (date de vérification mise à jour). */
export async function modifierProfil(base: Requetable, siteId: string, donnees: Record<string, unknown>, auteur: Auteur): Promise<ResultatMetier> {
  if (!(await controlerSite(base, siteId))) return echec("Site introuvable.");
  // Un champ absent du formulaire vaut « non renseigné ».
  const complet = Object.fromEntries(CHAMPS_FICHE.map((c) => [c, donnees[c] ?? ""]));
  const analyse = analyser(schemaProfil, { ...complet, verifiee: donnees.verifiee ?? "" });
  if (!analyse.ok) return analyse;
  const v = analyse.valeurs as Record<string, string | number | null>;
  const colonnes = Object.values(COLONNES);
  const valeurs = Object.keys(COLONNES).map((c) => v[c] ?? null);
  const verifie = analyse.valeurs.verifiee === "oui" ? aujourdhuiParis() : null;
  await executer(
    base,
    `INSERT INTO tech_profiles (site_id, ${colonnes.join(", ")}, checked_on, updated_by, created_at, updated_at)
     VALUES (?, ${colonnes.map(() => "?").join(", ")}, ?, ?, UTC_TIMESTAMP(3), UTC_TIMESTAMP(3))
     ON DUPLICATE KEY UPDATE ${colonnes.map((c) => `${c} = VALUES(${c})`).join(", ")},
       checked_on = COALESCE(VALUES(checked_on), checked_on), updated_by = VALUES(updated_by), updated_at = VALUES(updated_at)`,
    [siteId, ...valeurs, verifie, auteur.userId],
  );
  await journaliser(base, { ...auteur, action: "fiche_technique_modifiee", entite: { type: "site", id: siteId }, details: { verifiee: Boolean(verifie) } });
  return { ok: true };
}

/** « J'ai vérifié la fiche aujourd'hui » (et toutes ses extensions). */
export async function marquerVerifiee(base: Requetable, siteId: string, auteur: Auteur): Promise<ResultatMetier> {
  if (!(await controlerSite(base, siteId))) return echec("Site introuvable.");
  const jour = aujourdhuiParis();
  const r = await executer(base, "UPDATE tech_profiles SET checked_on = ?, updated_by = ?, updated_at = UTC_TIMESTAMP(3) WHERE site_id = ?", [jour, auteur.userId, siteId]);
  if (r.affectedRows !== 1) return echec("Remplissez d'abord la fiche technique.");
  await executer(base, "UPDATE site_plugins SET checked_on = ?, updated_at = UTC_TIMESTAMP(3) WHERE site_id = ?", [jour, siteId]);
  await journaliser(base, { ...auteur, action: "fiche_technique_verifiee", entite: { type: "site", id: siteId }, details: {} });
  return { ok: true };
}

// ── Extensions ──────────────────────────────────────────────────────────────

export type Extension = {
  id: string;
  siteId: string;
  nom: string;
  version: string | null;
  active: boolean;
  verifieeLe: string | null;
  commentaires: string | null;
  identifiant: string | null;
  identifiantManuel: boolean;
  derniereVersion: string | null;
  annuaire: "present" | "absent" | "ferme" | null;
  controleeLe: Date | null;
};

type LigneExtension = {
  id: string; site_id: string; name: string; version: string | null; active: number; checked_on: string | null; comments: string | null;
  wporg_slug: string | null; slug_manual: number; latest_version: string | null; directory_status: Extension["annuaire"]; directory_checked_at: Date | null;
};

const versExtension = (l: LigneExtension): Extension => ({
  id: l.id, siteId: l.site_id, nom: l.name, version: l.version, active: Boolean(l.active), verifieeLe: l.checked_on, commentaires: l.comments,
  identifiant: l.wporg_slug, identifiantManuel: Boolean(l.slug_manual), derniereVersion: l.latest_version, annuaire: l.directory_status,
  controleeLe: l.directory_checked_at,
});

export async function listerExtensions(base: Requetable, siteId: string): Promise<Extension[]> {
  if (!estUuid(siteId)) return [];
  const r = await lignes<LigneExtension>(base, "SELECT * FROM site_plugins WHERE site_id = ? ORDER BY active DESC, name", [siteId]);
  return r.map(versExtension);
}

export async function lireExtension(base: Requetable, id: string): Promise<Extension | null> {
  if (!estUuid(id)) return null;
  const [l] = await lignes<LigneExtension>(base, "SELECT * FROM site_plugins WHERE id = ?", [id]);
  return l ? versExtension(l) : null;
}

const schemaExtension = z.object({
  nom: z.string().trim().min(1, "Indiquez le nom de l'extension.").max(200, "200 caractères au maximum."),
  version: texteLibre(50),
  active: z.enum(["oui", "non"], { message: "Choix invalide." }),
  verifiee_le: dateFacultative,
  commentaires: texteLibre(2000),
  identifiant: texteLibre(200).refine((v) => !v || /^[a-z0-9-]+$/.test(v), "Identifiant de l'annuaire : lettres minuscules, chiffres et tirets (ex. contact-form-7)."),
});

/** Ajoute (id null) ou modifie une extension. Un identifiant saisi à la main n'est plus jamais recherché automatiquement. */
export async function enregistrerExtension(
  base: Requetable,
  siteId: string,
  id: string | null,
  donnees: Record<string, unknown>,
  auteur: Auteur,
): Promise<ResultatMetier<{ id: string }>> {
  if (!(await controlerSite(base, siteId))) return echec("Site introuvable.");
  const actuelle = id ? await lireExtension(base, id) : null;
  if (id && (!actuelle || actuelle.siteId !== siteId)) return echec("Extension introuvable.");
  const analyse = analyser(schemaExtension, donnees);
  if (!analyse.ok) return analyse;
  const v = analyse.valeurs;
  const [doublon] = await lignes<{ id: string }>(base, "SELECT id FROM site_plugins WHERE site_id = ? AND name = ? AND id <> ?", [siteId, v.nom, id ?? ""]);
  if (doublon) return echec("Certains champs sont à corriger.", { nom: "Cette extension figure déjà dans la liste." });
  const identifiantChange = (v.identifiant ?? null) !== (actuelle?.identifiant ?? null);
  const nouvelId = id ?? randomUUID();
  if (actuelle) {
    await executer(
      base,
      `UPDATE site_plugins SET name = ?, version = ?, active = ?, checked_on = ?, comments = ?, updated_at = UTC_TIMESTAMP(3)
              ${identifiantChange ? ", wporg_slug = ?, slug_manual = 1, latest_version = NULL, directory_status = NULL, directory_checked_at = NULL" : ""}
        WHERE id = ?`,
      [v.nom, v.version, v.active === "oui" ? 1 : 0, v.verifiee_le, v.commentaires, ...(identifiantChange ? [v.identifiant] : []), nouvelId],
    );
  } else {
    await executer(
      base,
      `INSERT INTO site_plugins (id, site_id, name, version, active, checked_on, comments, wporg_slug, slug_manual, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, UTC_TIMESTAMP(3), UTC_TIMESTAMP(3))`,
      [nouvelId, siteId, v.nom, v.version, v.active === "oui" ? 1 : 0, v.verifiee_le, v.commentaires, v.identifiant, v.identifiant ? 1 : 0],
    );
  }
  await journaliser(base, {
    ...auteur,
    action: actuelle ? "extension_modifiee" : "extension_ajoutee",
    entite: { type: "site", id: siteId },
    details: { libelle: `${v.nom}${v.version ? ` ${v.version}` : ""}` },
  });
  return { ok: true, id: nouvelId };
}

export async function supprimerExtension(base: Requetable, siteId: string, id: string, auteur: Auteur): Promise<ResultatMetier> {
  const actuelle = await lireExtension(base, id);
  if (!actuelle || actuelle.siteId !== siteId) return echec("Extension introuvable.");
  await executer(base, "DELETE FROM site_plugins WHERE id = ?", [id]);
  await journaliser(base, { ...auteur, action: "extension_retiree", entite: { type: "site", id: siteId }, details: { libelle: actuelle.nom } });
  return { ok: true };
}

/** Colonnes de la fiche remplies par la « Santé du site » (celles que « Vider » peut aussi effacer). */
const COLONNES_SANTE = ["wp_version", "theme", "theme_version", "builder", "php_version", "db_version", "server"] as const;

/**
 * Vide la liste des extensions d'un site (par exemple après avoir collé la « Santé du site » d'un autre site sur cette fiche).
 * Avec « infos » : efface aussi ce que la « Santé du site » remplit (WordPress, thème, constructeur, PHP, base, serveur) et la date
 * de vérification de la fiche. Les champs saisis à la main (hébergeur, sécurité, accès, notes…) ne sont jamais touchés.
 */
export async function viderSante(
  base: Pool,
  siteId: string,
  options: { infos: boolean },
  auteur: Auteur,
): Promise<ResultatMetier<{ extensions: number }>> {
  if (!(await controlerSite(base, siteId))) return echec("Site introuvable.");
  const extensions = await transaction(base, async (c) => {
    const liste = await listerExtensions(c, siteId);
    await executer(c, "DELETE FROM site_plugins WHERE site_id = ?", [siteId]);
    if (options.infos)
      await executer(
        c,
        `UPDATE tech_profiles SET ${COLONNES_SANTE.map((k) => `${k} = NULL`).join(", ")}, checked_on = NULL, updated_by = ?, updated_at = UTC_TIMESTAMP(3)
          WHERE site_id = ?`,
        [auteur.userId, siteId],
      );
    await journaliser(c, {
      ...auteur,
      action: "extensions_videes",
      entite: { type: "site", id: siteId },
      details: { extensions: liste.map((e) => e.nom), infos: options.infos },
    });
    return liste.length;
  });
  return { ok: true, extensions };
}

// ── « Santé du site » collée ────────────────────────────────────────────────

export type Changement = { libelle: string; avant: string | null; apres: string };
export type Apercu = {
  champs: Changement[];
  ajoutees: { nom: string; version: string | null; active: boolean }[];
  modifiees: { nom: string; avant: string; apres: string }[];
  retirees: string[];
  inchangees: number;
  /** Adresse lue dans le texte collé quand elle ne correspond pas au site de la fiche (texte d'un autre site ?), sinon null. */
  autreSite: { lue: string; fiche: string } | null;
};

/** « https://www.Exemple.fr/ » → « exemple.fr » : on compare le domaine, sans www ni protocole. */
export function domaineDe(adresse: string | null | undefined): string | null {
  if (!adresse) return null;
  try {
    const url = new URL(/^[a-z]+:\/\//i.test(adresse.trim()) ? adresse.trim() : `https://${adresse.trim()}`);
    return url.hostname.toLowerCase().replace(/^www\./, "") || null;
  } catch {
    return null;
  }
}

const LIBELLES_SANTE: [keyof SanteSite, keyof Profil, string][] = [
  ["wpVersion", "wpVersion", "Version de WordPress"],
  ["theme", "theme", "Thème"],
  ["themeVersion", "themeVersion", "Version du thème"],
  ["constructeur", "constructeur", "Constructeur de pages"],
  ["phpVersion", "phpVersion", "Version PHP"],
  ["dbVersion", "baseVersion", "Base de données"],
  ["serveur", "serveur", "Serveur web"],
];

const etatExtension = (e: { version: string | null; active: boolean }) => `${e.version ?? "version inconnue"}${e.active ? "" : " (inactive)"}`;

function comparer(sante: SanteSite, profil: Profil | null, extensions: Extension[], adresseSite: string): Apercu {
  const champs: Changement[] = [];
  if (!profil?.cms || !/wordpress/i.test(profil.cms)) champs.push({ libelle: "CMS", avant: profil?.cms ?? null, apres: "WordPress" });
  for (const [cle, cleProfil, libelle] of LIBELLES_SANTE) {
    const apres = sante[cle] as string | null;
    const avant = (profil?.[cleProfil] as string | null) ?? null;
    if (apres && apres !== avant) champs.push({ libelle, avant, apres });
  }
  const parNom = new Map(extensions.map((e) => [e.nom.toLowerCase(), e]));
  const ajoutees: Apercu["ajoutees"] = [];
  const modifiees: Apercu["modifiees"] = [];
  let inchangees = 0;
  for (const lue of sante.extensions) {
    const actuelle = parNom.get(lue.nom.toLowerCase());
    if (!actuelle) ajoutees.push({ nom: lue.nom, version: lue.version, active: lue.active });
    else if (actuelle.version !== lue.version || actuelle.active !== lue.active)
      modifiees.push({ nom: lue.nom, avant: etatExtension(actuelle), apres: etatExtension(lue) });
    else inchangees++;
  }
  const lues = new Set(sante.extensions.map((e) => e.nom.toLowerCase()));
  const retirees = extensions.filter((e) => !lues.has(e.nom.toLowerCase())).map((e) => e.nom);
  const lu = domaineDe(sante.adresse);
  const fiche = domaineDe(adresseSite);
  const autreSite = lu && fiche && lu !== fiche ? { lue: sante.adresse!, fiche: adresseSite } : null;
  return { champs, ajoutees, modifiees, retirees, inchangees, autreSite };
}

const lireTexteSante = (texte: unknown) => lireSanteSite(String(texte ?? "").slice(0, TAILLE_MAX_SANTE));
const ERREUR_SANTE = "Texte non reconnu : dans WordPress, ouvrez Outils › Santé du site › Infos, cliquez sur « Copier les infos du site dans le presse-papiers », puis collez ici.";

/** Ce que le texte collé changerait, sans rien enregistrer. */
export async function apercuSante(base: Requetable, siteId: string, texte: unknown): Promise<ResultatMetier<{ apercu: Apercu }>> {
  const adresse = await adresseDuSite(base, siteId);
  if (adresse === null) return echec("Site introuvable.");
  const sante = lireTexteSante(texte);
  if (!sante) return echec(ERREUR_SANTE, { sante: "Texte non reconnu." });
  return { ok: true, apercu: comparer(sante, await lireProfil(base, siteId), await listerExtensions(base, siteId), adresse) };
}

/**
 * Applique le texte collé : versions, thème, serveur et liste des extensions (ajoutées, mises à jour ; celles qui n'y figurent plus sont retirées).
 * Les champs saisis à la main que le texte ne contient pas (hébergeur, sécurité, référence d'accès…) ne sont pas touchés.
 * Les informations venant d'être relevées sur le site, la fiche et les extensions sont marquées vérifiées aujourd'hui.
 */
export async function appliquerSante(
  base: Pool,
  siteId: string,
  texte: unknown,
  auteur: Auteur,
  options: { autreSiteConfirme?: boolean } = {},
): Promise<ResultatMetier<{ apercu: Apercu }>> {
  const adresse = await adresseDuSite(base, siteId);
  if (adresse === null) return echec("Site introuvable.");
  const sante = lireTexteSante(texte);
  if (!sante) return echec(ERREUR_SANTE, { sante: "Texte non reconnu." });
  // Garde-fou (erreur de Hugo du 15/12/2026) : un texte copié sur un autre site n'est appliqué qu'après confirmation explicite.
  const lu = domaineDe(sante.adresse);
  const fiche = domaineDe(adresse);
  if (lu && fiche && lu !== fiche && !options.autreSiteConfirme)
    return echec(`Ce texte vient de ${sante.adresse}, pas de ${adresse} : rien n'a été enregistré. Vérifiez que vous êtes sur la bonne fiche.`);
  const jour = aujourdhuiParis();
  const apercu = await transaction(base, async (c) => {
    const profil = await lireProfil(c, siteId);
    const extensions = await listerExtensions(c, siteId);
    const resultat = comparer(sante, profil, extensions, adresse);
    const valeurs: Record<string, string | null> = {
      cms: profil?.cms && /wordpress/i.test(profil.cms) ? profil.cms : "WordPress",
      wp_version: sante.wpVersion, theme: sante.theme, theme_version: sante.themeVersion, builder: sante.constructeur,
      php_version: sante.phpVersion, db_version: sante.dbVersion, server: sante.serveur,
    };
    const cles = Object.keys(valeurs);
    await executer(
      c,
      `INSERT INTO tech_profiles (site_id, ${cles.join(", ")}, checked_on, updated_by, created_at, updated_at)
       VALUES (?, ${cles.map(() => "?").join(", ")}, ?, ?, UTC_TIMESTAMP(3), UTC_TIMESTAMP(3))
       ON DUPLICATE KEY UPDATE ${cles.map((k) => `${k} = COALESCE(VALUES(${k}), ${k})`).join(", ")},
         checked_on = VALUES(checked_on), updated_by = VALUES(updated_by), updated_at = VALUES(updated_at)`,
      [siteId, ...cles.map((k) => valeurs[k]), jour, auteur.userId],
    );
    const parNom = new Map(extensions.map((e) => [e.nom.toLowerCase(), e]));
    for (const lue of sante.extensions) {
      const actuelle = parNom.get(lue.nom.toLowerCase());
      if (actuelle)
        await executer(c, "UPDATE site_plugins SET version = ?, active = ?, checked_on = ?, updated_at = UTC_TIMESTAMP(3) WHERE id = ?", [
          lue.version, lue.active ? 1 : 0, jour, actuelle.id,
        ]);
      else
        await executer(
          c,
          `INSERT INTO site_plugins (id, site_id, name, version, active, checked_on, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, UTC_TIMESTAMP(3), UTC_TIMESTAMP(3))`,
          [randomUUID(), siteId, lue.nom, lue.version, lue.active ? 1 : 0, jour],
        );
    }
    const lues = new Set(sante.extensions.map((e) => e.nom.toLowerCase()));
    for (const e of extensions) if (!lues.has(e.nom.toLowerCase())) await executer(c, "DELETE FROM site_plugins WHERE id = ?", [e.id]);
    await journaliser(c, {
      ...auteur,
      action: "sante_site_importee",
      entite: { type: "site", id: siteId },
      details: { ajoutees: resultat.ajoutees.length, modifiees: resultat.modifiees.length, retirees: resultat.retirees, champs: resultat.champs.map((ch) => ch.libelle) },
    });
    return resultat;
  });
  return { ok: true, apercu };
}

// ── Références, contrôles et alertes ────────────────────────────────────────

export type EtatFailles = { configuree: boolean; releveLe: Date | null; nombre: number | null; erreur: string | null; erreurLe: Date | null };

export async function lireReferences(base: Requetable): Promise<References & { releveesLe: Date | null }> {
  const [r, failles] = await Promise.all([
    lignes<{ ref_key: string; value: unknown; fetched_at: Date }>(base, "SELECT ref_key, value, fetched_at FROM tech_references WHERE ref_key IN ('wordpress', 'php')"),
    lireFailles(base),
  ]);
  const valeur = (cle: string) => {
    const v = r.find((l) => l.ref_key === cle)?.value;
    return typeof v === "string" ? JSON.parse(v) : v;
  };
  const wp = valeur("wordpress") as { version?: unknown } | null;
  const php = valeur("php");
  return {
    wordpress: typeof wp?.version === "string" ? wp.version : null,
    php: Array.isArray(php) ? (php as CyclePhp[]) : [],
    failles,
    releveesLe: r.length ? r.map((l) => l.fetched_at).sort((a, b) => b.getTime() - a.getTime())[0] : null,
  };
}

type LigneFaille = {
  vuln_id: string; slug: string; title: string; cvss_score: string | number | null; cvss_rating: string | null; cve: string | null;
  affected: unknown; patched_versions: unknown; link: string | null; published_on: string | Date | null;
};
const json = (v: unknown) => (typeof v === "string" ? JSON.parse(v) : v);

export async function lireFailles(base: Requetable): Promise<FailleConnue[]> {
  const r = await lignes<LigneFaille>(base, "SELECT * FROM plugin_vulnerabilities");
  return r.map((l) => ({
    id: l.vuln_id, slug: l.slug, titre: l.title, gravite: l.cvss_score === null ? null : Number(l.cvss_score), niveau: l.cvss_rating, cve: l.cve,
    plages: json(l.affected) ?? [], corrigeeEn: json(l.patched_versions) ?? [], lien: l.link,
    publieeLe: l.published_on === null ? null : typeof l.published_on === "string" ? l.published_on.slice(0, 10) : l.published_on.toISOString().slice(0, 10),
  }));
}

// ── Clé Wordfence (chiffrée, jamais réaffichée) ─────────────────────────────

const CLE_WORDFENCE = "technique.wordfence_cle";

async function lireCleWordfence(base: Requetable): Promise<string | null> {
  const [l] = await lignes<{ value: string }>(base, "SELECT value FROM app_settings WHERE setting_key = ?", [CLE_WORDFENCE]);
  if (!l) return null;
  try {
    return dechiffrer(l.value);
  } catch {
    return null;
  }
}

export async function etatFailles(base: Requetable): Promise<EtatFailles> {
  const [[cle], [releve], [erreur]] = await Promise.all([
    lignes<{ updated_at: Date }>(base, "SELECT updated_at FROM app_settings WHERE setting_key = ?", [CLE_WORDFENCE]),
    lignes<{ value: unknown; fetched_at: Date }>(base, "SELECT value, fetched_at FROM tech_references WHERE ref_key = 'failles'"),
    lignes<{ value: unknown; fetched_at: Date }>(base, "SELECT value, fetched_at FROM tech_references WHERE ref_key = 'failles_erreur'"),
  ]);
  const v = releve ? (json(releve.value) as { nombre?: number }) : null;
  const e = erreur ? (json(erreur.value) as { erreur?: string }) : null;
  const erreurRecente = erreur && (!releve || erreur.fetched_at > releve.fetched_at);
  return {
    configuree: Boolean(cle),
    releveLe: releve?.fetched_at ?? null,
    nombre: typeof v?.nombre === "number" ? v.nombre : null,
    erreur: erreurRecente ? (e?.erreur ?? "erreur inconnue") : null,
    erreurLe: erreurRecente ? erreur.fetched_at : null,
  };
}

/** Clé d'API Wordfence : lettres, chiffres et quelques signes, sans espace. */
export const formatCleWordfence = (cle: string) => /^[A-Za-z0-9_.:-]{20,200}$/.test(cle);

export async function enregistrerCleWordfence(base: Requetable, saisie: unknown, auteur: Auteur): Promise<ResultatMetier> {
  const cle = String(saisie ?? "").trim();
  if (!formatCleWordfence(cle))
    return echec("Certains champs sont à corriger.", { cle: "Collez la clé telle que Wordfence l'affiche (une longue suite de lettres et de chiffres, sans espace)." });
  await executer(
    base,
    `INSERT INTO app_settings (setting_key, value, updated_by, updated_at) VALUES (?, ?, ?, UTC_TIMESTAMP(3))
     ON DUPLICATE KEY UPDATE value = VALUES(value), updated_by = VALUES(updated_by), updated_at = VALUES(updated_at)`,
    [CLE_WORDFENCE, chiffrer(cle), auteur.userId],
  );
  await journaliser(base, { ...auteur, action: "cle_wordfence_modifiee", entite: { type: "reglages", id: "technique" } });
  return { ok: true };
}

export async function retirerCleWordfence(base: Requetable, auteur: Auteur): Promise<ResultatMetier> {
  const r = await executer(base, "DELETE FROM app_settings WHERE setting_key = ?", [CLE_WORDFENCE]);
  if (r.affectedRows) await journaliser(base, { ...auteur, action: "cle_wordfence_retiree", entite: { type: "reglages", id: "technique" } });
  return { ok: true };
}

export type Controle = { controleLe: Date; sslExpireLe: string | null; sslEmetteur: string | null; sslErreur: string | null };

export async function lireControle(base: Requetable, siteId: string): Promise<Controle | null> {
  if (!estUuid(siteId)) return null;
  const [l] = await lignes<{ checked_at: Date; ssl_expires_on: string | null; ssl_issuer: string | null; ssl_error: string | null }>(
    base,
    "SELECT * FROM tech_checks WHERE site_id = ?",
    [siteId],
  );
  return l ? { controleLe: l.checked_at, sslExpireLe: l.ssl_expires_on, sslEmetteur: l.ssl_issuer, sslErreur: l.ssl_error } : null;
}

function calculerAlertes(
  aujourdhui: string,
  delaiJours: number,
  profil: Profil | null,
  extensions: Extension[],
  controle: Controle | null,
  references: References,
  membreReseau: boolean,
): Alerte[] {
  return alertesSite({
    aujourdhui,
    delaiJours,
    profil,
    extensions,
    controle: controle ? { sslExpireLe: controle.sslExpireLe, sslErreur: controle.sslErreur } : null,
    references,
    membreReseau,
  });
}

/** Alertes de sitemaps (Search Console) ajoutées aux alertes techniques, les plus importantes d'abord. */
function avecSitemaps(alertes: Alerte[], sitemaps: AlerteSitemap[] | undefined): Alerte[] {
  if (!sitemaps?.length) return alertes;
  const rang = { urgent: 0, attention: 1, info: 2 } as const;
  return [...alertes, ...sitemaps.map((a) => ({ code: "sitemap", niveau: a.niveau, message: a.message }))].sort((x, y) => rang[x.niveau] - rang[y.niveau]);
}

export type FicheTechnique = {
  profil: Profil | null;
  extensions: Extension[];
  controle: Controle | null;
  references: References & { releveesLe: Date | null };
  alertes: Alerte[];
  /** Site rattaché à un multisite : ce qui n'est pas rempli ici vient de la fiche du site principal. */
  heriteDe: { profil: boolean; extensions: boolean } | null;
};

/** Champs communs à une installation WordPress multisite (le certificat, le domaine et les dates de vérification restent propres au site). */
const CHAMPS_COMMUNS = [
  "cms", "wpVersion", "theme", "themeVersion", "constructeur", "phpVersion", "baseVersion", "hebergeur", "hebergeurTitulaire", "serveur", "typeHebergement",
  "serveurO2switch", "lune", "parefeu", "antispam", "extensionSecurite", "sauvegardesAuto", "frequenceSauvegardes", "derniereSauvegardeVerifiee",
  "protectionAdmin", "doubleAuthentification", "autresSecurite", "referenceAcces",
] as const satisfies readonly (keyof Profil)[];

/** Fiche du site rattaché, complétée champ par champ par celle du site principal. */
export function completerProfil(propre: Profil | null, principal: Profil | null): Profil | null {
  if (!principal) return propre;
  const communs = Object.fromEntries(CHAMPS_COMMUNS.map((c) => [c, propre?.[c] ?? principal[c]]));
  const base: Profil = propre ?? {
    ...principal, domaine: null, registrar: null, registrarTitulaire: null, sslActif: null, sslExpireLe: null, notes: null, verifieLe: null,
  };
  // Un thème ou une version saisis ici ne se mélangent pas avec ceux du site principal.
  return { ...base, ...communs, ...(propre?.theme ? { themeVersion: propre.themeVersion } : {}) };
}

export async function lireFicheTechnique(base: Requetable, siteId: string): Promise<FicheTechnique> {
  const [profil, extensions, controle, references, reglages, searchConsole] = await Promise.all([
    lireProfil(base, siteId),
    listerExtensions(base, siteId),
    lireControle(base, siteId),
    lireReferences(base),
    lireReglages(base),
    searchConsoleDuSite(base, siteId),
  ]);
  const principal = await sitePrincipal(base, siteId);
  const membre = principal !== siteId;
  const [profilPrincipal, extensionsPrincipal] = membre ? await Promise.all([lireProfil(base, principal), listerExtensions(base, principal)]) : [null, []];
  const herite = membre && extensions.length === 0 && extensionsPrincipal.length > 0;
  return {
    profil: membre ? completerProfil(profil, profilPrincipal) : profil,
    extensions: herite ? extensionsPrincipal : extensions,
    heriteDe: membre ? { profil: profilPrincipal !== null, extensions: herite } : null,
    controle,
    references,
    alertes: avecSitemaps(calculerAlertes(aujourdhuiParis(), reglages.reverificationTechnique, profil, extensions, controle, references, membre), searchConsole?.alertes),
  };
}

export type Intervention = { siteId: string; siteNom: string; url: string; clientId: string; clientNom: string; alertes: Alerte[] };

/** Sites actifs (non archivés, client non archivé) qui ont au moins une alerte, les plus urgents d'abord. */
export async function listerInterventions(base: Requetable, options: { avecFichesVides?: boolean } = {}): Promise<Intervention[]> {
  const [sites, profils, extensions, controles, references, reglages, sitemaps] = await Promise.all([
    lignes<{ id: string; name: string; url: string; client_id: string; client_name: string; network_id: string | null }>(
      base,
      `SELECT s.id, s.name, s.url, s.network_id, c.id AS client_id, c.name AS client_name FROM sites s JOIN clients c ON c.id = s.client_id
        WHERE s.archived_at IS NULL AND c.archived_at IS NULL ORDER BY s.name`,
    ),
    lignes<LigneProfil & { site_id: string }>(base, "SELECT * FROM tech_profiles"),
    lignes<LigneExtension>(base, "SELECT * FROM site_plugins"),
    lignes<{ site_id: string; checked_at: Date; ssl_expires_on: string | null; ssl_issuer: string | null; ssl_error: string | null }>(base, "SELECT * FROM tech_checks"),
    lireReferences(base),
    lireReglages(base),
    alertesSitemapsParSite(base),
  ]);
  const aujourdhui = aujourdhuiParis();
  const rang = { urgent: 0, attention: 1, info: 2 } as const;
  return sites
    .map((s) => {
      const p = profils.find((l) => l.site_id === s.id);
      const c = controles.find((l) => l.site_id === s.id);
      const alertes = avecSitemaps(calculerAlertes(
        aujourdhui,
        reglages.reverificationTechnique,
        p ? versProfil(p) : null,
        extensions.filter((e) => e.site_id === s.id).map(versExtension),
        c ? { controleLe: c.checked_at, sslExpireLe: c.ssl_expires_on, sslEmetteur: c.ssl_issuer, sslErreur: c.ssl_error } : null,
        references,
        s.network_id !== null,
      ), sitemaps.get(s.id)).filter((a) => options.avecFichesVides || a.code !== "fiche_vide");
      return { siteId: s.id, siteNom: s.name, url: s.url, clientId: s.client_id, clientNom: s.client_name, alertes };
    })
    .filter((i) => i.alertes.length > 0)
    .sort((a, b) => rang[a.alertes[0].niveau] - rang[b.alertes[0].niveau] || b.alertes.length - a.alertes.length || a.siteNom.localeCompare(b.siteNom, "fr"));
}

export async function compterInterventions(base: Requetable): Promise<{ urgentes: number; total: number; fichesVides: number }> {
  const liste = await listerInterventions(base, { avecFichesVides: true });
  const reelles = liste.filter((i) => i.alertes.some((a) => a.code !== "fiche_vide"));
  return {
    urgentes: reelles.filter((i) => i.alertes[0].niveau === "urgent").length,
    total: reelles.length,
    fichesVides: liste.length - reelles.length,
  };
}

// ── Contrôles automatiques ──────────────────────────────────────────────────

const VERROU = "comhugo_controles_techniques";
/** Au plus tant d'interrogations de l'annuaire des extensions par contrôle (la suite est faite les nuits suivantes). */
export const LIMITE_EXTENSIONS = 300;
/** Une extension « hors annuaire » est recherchée de nouveau au bout de ce délai (elle a pu y être publiée). */
const JOURS_NOUVELLE_RECHERCHE = 30;

async function enregistrerReference(base: Requetable, cle: string, valeur: unknown) {
  await executer(
    base,
    `INSERT INTO tech_references (ref_key, value, fetched_at) VALUES (?, ?, UTC_TIMESTAMP(3))
     ON DUPLICATE KEY UPDATE value = VALUES(value), fetched_at = VALUES(fetched_at)`,
    [cle, JSON.stringify(valeur)],
  );
}

const hoteHttps = (url: string) => {
  try {
    const u = new URL(url);
    return u.protocol === "https:" || u.protocol === "http:" ? u.hostname : null;
  } catch {
    return null;
  }
};

/** Exécute des tâches avec au plus `n` en parallèle. */
async function parLots<T>(elements: T[], n: number, travail: (e: T) => Promise<void>) {
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(n, elements.length) }, async () => {
    while (i < elements.length) await travail(elements[i++]);
  }));
}

export type BilanControles = {
  references: boolean; certificats: number; erreursCertificat: number; extensions: number; nonJointes: number;
  /** Failles connues relevées (null : pas de clé Wordfence ou contrôle d'un seul site ; « erreur » : source injoignable). */
  failles?: number | null | "erreur";
};

/** Contrôle d'un ensemble de sites (tous les sites actifs, ou un seul pour « Contrôler maintenant »). */
async function controler(base: Requetable, siteIds: string[] | null, o: Outils): Promise<BilanControles> {
  const bilan: BilanControles = { references: false, certificats: 0, erreursCertificat: 0, extensions: 0, nonJointes: 0 };
  // 1. Références publiques (la valeur précédente est gardée si la source est injoignable).
  const [wp, php] = await Promise.all([derniereVersionWordpress(o), cyclesPhp(o)]);
  if (wp) await enregistrerReference(base, "wordpress", { version: wp });
  if (php) await enregistrerReference(base, "php", php);
  bilan.references = Boolean(wp && php);

  // 2. Certificats SSL.
  const filtre = siteIds ? `AND s.id IN (${siteIds.map(() => "?").join(", ")})` : "";
  const sites = await lignes<{ id: string; url: string }>(
    base,
    `SELECT s.id, s.url FROM sites s JOIN clients c ON c.id = s.client_id WHERE s.archived_at IS NULL AND c.archived_at IS NULL ${filtre}`,
    siteIds ?? [],
  );
  await parLots(sites, 4, async (s) => {
    const hote = hoteHttps(s.url);
    if (!hote) return;
    const r = await o.certificat(hote);
    bilan.certificats++;
    if ("erreur" in r) bilan.erreursCertificat++;
    await executer(
      base,
      `INSERT INTO tech_checks (site_id, checked_at, ssl_expires_on, ssl_issuer, ssl_error) VALUES (?, UTC_TIMESTAMP(3), ?, ?, ?)
       ON DUPLICATE KEY UPDATE checked_at = VALUES(checked_at), ssl_expires_on = VALUES(ssl_expires_on), ssl_issuer = VALUES(ssl_issuer), ssl_error = VALUES(ssl_error)`,
      [s.id, "erreur" in r ? null : r.expireLe, "erreur" in r ? null : (r.emetteur?.slice(0, 200) ?? null), "erreur" in r ? r.erreur.slice(0, 300) : null],
    );
  });

  // 3. Extensions : une seule interrogation par extension, même si elle est installée sur plusieurs sites.
  const extensions = await lignes<LigneExtension>(
    base,
    `SELECT p.* FROM site_plugins p JOIN sites s ON s.id = p.site_id JOIN clients c ON c.id = s.client_id
      WHERE s.archived_at IS NULL AND c.archived_at IS NULL ${filtre.replace("s.id", "p.site_id")}
      ORDER BY p.directory_checked_at IS NOT NULL, p.directory_checked_at`,
    siteIds ?? [],
  );
  const groupes = new Map<string, LigneExtension[]>();
  for (const e of extensions) {
    const cle = e.wporg_slug ? `slug:${e.wporg_slug}` : `nom:${e.name.toLowerCase()}`;
    groupes.set(cle, [...(groupes.get(cle) ?? []), e]);
  }
  const limite = Date.now() - JOURS_NOUVELLE_RECHERCHE * 86_400_000;
  const aTraiter = [...groupes.values()]
    .filter((g) => !(g[0].directory_status === "absent" && !g[0].wporg_slug && g[0].directory_checked_at && g[0].directory_checked_at.getTime() > limite))
    .slice(0, LIMITE_EXTENSIONS);
  await parLots(aTraiter, 3, async (groupe) => {
    const modele = groupe[0];
    let slug = modele.wporg_slug;
    let resultat: { statut: "present" | "absent" | "ferme"; version: string | null } | undefined;
    if (!slug) {
      const trouve = await chercherExtension(o, modele.name);
      if (trouve === undefined) return void bilan.nonJointes++;
      if (trouve === null) resultat = { statut: "absent", version: null };
      else slug = trouve.slug;
    }
    if (slug && !resultat) {
      const info = await infoExtension(o, slug);
      if (info === undefined) return void bilan.nonJointes++;
      resultat = { statut: info.statut, version: info.statut === "present" ? info.version : null };
    }
    bilan.extensions++;
    for (const e of groupe)
      await executer(
        base,
        `UPDATE site_plugins SET wporg_slug = IF(slug_manual = 1, wporg_slug, ?), latest_version = ?, directory_status = ?, directory_checked_at = UTC_TIMESTAMP(3)
          WHERE id = ?`,
        [slug, resultat!.version, resultat!.statut, e.id],
      );
  });
  // 4. Failles connues (Wordfence), au contrôle de nuit complet seulement : le flux est gros, une lecture par jour suffit.
  bilan.failles = siteIds || !o.failles ? null : await releverFailles(base, o);
  return bilan;
}

/** Relève les failles des extensions installées ; la liste précédente est gardée si Wordfence est injoignable. */
async function releverFailles(base: Requetable, o: Outils): Promise<number | null | "erreur"> {
  const cle = await lireCleWordfence(base);
  if (!cle || !o.failles) return null;
  const installees = await lignes<{ slug: string }>(
    base,
    `SELECT DISTINCT LOWER(p.wporg_slug) AS slug FROM site_plugins p JOIN sites s ON s.id = p.site_id JOIN clients c ON c.id = s.client_id
      WHERE p.wporg_slug IS NOT NULL AND s.archived_at IS NULL AND c.archived_at IS NULL`,
  );
  const slugs = new Set(installees.map((l) => l.slug));
  const resultat = slugs.size ? await o.failles(cle, slugs) : [];
  if (!Array.isArray(resultat)) {
    await enregistrerReference(base, "failles_erreur", { erreur: resultat.erreur });
    return "erreur";
  }
  await executer(base, "DELETE FROM plugin_vulnerabilities");
  for (const f of resultat)
    await executer(
      base,
      `INSERT INTO plugin_vulnerabilities (vuln_id, slug, title, cvss_score, cvss_rating, cve, affected, patched_versions, link, published_on, fetched_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, UTC_TIMESTAMP(3))
       ON DUPLICATE KEY UPDATE title = VALUES(title)`,
      [f.id, f.slug, f.titre, f.gravite, f.niveau, f.cve, JSON.stringify(f.plages), JSON.stringify(f.corrigeeEn), f.lien, f.publieeLe],
    );
  await enregistrerReference(base, "failles", { nombre: resultat.length });
  return resultat.length;
}

export type ResultatControles = { lance: false; raison: string } | { lance: true; bilan: BilanControles };

/** Faut-il lancer le contrôle de nuit maintenant ? (une fois par jour, à partir de l'heure réglée pour les rappels) */
export async function controlesAFaire(base: Requetable, maintenant = new Date()): Promise<boolean> {
  const reglages = await lireReglages(base);
  if (heureParis(maintenant) < reglages.heureCalcul) return false;
  const [deja] = await lignes<{ id: number }>(
    base,
    "SELECT id FROM job_runs WHERE job = 'technique' AND trigger_kind = 'planifie' AND run_date = ? AND status IN ('reussi', 'en_cours') AND started_at > UTC_TIMESTAMP(3) - INTERVAL 1 DAY LIMIT 1",
    [aujourdhuiParis(maintenant)],
  );
  return !deja;
}

/** Contrôle de nuit de tous les sites actifs, ou « Contrôler maintenant » d'un seul site. N'envoie aucun e-mail. */
export async function lancerControles(
  base: Pool,
  options: { declenchement: "planifie" | "manuel"; siteId?: string; outils?: Outils; maintenant?: Date } = { declenchement: "planifie" },
): Promise<ResultatControles> {
  const maintenant = options.maintenant ?? new Date();
  if (options.declenchement === "planifie" && !(await controlesAFaire(base, maintenant))) return { lance: false, raison: "pas maintenant" };
  if (options.siteId && !(await controlerSite(base, options.siteId))) return { lance: false, raison: "site introuvable" };
  const connexion = await base.getConnection();
  try {
    const [verrou] = await lignes<{ ok: number | null }>(connexion, "SELECT GET_LOCK(CONCAT(DATABASE(), ':', ?), 0) AS ok", [VERROU]);
    if (Number(verrou?.ok) !== 1) return { lance: false, raison: "contrôle déjà en cours" };
    const execution = await executer(
      connexion,
      `INSERT INTO job_runs (job, trigger_kind, run_date, status, started_at) VALUES ('technique', ?, ?, 'en_cours', UTC_TIMESTAMP(3))`,
      [options.declenchement, aujourdhuiParis(maintenant)],
    );
    try {
      const bilan = await controler(connexion, options.siteId ? [options.siteId] : null, options.outils ?? OUTILS_REELS);
      await executer(connexion, "UPDATE job_runs SET status = 'reussi', details = ?, finished_at = UTC_TIMESTAMP(3) WHERE id = ?", [
        JSON.stringify({ ...bilan, site: options.siteId ?? null }),
        execution.insertId,
      ]);
      return { lance: true, bilan };
    } catch (erreur) {
      await executer(connexion, "UPDATE job_runs SET status = 'echec', details = ?, finished_at = UTC_TIMESTAMP(3) WHERE id = ?", [
        JSON.stringify({ erreur: String((erreur as Error).message ?? erreur).slice(0, 500) }),
        execution.insertId,
      ]);
      throw erreur;
    } finally {
      await lignes(connexion, "SELECT RELEASE_LOCK(CONCAT(DATABASE(), ':', ?))", [VERROU]);
    }
  } finally {
    connexion.release();
  }
}

export async function dernierControle(base: Requetable): Promise<{ statut: string; debut: Date; fin: Date | null } | null> {
  const [l] = await lignes<{ status: string; started_at: Date; finished_at: Date | null }>(
    base,
    "SELECT status, started_at, finished_at FROM job_runs WHERE job = 'technique' AND trigger_kind = 'planifie' ORDER BY id DESC LIMIT 1",
  );
  return l ? { statut: l.status, debut: l.started_at, fin: l.finished_at } : null;
}
