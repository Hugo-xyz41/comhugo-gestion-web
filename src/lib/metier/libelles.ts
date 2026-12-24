/** Libellés partagés entre le serveur et les formulaires (aucune dépendance serveur ici). */

export const STATUTS_CLIENT = {
  actif: "Actif",
  prospect: "Prospect",
  inactif: "Inactif",
  ancien: "Ancien client",
} as const;
export type StatutClient = keyof typeof STATUTS_CLIENT;

export const TYPES_DEBUT = { creation: "Création", reprise: "Reprise" } as const;
export type TypeDebut = keyof typeof TYPES_DEBUT;

export const TYPES_SITE = { vitrine: "Vitrine", ecommerce: "E-commerce", autre: "Autre" } as const;
export type TypeSite = keyof typeof TYPES_SITE;

export const TYPES_PRESTATION = {
  hebergement: "Hébergement",
  hebergement_domaine: "Hébergement + nom de domaine",
  hebergement_domaine_maintenance: "Hébergement + domaine + maintenance",
  maintenance: "Maintenance",
  autre: "Autre prestation",
} as const;
export type TypePrestation = keyof typeof TYPES_PRESTATION;

/** Repère vert : la prestation comprend l'hébergement ou le nom de domaine. */
export const inclutHebergement = (type: TypePrestation) => type.startsWith("hebergement");
/** Une formule de maintenance peut être choisie. */
export const inclutMaintenance = (type: TypePrestation) => type.endsWith("maintenance");

/** Palier d'un e-mail automatique : 30 → « J-30 » (avant la fin du contrat), −30 → « J+30 » (après). */
export const nomPalier = (palier: number) => (palier < 0 ? `J+${-palier}` : `J-${palier}`);

export const STATUTS_PRESTATION = { actif: "Active", suspendu: "Suspendue", resilie: "Résiliée" } as const;
export type StatutPrestation = keyof typeof STATUTS_PRESTATION;

/** Étape du renouvellement d'une période (saisie par Hugo). « Expiré » est calculé, pas saisi. */
export const ETAPES_PERIODE = {
  en_cours: "Contrat en cours",
  a_preparer: "Renouvellement à préparer",
  devis_envoye: "Devis envoyé",
  devis_signe: "Devis signé",
  confirme: "Renouvellement confirmé",
  resilie: "Résilié",
} as const;
export type EtapePeriode = keyof typeof ETAPES_PERIODE;


/** Tailles de site du catalogue de maintenance (grille de Hugo). */
export const TAILLES_FORMULE = {
  standard: { typeSite: "vitrine", libelle: "Vitrine standard", detail: "≤ 15 pages" },
  importante: { typeSite: "vitrine", libelle: "Vitrine importante", detail: "> 15 pages, multilingue" },
  petite: { typeSite: "ecommerce", libelle: "Petite boutique", detail: "< 100 produits, < 50 commandes/mois" },
  grosse: { typeSite: "ecommerce", libelle: "Grosse boutique", detail: "au-delà" },
} as const;
export type TailleFormule = keyof typeof TAILLES_FORMULE;
export const NIVEAUX_FORMULE = { 1: "Essentielle", 2: "Classique", 3: "Premium" } as const;

/** Règle de rattrapage des rappels déjà passés (page « Règles »). */
export const RATTRAPAGES = {
  dernier: "Seul le rappel le plus récent",
  aucun: "Aucun rattrapage",
  tous: "Tous les rappels manqués",
} as const;
export type Rattrapage = keyof typeof RATTRAPAGES;

/** Moment où les rappels d'une période s'arrêtent (page « Règles »). */
export const ARRETS = {
  devis_signe: "Dès le devis signé",
  devis_envoye: "Dès le devis envoyé",
} as const;
export type Arret = keyof typeof ARRETS;

/** E-mails (étape 3). */
export const STATUTS_EMAIL = {
  brouillon: "Brouillon — à envoyer",
  envoi_en_cours: "Envoi en cours",
  envoye: "Envoyé",
  erreur: "Non envoyé (erreur)",
  a_verifier: "À vérifier",
  annule: "Annulé",
} as const;
export type StatutEmail = keyof typeof STATUTS_EMAIL;

export const TYPES_EMAIL = {
  libre: "E-mail libre",
  rappel: "Rappel de renouvellement",
  renvoi: "Renvoi",
  essai: "Essai de configuration",
  prospection: "Prospection",
  relance: "Relance de prospection",
  rapport: "Rapport quotidien (pour vous)",
  alerte: "Alerte de surveillance (pour vous)",
  fin_contrat: "Fin de contrat (envoi automatique)",
  mise_a_jour: "Site mis à jour (e-mail au client)",
} as const;
export type TypeEmail = keyof typeof TYPES_EMAIL;

/** Prospection (étape 4). */
export const STATUTS_PROSPECT = {
  a_contacter: "À contacter",
  contacte: "Contacté — en attente de réponse",
  interesse: "Intéressé — en discussion",
  devis_envoye: "Devis envoyé",
  gagne: "Gagné (devenu client)",
  perdu: "Pas intéressé",
  opposition: "Opposition — ne plus contacter",
} as const;
export type StatutProspect = keyof typeof STATUTS_PROSPECT;
/** Statuts dans lesquels les relances sont proposées (le prospect n'a pas encore répondu). */
export const STATUTS_RELANCE: StatutProspect[] = ["contacte"];

export const BASES_LEGALES = {
  interet_legitime: "Intérêt légitime (prospection d'un professionnel, sur son activité)",
  consentement: "Consentement (la personne a accepté d'être contactée)",
} as const;
export type BaseLegale = keyof typeof BASES_LEGALES;

export const RAISONS_OPPOSITION = {
  reponse_stop: "A répondu « STOP »",
  demande: "Demande de ne plus être contacté",
  manuel: "Ajout manuel",
} as const;
export type RaisonOpposition = keyof typeof RAISONS_OPPOSITION;

/** Phrase ajoutée automatiquement à chaque e-mail de prospection (droit d'opposition). */
export const PHRASE_OPPOSITION =
  "Si vous ne souhaitez plus recevoir de messages de ma part, il vous suffit de répondre « STOP » à cet e-mail.";

// ── Hébergement et nom de domaine d'un site (carte de la fiche du site) ──

export const FOURNISSEURS = ["OVH", "o2switch", "IONOS (1&1)", "Hostinger", "Amen"] as const;
export const TITULAIRES = { hugo: "Moi (Com'Hugo)", client: "Le client, à son nom" } as const;
export type Titulaire = keyof typeof TITULAIRES;
export const AUTRE = "autre";

export type Hebergement = {
  registrar: string | null;
  registrarTitulaire: Titulaire | null;
  hebergeur: string | null;
  hebergeurTitulaire: Titulaire | null;
  serveur: string | null;
  lune: string | null;
};

export const estO2switch = (nom: string | null | undefined) => /^o2\s*switch$/i.test((nom ?? "").trim());
/** Valeur du menu pour un fournisseur enregistré : le fournisseur connu, « autre » sinon. */
export const choixFournisseur = (nom: string | null) => (!nom ? "" : (FOURNISSEURS.find((f) => f.toLowerCase() === nom.toLowerCase()) ?? AUTRE));

/** Rapports automatiques de l'extension Burst Statistics (information notée par Hugo, l'application ne lit rien sur le site). */
export const FREQUENCES_BURST = { hebdomadaire: "Hebdomadaires", mensuel: "Mensuels", aucun: "Aucun rapport" } as const;
export type FrequenceBurst = keyof typeof FREQUENCES_BURST;
export type RapportsBurst = { frequence: FrequenceBurst | null; copieClient: boolean | null };

export function texteBurst({ frequence, copieClient }: RapportsBurst): string {
  if (!frequence) return "non renseigné";
  if (frequence === "aucun") return "aucun rapport";
  return `${FREQUENCES_BURST[frequence].toLowerCase()}, ${copieClient === null ? "copie au client à préciser" : copieClient ? "client en copie" : "client pas en copie"}`;
}

/** Où se trouve la dernière copie complète d'un site (dates notées par Hugo). À ne pas confondre avec un site « archivé » dans l'application. */
export const LIEUX_ARCHIVE = { serveur: "Sur le serveur (WP Tiger)", ordinateur: "Sur mon ordinateur (téléchargée)" } as const;
export type LieuArchive = keyof typeof LIEUX_ARCHIVE;
