import { joursEntre } from "./dates";
import { ETAPES_PERIODE, type EtapePeriode } from "./libelles";

/** État affiché d'une période : l'étape saisie par Hugo, complétée par ce que disent les dates. */
export type EtatPeriode = {
  /** « expire » : échéance passée sans renouvellement confirmé ni résiliation. */
  code: EtapePeriode | "expire";
  libelle: string;
  /** Renouvellement réglé (confirmé ou résilié) : plus rien à faire. */
  regle: boolean;
  alerte: string | null;
  /** Jours restants avant l'échéance (négatif si dépassée). */
  joursAvantEcheance: number;
};

export function etatPeriode(
  p: { etape: EtapePeriode; echeance: string; limiteDevis: string },
  aujourdhui: string,
): EtatPeriode {
  const joursAvantEcheance = joursEntre(aujourdhui, p.echeance);
  const regle = p.etape === "confirme" || p.etape === "resilie";
  if (regle) return { code: p.etape, libelle: ETAPES_PERIODE[p.etape], regle, alerte: null, joursAvantEcheance };
  if (joursAvantEcheance < 0 && p.etape !== "devis_signe")
    return { code: "expire", libelle: "Expiré", regle, alerte: "Échéance dépassée", joursAvantEcheance };
  let alerte: string | null = null;
  if (joursAvantEcheance < 0) alerte = "Échéance dépassée";
  else if (p.etape !== "devis_signe" && joursEntre(aujourdhui, p.limiteDevis) < 0) alerte = "Date limite de signature dépassée";
  return { code: p.etape, libelle: ETAPES_PERIODE[p.etape], regle, alerte, joursAvantEcheance };
}

/** « dans 12 jours », « demain », « aujourd'hui », « il y a 3 jours ». */
export function delaiTexte(jours: number): string {
  if (jours === 0) return "aujourd'hui";
  if (jours === 1) return "demain";
  if (jours === -1) return "hier";
  return jours > 0 ? `dans ${jours} jours` : `il y a ${-jours} jours`;
}
