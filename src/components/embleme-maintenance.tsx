/**
 * Visuel de chaque niveau de maintenance (images créées par Hugo, dans public/formules) :
 * 1 Essentielle (engrenage), 2 Classique (pinceau), 3 Premium (fusée).
 */
const NIVEAUX = {
  1: { nom: "Essentielle", image: "/formules/maintenance-essentielle.jpg" },
  2: { nom: "Classique", image: "/formules/maintenance-classique.jpg" },
  3: { nom: "Premium", image: "/formules/maintenance-premium.jpg" },
} as const;

export type NiveauMaintenance = keyof typeof NIVEAUX;

export const estNiveauMaintenance = (n: unknown): n is NiveauMaintenance => n === 1 || n === 2 || n === 3;

export const nomNiveau = (n: NiveauMaintenance) => NIVEAUX[n].nom;

export function EmblemeMaintenance({ niveau, taille = 40 }: { niveau: NiveauMaintenance; taille?: number }) {
  const { nom, image } = NIVEAUX[niveau];
  return (
    // eslint-disable-next-line @next/next/no-img-element -- petite image fixe servie telle quelle
    <img src={image} alt={`Maintenance ${nom}`} title={`Maintenance ${nom}`} width={taille} height={taille} loading="lazy" decoding="async"
      className="shrink-0 rounded-xl shadow-[0_2px_8px_rgb(17_0_32/0.25)] ring-1 ring-black/10" style={{ width: taille, height: taille }} />
  );
}

/** Les trois visuels côte à côte, avec leur nom (légende du formulaire). */
export function LegendeEmblemes() {
  return (
    <span className="flex flex-wrap items-center gap-x-4 gap-y-2 text-[13px] font-medium text-encre-70">
      {([1, 2, 3] as const).map((n) => (
        <span key={n} className="inline-flex items-center gap-2"><EmblemeMaintenance niveau={n} taille={36} />{nomNiveau(n)}</span>
      ))}
    </span>
  );
}
