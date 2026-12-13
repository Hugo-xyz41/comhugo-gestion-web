/**
 * Lecture du texte copié dans WordPress : Outils › Santé du site › Infos › « Copier les infos du site dans le presse-papiers ».
 *
 * Ce texte est en anglais quelle que soit la langue de l'administration, découpé en sections :
 *   ### wp-core ###            version: 6.7.1 · home_url: https://…
 *   ### wp-active-theme ###    name: Divi (Divi) · version: 4.27.4
 *   ### wp-plugins-active (12) ###   Contact Form 7: version: 6.0.1, author: …, Auto-updates disabled
 *   ### wp-plugins-inactive (1) ###
 *   ### wp-server ###          httpd_software: LiteSpeed · php_version: 8.2.26 64bit
 *   ### wp-database ###        server_version: 10.6.20-MariaDB
 * Seules les informations utiles à la fiche technique sont gardées. Rien n'est deviné : une valeur absente reste absente.
 */

export type ExtensionLue = { nom: string; version: string | null; active: boolean; majAuto: boolean | null };

export type SanteSite = {
  wpVersion: string | null;
  theme: string | null;
  themeVersion: string | null;
  phpVersion: string | null;
  dbVersion: string | null;
  serveur: string | null;
  adresse: string | null;
  /** Constructeur de pages reconnu avec certitude (thème Divi, extension Elementor…), sinon null. */
  constructeur: string | null;
  extensions: ExtensionLue[];
};

export const TAILLE_MAX_SANTE = 300_000;

/** Découpe le texte en sections : nom de section (sans compteur) → lignes « clé: valeur ». */
function sections(texte: string): Map<string, string[]> {
  const resultat = new Map<string, string[]>();
  let courante: string[] | null = null;
  for (const brute of texte.replace(/\r\n?/g, "\n").split("\n")) {
    const ligne = brute.trim();
    const titre = /^###\s*([a-z0-9_-]+)(?:\s*\(\d+\))?\s*###$/i.exec(ligne);
    if (titre) {
      courante = [];
      resultat.set(titre[1].toLowerCase(), courante);
    } else if (courante && ligne && ligne !== "`") courante.push(ligne);
  }
  return resultat;
}

function champ(lignes: string[] | undefined, cle: string): string | null {
  const prefixe = `${cle}:`;
  const ligne = lignes?.find((l) => l.toLowerCase().startsWith(prefixe));
  const valeur = ligne?.slice(prefixe.length).trim();
  return valeur && valeur !== "undefined" ? valeur : null;
}

/** « 8.2.26 64bit » → « 8.2.26 » ; « 10.6.20-MariaDB-log » → « MariaDB 10.6.20 » ; « 8.0.36 » → « MySQL 8.0.36 ». */
const versionPhp = (v: string | null) => v?.match(/^\d+\.\d+(?:\.\d+)?/)?.[0] ?? null;
function versionBase(v: string | null): string | null {
  if (!v) return null;
  const numero = v.match(/\d+\.\d+(?:\.\d+)?/)?.[0];
  if (!numero) return null;
  return /mariadb/i.test(v) ? `MariaDB ${numero}` : `MySQL ${numero}`;
}

/** « Divi (Divi) » → « Divi » ; « Astra Child (astra-child) » → « Astra Child ». */
const nomTheme = (v: string | null) => v?.replace(/\s*\([^)]*\)\s*$/, "").trim() || null;

/** « Contact Form 7: version: 6.0.1, author: Takayuki Miyoshi, Auto-updates disabled » (le nom peut contenir « : »). */
function lireExtension(ligne: string, active: boolean): ExtensionLue | null {
  const m = /^(.+?): version: ([^,]*)(?:, author: .*?)?(?:, Auto-updates (enabled|disabled))?$/i.exec(ligne);
  if (m) return { nom: m[1].trim().slice(0, 200), version: m[2].trim().slice(0, 50) || null, active, majAuto: m[3] ? m[3].toLowerCase() === "enabled" : null };
  const sansVersion = /^(.+?): (?:author: .*|Auto-updates .*)$/i.exec(ligne);
  return sansVersion ? { nom: sansVersion[1].trim().slice(0, 200), version: null, active, majAuto: null } : null;
}

const CONSTRUCTEURS: [RegExp, string][] = [
  [/^elementor$/i, "Elementor"],
  [/^wpbakery page builder$/i, "WPBakery"],
  [/^beaver builder/i, "Beaver Builder"],
  [/^oxygen$/i, "Oxygen"],
  [/^bricks$/i, "Bricks"],
  [/^divi builder$/i, "Divi"],
];

export function lireSanteSite(texte: string): SanteSite | null {
  const s = sections(texte.slice(0, TAILLE_MAX_SANTE));
  if (!s.has("wp-core")) return null;
  const core = s.get("wp-core");
  const theme = s.get("wp-active-theme");
  const extensions = [
    ...(s.get("wp-plugins-active") ?? []).map((l) => lireExtension(l, true)),
    ...(s.get("wp-plugins-inactive") ?? []).map((l) => lireExtension(l, false)),
  ].filter((e): e is ExtensionLue => e !== null);
  // Une même extension ne figure qu'une fois (la première trouvée).
  const uniques = [...new Map(extensions.map((e) => [e.nom.toLowerCase(), e])).values()];
  const nom = nomTheme(champ(theme, "name"));
  const parent = nomTheme(champ(s.get("wp-parent-theme"), "name"));
  const actives = uniques.filter((e) => e.active);
  const constructeur =
    [nom, parent].some((t) => t && /^divi$|^extra$/i.test(t)) ? "Divi"
      : (CONSTRUCTEURS.find(([motif]) => actives.some((e) => motif.test(e.nom)))?.[1] ?? null);
  return {
    wpVersion: champ(core, "version")?.match(/^\d+(?:\.\d+)*/)?.[0] ?? null,
    theme: nom ? (parent && parent !== nom ? `${nom} (enfant de ${parent})` : nom).slice(0, 150) : null,
    themeVersion: champ(theme, "version")?.slice(0, 30) ?? null,
    phpVersion: versionPhp(champ(s.get("wp-server"), "php_version")),
    dbVersion: versionBase(champ(s.get("wp-database"), "server_version")),
    serveur: champ(s.get("wp-server"), "httpd_software")?.slice(0, 150) ?? null,
    adresse: champ(core, "home_url") ?? champ(core, "site_url"),
    constructeur,
    extensions: uniques,
  };
}
