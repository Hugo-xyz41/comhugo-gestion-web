import { ETAPES_PERIODE, type Arret, type EtapePeriode } from "./libelles";
import { etapesArret } from "./rappels";

/**
 * Ce que change chaque étape du renouvellement, en clair (demande de Hugo du 15/12/2026 : « à quoi servent ces étapes ?
 * que se passe-t-il quand j'en sélectionne une ? »). Les effets décrits sont ceux du code :
 * - rappels et e-mails automatiques de fin de contrat : arrêtés aux étapes de `etapesArret` (règle d'arrêt de Règles) ;
 * - « Renouvellement confirmé » et « Résilié » : contrat réglé (pastille verte, plus d'alerte) ;
 * - « Devis signé » : plus d'alerte « expiré » même après l'échéance ;
 * - « Devis envoyé » et « Devis signé » se mettent tout seuls avec les dates d'un devis ; « Renouvellement confirmé » avec « Renouveler ».
 */

export type EffetEtape = {
  etape: EtapePeriode;
  libelle: string;
  /** Pour quoi l'utiliser, en une phrase. */
  quand: string;
  /** Ce qui se passe une fois choisie. */
  effet: string;
  /** Les rappels et e-mails automatiques de fin de contrat continuent-ils ? */
  relances: boolean;
  /** Mise automatiquement par l'application (texte), le cas échéant. */
  automatique: string | null;
  /** Mise en garde éventuelle. */
  attention: string | null;
};

export function effetsEtapes(arret: Arret): EffetEtape[] {
  const stop = etapesArret(arret);
  const relances = (e: EtapePeriode) => !stop.includes(e);
  const suite = (e: EtapePeriode) =>
    relances(e) ? "Les rappels et les e-mails automatiques de fin de contrat continuent." : "Les rappels et les e-mails automatiques de fin de contrat s'arrêtent pour ce contrat.";
  return [
    {
      etape: "en_cours",
      libelle: ETAPES_PERIODE.en_cours,
      quand: "L'année de maintenance se déroule, rien n'est encore lancé pour le renouvellement.",
      effet: suite("en_cours"),
      relances: relances("en_cours"),
      automatique: "Étape de départ de chaque nouvelle année.",
      attention: null,
    },
    {
      etape: "a_preparer",
      libelle: ETAPES_PERIODE.a_preparer,
      quand: "Pense-bête : le client a dit oui ou vous allez lui préparer un devis.",
      effet: `Ne change rien d'autre que l'affichage. ${suite("a_preparer")}`,
      relances: relances("a_preparer"),
      automatique: null,
      attention: null,
    },
    {
      etape: "devis_envoye",
      libelle: ETAPES_PERIODE.devis_envoye,
      quand: "Vous avez envoyé le devis de renouvellement au client.",
      effet: `${suite("devis_envoye")}${relances("devis_envoye") ? " (règle « Arrêter les relances » de la page Règles : dès le devis signé)." : ""}`,
      relances: relances("devis_envoye"),
      automatique: "Se met tout seul quand vous saisissez la date d'envoi d'un devis.",
      attention: null,
    },
    {
      etape: "devis_signe",
      libelle: ETAPES_PERIODE.devis_signe,
      quand: "Le client a signé le devis.",
      effet: `${suite("devis_signe")} Plus d'alerte « expiré », même si la date de fin passe avant que vous ayez renouvelé.`,
      relances: relances("devis_signe"),
      automatique: "Se met tout seul quand vous saisissez la date de signature d'un devis.",
      attention: "Pensez ensuite au bouton « Renouveler » pour créer l'année suivante.",
    },
    {
      etape: "confirme",
      libelle: ETAPES_PERIODE.confirme,
      quand: "L'année suivante est créée : le renouvellement est terminé.",
      effet: `Contrat réglé : pastille verte, plus aucune alerte. ${suite("confirme")}`,
      relances: relances("confirme"),
      automatique: "Se met tout seul quand vous cliquez sur « Renouveler ».",
      attention: "Ne crée pas l'année suivante : cliquez plutôt sur « Renouveler », qui la crée et met cette étape.",
    },
    {
      etape: "resilie",
      libelle: ETAPES_PERIODE.resilie,
      quand: "Le client ne renouvelle pas.",
      effet: "Contrat réglé : plus aucun rappel ni e-mail automatique, pas même « maintenance expirée ». Le bouton « Renouveler » disparaît et le contrat sort des échéances.",
      relances: relances("resilie"),
      automatique: null,
      attention: "Réversible : rechoisissez une autre étape si le client change d'avis.",
    },
  ];
}
