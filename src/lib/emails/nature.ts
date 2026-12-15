import { TYPES_EMAIL, type TypeEmail } from "@/lib/metier/libelles";

/**
 * Nature d'un e-mail pour la liste (demande de Hugo du 16/12/2026) : robot = parti tout seul (tâche planifiée),
 * stylo = parti parce que Hugo a cliqué (y compris « Site entièrement mis à jour », qui demande son clic),
 * et une étiquette pour distinguer d'un coup d'œil l'expiration prochaine, l'expiration arrivée, la mise à jour…
 */

export type TonEtiquette = "prochaine" | "arrivee" | "maj" | "rappel" | "prospection" | "interne" | "neutre";
export type NatureEmail = { auto: boolean; etiquette: string | null; ton: TonEtiquette };

/** E-mails envoyés par l'application sans clic de Hugo. */
const AUTOMATIQUES: TypeEmail[] = ["fin_contrat", "rapport", "alerte"];

export function natureEmail(e: { type: TypeEmail; palier: number | null }): NatureEmail {
  const auto = AUTOMATIQUES.includes(e.type);
  switch (e.type) {
    case "fin_contrat":
      if (e.palier !== null && e.palier < 0) return { auto, etiquette: `Expiration arrivée · J+${-e.palier}`, ton: "arrivee" };
      return { auto, etiquette: e.palier !== null ? `Expiration prochaine · J-${e.palier}` : "Expiration prochaine", ton: "prochaine" };
    case "mise_a_jour":
      return { auto, etiquette: "Site mis à jour", ton: "maj" };
    case "rappel":
      return { auto, etiquette: "Rappel de renouvellement", ton: "rappel" };
    case "prospection":
    case "relance":
      return { auto, etiquette: TYPES_EMAIL[e.type], ton: "prospection" };
    case "rapport":
      return { auto, etiquette: "Rapport du matin (pour vous)", ton: "interne" };
    case "alerte":
      return { auto, etiquette: "Alerte surveillance (pour vous)", ton: "interne" };
    case "libre":
      return { auto, etiquette: null, ton: "neutre" };
    default:
      return { auto, etiquette: TYPES_EMAIL[e.type], ton: "neutre" };
  }
}
