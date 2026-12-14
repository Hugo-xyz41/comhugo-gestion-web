import { Cog, Paintbrush, Rocket } from "lucide-react";

/**
 * Emblème de chaque niveau de maintenance : un bouclier (protection du site) et un symbole.
 * 1 Essentielle : engrenage ; 2 Classique : pinceau ; 3 Premium : fusée.
 */
const NIVEAUX = {
  1: { nom: "Essentielle", Icone: Cog, de: "#2271b1", a: "#0e7490", bord: "#0b4f6c" },
  2: { nom: "Classique", Icone: Paintbrush, de: "#9b6fd0", a: "#6a3fa3", bord: "#4a2878" },
  3: { nom: "Premium", Icone: Rocket, de: "#f5b400", a: "#e5293a", bord: "#a3101f" },
} as const;

export type NiveauMaintenance = keyof typeof NIVEAUX;

export const estNiveauMaintenance = (n: unknown): n is NiveauMaintenance => n === 1 || n === 2 || n === 3;

export const nomNiveau = (n: NiveauMaintenance) => NIVEAUX[n].nom;

export function EmblemeMaintenance({ niveau, taille = 40, titre = true }: { niveau: NiveauMaintenance; taille?: number; titre?: boolean }) {
  const { nom, Icone, de, a, bord } = NIVEAUX[niveau];
  const id = `embleme-${niveau}`;
  return (
    <span className="relative inline-grid shrink-0 place-items-center" style={{ width: taille, height: taille }}
      role="img" aria-label={`Maintenance ${nom}`} title={titre ? `Maintenance ${nom}` : undefined}>
      <svg viewBox="0 0 24 24" width={taille} height={taille} aria-hidden="true" className="absolute inset-0 drop-shadow-sm">
        <defs>
          <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor={de} />
            <stop offset="1" stopColor={a} />
          </linearGradient>
        </defs>
        {/* Bouclier (tracé de l'icône « shield » de Lucide, licence ISC) */}
        <path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"
          fill={`url(#${id})`} stroke={bord} strokeWidth="1" strokeLinejoin="round" />
        <path d="M6 7.2c1.8-.2 3.9-1.1 5.6-2.4" stroke="white" strokeOpacity="0.45" strokeWidth="0.8" fill="none" strokeLinecap="round" />
      </svg>
      <Icone aria-hidden="true" className="relative text-white" style={{ width: taille * 0.42, height: taille * 0.42, marginTop: -taille * 0.04 }} strokeWidth={2.4} />
    </span>
  );
}

/** Les trois emblèmes côte à côte, avec leur nom (légende). */
export function LegendeEmblemes() {
  return (
    <span className="flex flex-wrap items-center gap-x-4 gap-y-2 text-[13px] text-encre-70">
      {([1, 2, 3] as const).map((n) => (
        <span key={n} className="inline-flex items-center gap-1.5"><EmblemeMaintenance niveau={n} taille={24} />{nomNiveau(n)}</span>
      ))}
    </span>
  );
}
