import { z } from "zod";
import { journaliser } from "@/lib/auth/commun";
import { executer, lignes, type Requetable } from "@/lib/db";
import { analyser, type Auteur, type ResultatMetier } from "./validation";

/** Coordonnées de Com'Hugo, saisies par Hugo dans « Règles », reprises dans les documents (rapports PDF). */
export type Coordonnees = {
  nom: string;
  responsable: string;
  adresse: string;
  telephone: string;
  email: string;
  site: string;
  siret: string;
};

export const COORDONNEES_DEFAUT: Coordonnees = { nom: "Com'Hugo", responsable: "", adresse: "", telephone: "", email: "", site: "", siret: "" };
const CLE = "entreprise.coordonnees";

export const CHAMPS_COORDONNEES = ["nom", "responsable", "adresse", "telephone", "email", "site", "siret"] as const;

export async function lireCoordonnees(base: Requetable): Promise<Coordonnees> {
  const [l] = await lignes<{ value: string }>(base, "SELECT value FROM app_settings WHERE setting_key = ?", [CLE]);
  if (!l) return { ...COORDONNEES_DEFAUT };
  try {
    const v = JSON.parse(l.value) as Partial<Coordonnees>;
    return Object.fromEntries(CHAMPS_COORDONNEES.map((c) => [c, typeof v[c] === "string" ? v[c] : COORDONNEES_DEFAUT[c]])) as Coordonnees;
  } catch {
    return { ...COORDONNEES_DEFAUT };
  }
}

const texte = (max: number) => z.string().trim().max(max, `${max} caractères au maximum.`);
const schema = z.object({
  nom: texte(100).min(1, "Indiquez le nom de l'entreprise."),
  responsable: texte(100),
  adresse: texte(300),
  telephone: texte(30).refine((t) => t === "" || /^[+0-9 ().-]{6,30}$/.test(t), "Numéro de téléphone invalide."),
  email: texte(200).refine((t) => t === "" || z.string().email().safeParse(t).success, "Adresse e-mail invalide."),
  site: texte(200).transform((t) => (t && !/^https?:\/\//i.test(t) ? `https://${t}` : t))
    .refine((t) => t === "" || z.string().url().safeParse(t).success, "Adresse de site invalide."),
  siret: texte(20).transform((t) => t.replace(/\s+/g, "")).refine((t) => t === "" || /^\d{14}$/.test(t), "Le SIRET compte 14 chiffres."),
});

export async function modifierCoordonnees(base: Requetable, donnees: Record<string, unknown>, auteur: Auteur): Promise<ResultatMetier<{ modifies: string[] }>> {
  const analyse = analyser(schema, donnees);
  if (!analyse.ok) return analyse;
  const avant = await lireCoordonnees(base);
  const apres: Coordonnees = analyse.valeurs;
  const modifies = CHAMPS_COORDONNEES.filter((c) => avant[c] !== apres[c]);
  if (modifies.length) {
    await executer(
      base,
      `INSERT INTO app_settings (setting_key, value, updated_by, updated_at) VALUES (?, ?, ?, UTC_TIMESTAMP(3))
       ON DUPLICATE KEY UPDATE value = VALUES(value), updated_by = VALUES(updated_by), updated_at = VALUES(updated_at)`,
      [CLE, JSON.stringify(apres), auteur.userId],
    );
    await journaliser(base, { ...auteur, action: "reglages_modifies", entite: { type: "reglages", id: "coordonnees" }, details: { champs: modifies } });
  }
  return { ok: true, modifies };
}

/** « Com'Hugo · Hugo Leroy · 1 rue… · 06… · contact@… · comhugo.xyz · SIRET … » (champs vides omis). */
export function ligneCoordonnees(c: Coordonnees): string {
  return [
    c.nom, c.responsable, c.adresse.replace(/\s*\n\s*/g, ", "), c.telephone, c.email,
    c.site.replace(/^https?:\/\//, "").replace(/\/$/, ""), c.siret && `SIRET ${c.siret.replace(/^(\d{3})(\d{3})(\d{3})(\d{5})$/, "$1 $2 $3 $4")}`,
  ].filter(Boolean).join("  ·  ");
}
