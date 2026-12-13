import { adresseLogo } from "@/lib/metier/logos";
import type { TypeSite } from "@/lib/metier/libelles";

/** Vignette carrée du logo d'un site ; sans logo, l'initiale du site aux couleurs de son type. */
const COULEURS: Record<TypeSite | "inconnu", string> = {
  vitrine: "bg-vitrine text-white",
  ecommerce: "bg-ecommerce text-white",
  autre: "bg-encre/70 text-white",
  inconnu: "bg-encre/15 text-encre",
};

export function LogoSite({
  site,
  taille = 48,
  className = "",
}: {
  site: { id: string; nom: string; logo: string | null; type_site?: TypeSite | null };
  taille?: number;
  className?: string;
}) {
  const style = { width: taille, height: taille };
  if (site.logo)
    return (
      // eslint-disable-next-line @next/next/no-img-element -- image servie par l'application, déjà au bon format
      <img src={adresseLogo(site.id, site.logo)} alt={`Logo ${site.nom}`} width={taille} height={taille} loading="lazy"
        className={`shrink-0 rounded-xl border border-filet bg-white object-contain ${className}`} style={style} />
    );
  const initiale = site.nom.trim().charAt(0).toUpperCase() || "?";
  return (
    <span aria-hidden="true" style={{ ...style, fontSize: Math.round(taille * 0.42) }}
      className={`inline-flex shrink-0 items-center justify-center rounded-xl font-semibold ${COULEURS[site.type_site ?? "inconnu"]} ${className}`}>
      {initiale}
    </span>
  );
}
