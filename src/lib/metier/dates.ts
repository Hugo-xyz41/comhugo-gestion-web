/**
 * Calculs sur des dates sans heure (« AAAA-MM-JJ »), toujours en calendrier pur :
 * aucun objet Date local, donc aucun décalage d'heure d'été ou de fuseau possible.
 * « Aujourd'hui » est celui de Paris.
 */

const versUtc = (date: string) => {
  const [a, m, j] = date.split("-").map(Number);
  return Date.UTC(a, m - 1, j);
};
const depuisUtc = (ms: number) => new Date(ms).toISOString().slice(0, 10);

/** Date du jour à Paris (et non celle du serveur ou d'UTC). */
export function aujourdhuiParis(maintenant: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris", year: "numeric", month: "2-digit", day: "2-digit" }).format(
    maintenant,
  );
}

export function ajouterJours(date: string, jours: number): string {
  return depuisUtc(versUtc(date) + jours * 86_400_000);
}

/** Ajoute des mois ; le 31 janvier + 1 mois donne le 28 (ou 29) février. */
export function ajouterMois(date: string, mois: number): string {
  const [a, m, j] = date.split("-").map(Number);
  const total = a * 12 + (m - 1) + mois;
  const annee = Math.floor(total / 12);
  const moisCible = total - annee * 12;
  const dernierJour = new Date(Date.UTC(annee, moisCible + 1, 0)).getUTCDate();
  return depuisUtc(Date.UTC(annee, moisCible, Math.min(j, dernierJour)));
}

export const ajouterAns = (date: string, ans: number) => ajouterMois(date, ans * 12);

/** Nombre de jours de `debut` à `fin` (négatif si `fin` est avant). */
export function joursEntre(debut: string, fin: string): number {
  return Math.round((versUtc(fin) - versUtc(debut)) / 86_400_000);
}

/** Lundi = 0 … dimanche = 6. */
export function jourSemaine(date: string): number {
  return (new Date(versUtc(date)).getUTCDay() + 6) % 7;
}

/**
 * Échéance par défaut d'une période : la veille du même jour l'année suivante (1er mai → 30 avril ;
 * 1er mars 2027 → 29 février 2028). Début un 29 février : 28 février de l'année suivante.
 */
export function echeanceParDefaut(debut: string): string {
  const anniversaire = ajouterAns(debut, 1);
  return anniversaire.slice(8) !== debut.slice(8) ? anniversaire : ajouterJours(anniversaire, -1);
}

/** Instant (UTC) du début d'un jour de Paris, minuit heure de Paris (heure d'été comprise). */
export function debutJourParis(date: string): Date {
  const approche = versUtc(date);
  const parties = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/Paris", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).formatToParts(new Date(approche));
  const v = (type: string) => Number(parties.find((p) => p.type === type)?.value);
  const murale = Date.UTC(v("year"), v("month") - 1, v("day"), v("hour"), v("minute"));
  return new Date(approche - (murale - approche));
}
