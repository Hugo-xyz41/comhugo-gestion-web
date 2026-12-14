/**
 * Suggestions de correctifs calculées à partir du contenu réel de chaque page (titres, premier paragraphe, noms de fichiers).
 * Ce sont des propositions de départ, à relire et adapter : aucun texte n'est inventé, tout vient de la page elle-même.
 */
import type { AnalysePage } from "./html";

/** Détail d'un contrôle pour une page : ce qui a été trouvé et le correctif proposé. */
export type Element = { page: string; constat: string; correctif: string | null };

const SEPARATEURS = /\s+[-|–—·:»]\s+/;

const decoder = (t: string) => {
  try {
    return decodeURIComponent(t);
  } catch {
    return t;
  }
};

/** Coupe un texte à `max` caractères sur une fin de mot. */
export function couper(texte: string, max: number): string {
  const t = texte.replace(/\s+/g, " ").trim();
  if (t.length <= max) return t;
  const coupe = t.slice(0, max - 1);
  const espace = coupe.lastIndexOf(" ");
  return `${(espace > max * 0.6 ? coupe.slice(0, espace) : coupe).replace(/[\s,;:.–-]+$/, "")}…`;
}

/** Nom du site tel qu'il apparaît à la fin des titres (« Accueil - Boulangerie Martin » → « Boulangerie Martin »). */
export function nomDuSite(titres: (string | null)[]): string | null {
  const fins = new Map<string, number>();
  for (const t of titres) {
    const morceaux = t?.split(SEPARATEURS) ?? [];
    if (morceaux.length > 1) {
      const fin = morceaux[morceaux.length - 1].trim();
      fins.set(fin, (fins.get(fin) ?? 0) + 1);
    }
  }
  const [meilleur] = [...fins.entries()].sort((a, b) => b[1] - a[1]);
  return meilleur && meilleur[1] >= 2 ? meilleur[0] : null;
}

/** Titre sans le nom du site. */
const sansNomDuSite = (titre: string, nom: string | null) => {
  if (!nom) return titre;
  const morceaux = titre.split(SEPARATEURS);
  return morceaux.length > 1 && morceaux[morceaux.length - 1].trim() === nom ? morceaux.slice(0, -1).join(" - ") : titre;
};

/** « /nos-services/creation_site/ » → « Creation site ». */
export function depuisAdresse(adresse: string): string | null {
  const segments = new URL(adresse).pathname.split("/").filter(Boolean);
  const dernier = segments[segments.length - 1];
  if (!dernier) return null;
  const mots = decoder(dernier).replace(/\.[a-z0-9]{2,4}$/i, "").replace(/[-_+]+/g, " ").trim();
  return mots ? mots.charAt(0).toUpperCase() + mots.slice(1) : null;
}

/** Sujet de la page : son H1, sinon son premier titre, sinon son titre sans le nom du site, sinon son adresse. */
export function sujet(a: AnalysePage, adresse: string, nom: string | null): string | null {
  const h1 = a.titresTextes.find((t) => t.niveau === 1 && t.texte !== "(titre vide)")?.texte;
  const premier = a.titresTextes.find((t) => t.texte !== "(titre vide)")?.texte;
  return h1 ?? premier ?? (a.titre ? sansNomDuSite(a.titre, nom) : null) ?? depuisAdresse(adresse);
}

export function suggererTitre(a: AnalysePage, adresse: string, nom: string | null): string | null {
  const s = sujet(a, adresse, nom);
  if (!s) return null;
  if (!nom || s.toLowerCase().includes(nom.toLowerCase())) return couper(s, 60);
  return `${couper(s, Math.max(25, 57 - nom.length))} | ${nom}`;
}

export function suggererDescription(a: AnalysePage): string | null {
  return a.paragraphe ? couper(a.paragraphe, 155) : null;
}

/** Texte alternatif proposé d'après le nom du fichier, ou null s'il n'est pas parlant (IMG_2034, DSC…, suite de chiffres). */
export function altDepuisFichier(source: string): string | null {
  let nom: string;
  try {
    nom = decodeURIComponent(new URL(source).pathname.split("/").pop() ?? "");
  } catch {
    return null;
  }
  const mots = nom
    .replace(/\.[a-z0-9]{2,5}$/i, "")
    .replace(/-(?:\d+x\d+|scaled|rotated|e\d{10,})$/i, "")
    .replace(/[-_+.]+/g, " ")
    .replace(/\b\d+\b/g, "")
    .replace(/\s+/g, " ")
    .trim();
  if (mots.length < 4 || /^(img|dsc|dscn|dscf|pxl|photo|image|screenshot|capture|whatsapp|unnamed|scan)\b/i.test(mots) || /^[a-f0-9 ]+$/i.test(mots)) return null;
  return mots.charAt(0).toUpperCase() + mots.slice(1);
}

/** Chemin lisible d'une adresse (pour les listes). */
export function cheminCourt(adresse: string): string {
  try {
    const u = new URL(adresse);
    return decodeURIComponent(u.pathname + u.search) || "/";
  } catch {
    return adresse;
  }
}
