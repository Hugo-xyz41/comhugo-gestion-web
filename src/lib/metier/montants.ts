/** Montants en centimes (entiers) et taux de TVA en points de base (2000 = 20 %) : aucun arrondi flottant stocké. */

export const MONTANT_MAXIMUM = 100_000_000; // 1 000 000,00 €

/** « 1 234,56 € », « 120 », « 99.9 » → centimes. null si la saisie n'est pas un montant valable. */
export function parserMontant(saisie: string): number | null {
  const texte = saisie.replace(/[\s\u00a0\u202f€]/g, "").replace(",", ".");
  if (!/^\d+(\.\d{1,2})?$/.test(texte)) return null;
  const [entier, decimales = ""] = texte.split(".");
  const centimes = Number(entier) * 100 + Number(decimales.padEnd(2, "0"));
  return centimes <= MONTANT_MAXIMUM ? centimes : null;
}

/** « 20 », « 5,5 », « 0 » → points de base (2000, 550, 0). null si hors de 0–100 % ou plus de 2 décimales. */
export function parserTaux(saisie: string): number | null {
  const texte = saisie.replace(/[\s\u00a0\u202f%]/g, "").replace(",", ".");
  if (!/^\d+(\.\d{1,2})?$/.test(texte)) return null;
  const [entier, decimales = ""] = texte.split(".");
  const points = Number(entier) * 100 + Number(decimales.padEnd(2, "0"));
  return points <= 10_000 ? points : null;
}

/** TTC = HT + TVA, la TVA arrondie au centime le plus proche. */
export function calculerTtc(htCentimes: number, tauxPoints: number): number {
  return htCentimes + Math.round((htCentimes * tauxPoints) / 10_000);
}

export function formaterMontant(centimes: number | null): string {
  if (centimes === null) return "";
  return new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR" }).format(centimes / 100).replace(/[\u00a0\u202f]/g, " ");
}

/** Pour réafficher un montant dans un champ : 123456 → « 1234,56 ». */
export function montantSaisie(centimes: number | null): string {
  if (centimes === null) return "";
  return `${Math.floor(centimes / 100)},${String(centimes % 100).padStart(2, "0")}`;
}

export function formaterTaux(points: number): string {
  return `${(points / 100).toLocaleString("fr-FR", { maximumFractionDigits: 2 })} %`.replace(/[\u00a0\u202f]/g, " ");
}

export const tauxSaisie = (points: number) => (points / 100).toLocaleString("fr-FR", { maximumFractionDigits: 2, useGrouping: false });

/** Écart entre le prix du client et le tarif catalogue : « Remise de 16,7 % (120,00 €) ». null si identique. */
export function ecartCatalogue(prixClient: number, prixCatalogue: number | null): string | null {
  if (prixCatalogue === null || prixClient === prixCatalogue) return null;
  const ecart = prixCatalogue - prixClient;
  const pourcentage = prixCatalogue > 0 ? ` de ${(Math.abs(ecart) * 100 / prixCatalogue).toLocaleString("fr-FR", { maximumFractionDigits: 1 })} %` : "";
  return `${ecart > 0 ? "Remise" : "Majoration"}${pourcentage} (${formaterMontant(Math.abs(ecart))} HT)`;
}
