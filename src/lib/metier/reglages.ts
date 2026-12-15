import { z } from "zod";
import { journaliser } from "@/lib/auth/commun";
import { executer, lignes, type Requetable } from "@/lib/db";
import { ARRETS, RATTRAPAGES, type Arret, type Rattrapage } from "./libelles";
import { parserTaux } from "./montants";
import { analyser, type Auteur, type ResultatMetier } from "./validation";

/**
 * Réglages modifiables par Hugo depuis la page « Règles ». Une valeur jamais modifiée garde sa valeur par défaut.
 * Chaque modification est inscrite au journal.
 */

export { ARRETS, RATTRAPAGES, type Arret, type Rattrapage } from "./libelles";

export type Reglages = {
  /** Délais des rappels, en jours avant la date limite de signature, du plus grand au plus petit. */
  delaisRappels: number[];
  rattrapage: Rattrapage;
  arret: Arret;
  /** Heure de Paris du calcul du matin (0–23). */
  heureCalcul: number;
  /** Jours entre la date limite de signature proposée et l'échéance. */
  delaiDevisJours: number;
  /** TVA proposée, en points de base (2000 = 20 %). */
  tvaDefaut: number;
  /** Relances de prospection : jours après le premier contact, du plus petit au plus grand. */
  relancesProspection: number[];
  /** Fiche technique (et sauvegarde vérifiée) signalée « à revérifier » au-delà de ce nombre de jours. */
  reverificationTechnique: number;
  /** Campagne automatique d'audits SEO de tous les sites (la nuit). */
  campagneSeo: CampagneSeo;
  /** Heure de Paris du rapport quotidien (0–23). */
  heureRapport: number;
  /** Résumé du rapport envoyé par e-mail à Hugo (jamais à un client). */
  emailRapport: boolean;
  /** Adresse du résumé ; vide : l'adresse de copie cachée (ou d'expédition) des réglages d'envoi. */
  destinataireRapport: string;
  /** Alerte par e-mail à Hugo quand un site tombe ou présente un signe de piratage. */
  alertesSurveillance: boolean;
  /**
   * Envoi automatique au client (Hugo en copie) du modèle HTML de fin de contrat, aux paliers ci-dessous.
   * Désactivé par défaut : c'est Hugo qui l'active dans Règles (décision du 14/12/2026).
   */
  finContratAuto: boolean;
  /** Paliers de l'envoi automatique, en jours avant la fin du contrat, du plus grand au plus petit. */
  paliersFinContrat: number[];
  /**
   * E-mail HTML « maintenance expirée » 30 jours après la fin d'un contrat de maintenance non renouvelé (demande du 15/12/2026).
   * Ne part que si l'envoi automatique ci-dessus est activé.
   */
  expireeAuto: boolean;
};

export const CAMPAGNES_SEO = { mensuelle: "Une fois par mois", trimestrielle: "Une fois par trimestre", aucune: "Jamais (audits à la main seulement)" } as const;
export type CampagneSeo = keyof typeof CAMPAGNES_SEO;

export const REGLAGES_DEFAUT: Reglages = {
  delaisRappels: [60, 45, 30, 15, 7, 1],
  rattrapage: "dernier",
  arret: "devis_signe",
  heureCalcul: 7,
  delaiDevisJours: 30,
  tvaDefaut: 2000,
  relancesProspection: [7, 15, 30],
  reverificationTechnique: 90,
  campagneSeo: "mensuelle",
  heureRapport: 9,
  emailRapport: true,
  destinataireRapport: "",
  alertesSurveillance: true,
  finContratAuto: false,
  paliersFinContrat: [90, 60, 45, 30, 15, 7],
  expireeAuto: true,
};

const CLES: Record<keyof Reglages, string> = {
  delaisRappels: "rappels.delais",
  rattrapage: "rappels.rattrapage",
  arret: "rappels.arret",
  heureCalcul: "rappels.heure",
  delaiDevisJours: "devis.delai_jours",
  tvaDefaut: "tva.defaut",
  relancesProspection: "prospection.relances",
  reverificationTechnique: "technique.reverification",
  campagneSeo: "seo.campagne",
  heureRapport: "rapport.heure",
  emailRapport: "rapport.email",
  destinataireRapport: "rapport.destinataire",
  alertesSurveillance: "surveillance.alertes",
  finContratAuto: "fin_contrat.auto",
  paliersFinContrat: "fin_contrat.paliers",
  expireeAuto: "fin_contrat.expiree",
};

/** « 60, 45, 30 » → [60, 45, 30] (triés, sans doublon). null si la saisie est invalide. */
export function lireDelais(saisie: string): number[] | null {
  const morceaux = saisie.split(/[\s,;]+/).map((m) => m.replace(/^j[-+]?/i, "")).filter(Boolean);
  if (morceaux.length === 0 || morceaux.length > 12 || morceaux.some((m) => !/^\d{1,3}$/.test(m))) return null;
  const nombres = [...new Set(morceaux.map(Number))];
  if (nombres.some((n) => n < 1 || n > 365)) return null;
  return nombres.sort((a, b) => b - a);
}

export async function lireReglages(base: Requetable): Promise<Reglages> {
  const resultat = await lignes<{ setting_key: string; value: string }>(base, "SELECT setting_key, value FROM app_settings");
  const valeurs = new Map(resultat.map((l) => [l.setting_key, l.value]));
  const r = { ...REGLAGES_DEFAUT };
  const delais = valeurs.get(CLES.delaisRappels);
  if (delais) r.delaisRappels = lireDelais(delais) ?? r.delaisRappels;
  const rattrapage = valeurs.get(CLES.rattrapage);
  if (rattrapage && rattrapage in RATTRAPAGES) r.rattrapage = rattrapage as Rattrapage;
  const arret = valeurs.get(CLES.arret);
  if (arret && arret in ARRETS) r.arret = arret as Arret;
  const heure = Number(valeurs.get(CLES.heureCalcul));
  if (valeurs.has(CLES.heureCalcul) && Number.isInteger(heure) && heure >= 0 && heure <= 23) r.heureCalcul = heure;
  const delaiDevis = Number(valeurs.get(CLES.delaiDevisJours));
  if (valeurs.has(CLES.delaiDevisJours) && Number.isInteger(delaiDevis) && delaiDevis >= 0 && delaiDevis <= 180) r.delaiDevisJours = delaiDevis;
  const tva = Number(valeurs.get(CLES.tvaDefaut));
  if (valeurs.has(CLES.tvaDefaut) && Number.isInteger(tva) && tva >= 0 && tva <= 10000) r.tvaDefaut = tva;
  const relances = valeurs.get(CLES.relancesProspection);
  if (relances) r.relancesProspection = lireDelaisRelances(relances) ?? r.relancesProspection;
  const reverification = Number(valeurs.get(CLES.reverificationTechnique));
  if (valeurs.has(CLES.reverificationTechnique) && Number.isInteger(reverification) && reverification >= 7 && reverification <= 730)
    r.reverificationTechnique = reverification;
  const campagne = valeurs.get(CLES.campagneSeo);
  if (campagne && campagne in CAMPAGNES_SEO) r.campagneSeo = campagne as CampagneSeo;
  const heureRapport = Number(valeurs.get(CLES.heureRapport));
  if (valeurs.has(CLES.heureRapport) && Number.isInteger(heureRapport) && heureRapport >= 0 && heureRapport <= 23) r.heureRapport = heureRapport;
  if (valeurs.has(CLES.emailRapport)) r.emailRapport = valeurs.get(CLES.emailRapport) === "true";
  const destinataire = valeurs.get(CLES.destinataireRapport);
  if (destinataire !== undefined && (destinataire === "" || FORMAT_ADRESSE.test(destinataire))) r.destinataireRapport = destinataire;
  if (valeurs.has(CLES.alertesSurveillance)) r.alertesSurveillance = valeurs.get(CLES.alertesSurveillance) === "true";
  if (valeurs.has(CLES.finContratAuto)) r.finContratAuto = valeurs.get(CLES.finContratAuto) === "true";
  const paliers = valeurs.get(CLES.paliersFinContrat);
  if (paliers) r.paliersFinContrat = lirePaliers(paliers) ?? r.paliersFinContrat;
  if (valeurs.has(CLES.expireeAuto)) r.expireeAuto = valeurs.get(CLES.expireeAuto) === "true";
  return r;
}

/** « 7, 15, 30 » → [7, 15, 30] : de 1 à 6 relances, triées du plus petit au plus grand. null si invalide. */
export function lireDelaisRelances(saisie: string): number[] | null {
  const delais = lireDelais(saisie);
  if (!delais || delais.length > 6) return null;
  return [...delais].sort((a, b) => a - b);
}

const FORMAT_ADRESSE = /^[^\s@<>,;"]+@[^\s@<>,;"]+\.[^\s@<>,;"]+$/;

const entier = (min: number, max: number, message: string) =>
  z
    .string()
    .trim()
    .refine((v) => /^\d{1,3}$/.test(v) && Number(v) >= min && Number(v) <= max, message)
    .transform(Number);

const schemaRappels = z.object({
  delais: z
    .string()
    .refine((v) => lireDelais(v) !== null, "Indiquez de 1 à 12 nombres de jours entre 1 et 365, séparés par des virgules.")
    .transform((v) => lireDelais(v)!),
  rattrapage: z.enum(Object.keys(RATTRAPAGES) as [Rattrapage, ...Rattrapage[]], { message: "Choix invalide." }),
  arret: z.enum(Object.keys(ARRETS) as [Arret, ...Arret[]], { message: "Choix invalide." }),
  heure: entier(0, 23, "Heure invalide."),
});

const schemaDevis = z.object({
  delai_devis: entier(0, 180, "Indiquez un nombre de jours entre 0 et 180."),
  tva: z
    .string()
    .trim()
    .refine((v) => parserTaux(v) !== null, "Taux invalide (exemple : 20 ou 5,5).")
    .transform((v) => parserTaux(v)!),
});

async function enregistrer(base: Requetable, changements: Partial<Reglages>, auteur: Auteur, groupe: string): Promise<string[]> {
  const avant = await lireReglages(base);
  const modifies = (Object.keys(changements) as (keyof Reglages)[]).filter(
    (cle) => JSON.stringify(changements[cle]) !== JSON.stringify(avant[cle]),
  );
  for (const cle of modifies) {
    const valeur = changements[cle]!;
    await executer(
      base,
      `INSERT INTO app_settings (setting_key, value, updated_by, updated_at) VALUES (?, ?, ?, UTC_TIMESTAMP(3))
       ON DUPLICATE KEY UPDATE value = VALUES(value), updated_by = VALUES(updated_by), updated_at = VALUES(updated_at)`,
      [CLES[cle], Array.isArray(valeur) ? valeur.join(",") : String(valeur), auteur.userId],
    );
  }
  if (modifies.length)
    await journaliser(base, {
      ...auteur,
      action: "reglages_modifies",
      entite: { type: "reglages", id: groupe },
      details: { champs: modifies, avant: Object.fromEntries(modifies.map((c) => [c, avant[c]])), apres: Object.fromEntries(modifies.map((c) => [c, changements[c]])) },
    });
  return modifies;
}

export async function modifierReglagesRappels(
  base: Requetable,
  donnees: Record<string, unknown>,
  auteur: Auteur,
): Promise<ResultatMetier<{ modifies: string[] }>> {
  const analyse = analyser(schemaRappels, donnees);
  if (!analyse.ok) return analyse;
  const v = analyse.valeurs;
  const modifies = await enregistrer(base, { delaisRappels: v.delais, rattrapage: v.rattrapage, arret: v.arret, heureCalcul: v.heure }, auteur, "rappels");
  return { ok: true, modifies };
}

const schemaProspection = z.object({
  relances: z
    .string()
    .refine((v) => lireDelaisRelances(v) !== null, "Indiquez de 1 à 6 nombres de jours entre 1 et 365, séparés par des virgules.")
    .transform((v) => lireDelaisRelances(v)!),
});

export async function modifierReglagesProspection(
  base: Requetable,
  donnees: Record<string, unknown>,
  auteur: Auteur,
): Promise<ResultatMetier<{ modifies: string[] }>> {
  const analyse = analyser(schemaProspection, donnees);
  if (!analyse.ok) return analyse;
  const modifies = await enregistrer(base, { relancesProspection: analyse.valeurs.relances }, auteur, "prospection");
  return { ok: true, modifies };
}

export async function modifierReglagesDevis(
  base: Requetable,
  donnees: Record<string, unknown>,
  auteur: Auteur,
): Promise<ResultatMetier<{ modifies: string[] }>> {
  const analyse = analyser(schemaDevis, donnees);
  if (!analyse.ok) return analyse;
  const modifies = await enregistrer(base, { delaiDevisJours: analyse.valeurs.delai_devis, tvaDefaut: analyse.valeurs.tva }, auteur, "devis");
  return { ok: true, modifies };
}

const schemaTechnique = z.object({ reverification: entier(7, 730, "Indiquez un nombre de jours entre 7 et 730.") });

export async function modifierReglagesTechnique(
  base: Requetable,
  donnees: Record<string, unknown>,
  auteur: Auteur,
): Promise<ResultatMetier<{ modifies: string[] }>> {
  const analyse = analyser(schemaTechnique, donnees);
  if (!analyse.ok) return analyse;
  const modifies = await enregistrer(base, { reverificationTechnique: analyse.valeurs.reverification }, auteur, "technique");
  return { ok: true, modifies };
}

const schemaSeo = z.object({
  campagne: z.enum(Object.keys(CAMPAGNES_SEO) as [CampagneSeo, ...CampagneSeo[]], { message: "Choix invalide." }),
});

export async function modifierReglagesSeo(
  base: Requetable,
  donnees: Record<string, unknown>,
  auteur: Auteur,
): Promise<ResultatMetier<{ modifies: string[] }>> {
  const analyse = analyser(schemaSeo, donnees);
  if (!analyse.ok) return analyse;
  const modifies = await enregistrer(base, { campagneSeo: analyse.valeurs.campagne }, auteur, "seo");
  return { ok: true, modifies };
}

const schemaRapport = z.object({
  heure: entier(0, 23, "Heure invalide."),
  email: z.enum(["oui", "non"], { message: "Choix invalide." }).transform((v) => v === "oui"),
  destinataire: z
    .string()
    .trim()
    .toLowerCase()
    .max(254, "254 caractères au maximum.")
    .refine((v) => v === "" || FORMAT_ADRESSE.test(v), "Adresse e-mail invalide."),
});

export async function modifierReglagesRapport(
  base: Requetable,
  donnees: Record<string, unknown>,
  auteur: Auteur,
): Promise<ResultatMetier<{ modifies: string[] }>> {
  const analyse = analyser(schemaRapport, donnees);
  if (!analyse.ok) return analyse;
  const v = analyse.valeurs;
  const modifies = await enregistrer(base, { heureRapport: v.heure, emailRapport: v.email, destinataireRapport: v.destinataire }, auteur, "rapport");
  return { ok: true, modifies };
}

const schemaSurveillance = z.object({
  alertes: z.enum(["oui", "non"], { message: "Choix invalide." }).transform((v) => v === "oui"),
});

export async function modifierReglagesSurveillance(
  base: Requetable,
  donnees: Record<string, unknown>,
  auteur: Auteur,
): Promise<ResultatMetier<{ modifies: string[] }>> {
  const analyse = analyser(schemaSurveillance, donnees);
  if (!analyse.ok) return analyse;
  const modifies = await enregistrer(base, { alertesSurveillance: analyse.valeurs.alertes }, auteur, "surveillance");
  return { ok: true, modifies };
}

/** Paliers de l'envoi automatique : de 1 à 8 nombres de jours, au moins 7 jours d'écart entre deux paliers. null si invalide. */
export function lirePaliers(saisie: string): number[] | null {
  const paliers = lireDelais(saisie);
  if (!paliers || paliers.length > 8) return null;
  for (let i = 1; i < paliers.length; i++) if (paliers[i - 1] - paliers[i] < 7) return null;
  return paliers;
}

const schemaFinContrat = z.object({
  actif: z.enum(["oui", "non"], { message: "Choix invalide." }).transform((v) => v === "oui"),
  paliers: z
    .string()
    .refine((v) => lirePaliers(v) !== null, "Indiquez de 1 à 8 nombres de jours (entre 1 et 365), séparés par des virgules, avec au moins 7 jours d'écart.")
    .transform((v) => lirePaliers(v)!),
  expiree: z.enum(["oui", "non"], { message: "Choix invalide." }).optional(),
});

export async function modifierReglagesFinContrat(
  base: Requetable,
  donnees: Record<string, unknown>,
  auteur: Auteur,
): Promise<ResultatMetier<{ modifies: string[] }>> {
  const analyse = analyser(schemaFinContrat, donnees);
  if (!analyse.ok) return analyse;
  const v = analyse.valeurs;
  const modifies = await enregistrer(
    base,
    { finContratAuto: v.actif, paliersFinContrat: v.paliers, ...(v.expiree && { expireeAuto: v.expiree === "oui" }) },
    auteur,
    "fin_contrat",
  );
  return { ok: true, modifies };
}
