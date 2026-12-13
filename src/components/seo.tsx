import { ArrowDownRight, ArrowRight, ArrowUpRight, CircleCheck, CircleHelp, CircleX, TriangleAlert } from "lucide-react";
import { LIBELLES_NIVEAU, type Niveau } from "@/lib/seo/controles";

/** Éléments visuels des audits SEO : notes en anneau, niveaux, évolution. */

export function couleurNote(n: number | null): string {
  if (n === null) return "#9b93a6";
  return n >= 80 ? "#008a20" : n >= 50 ? "#d97706" : "#e5293a";
}

/** Note sur 100 dans un anneau coloré (vert ≥ 80, orange ≥ 50, rouge en dessous ; gris : non vérifiée). */
export function Note({ valeur, libelle, taille = 88 }: { valeur: number | null; libelle?: string; taille?: number }) {
  const rayon = 42;
  const tour = 2 * Math.PI * rayon;
  const couleur = couleurNote(valeur);
  return (
    <figure className="flex flex-col items-center gap-1.5">
      <svg viewBox="0 0 100 100" width={taille} height={taille} role="img" aria-label={`${libelle ?? "Note"} : ${valeur === null ? "non vérifiée" : `${valeur} sur 100`}`}>
        <circle cx="50" cy="50" r={rayon} fill="none" stroke="rgb(17 0 32 / 0.08)" strokeWidth="10" />
        {valeur !== null && (
          <circle cx="50" cy="50" r={rayon} fill="none" stroke={couleur} strokeWidth="10" strokeLinecap="round"
            strokeDasharray={`${(valeur / 100) * tour} ${tour}`} transform="rotate(-90 50 50)" />
        )}
        <text x="50" y="50" textAnchor="middle" dominantBaseline="central" fontSize={valeur === null ? 16 : 28} fontWeight="700" fill={valeur === null ? "#6f6679" : "#110020"}>
          {valeur === null ? "N. V." : valeur}
        </text>
      </svg>
      {libelle && <figcaption className="text-center text-[13px] font-semibold text-encre-70">{libelle}</figcaption>}
    </figure>
  );
}

/** Petite note en pastille (listes). */
export function PastilleNote({ valeur, titre }: { valeur: number | null; titre: string }) {
  return (
    <span title={`${titre} : ${valeur === null ? "non vérifiée" : `${valeur}/100`}`}
      className="inline-flex min-w-11 items-center justify-center rounded-lg px-2 py-1 text-sm font-bold text-white"
      style={{ backgroundColor: couleurNote(valeur) }}>
      {valeur ?? "–"}
    </span>
  );
}

const STYLES_NIVEAU: Record<Niveau, { classe: string; icone: typeof CircleX }> = {
  critique: { classe: "bg-signal text-white", icone: CircleX },
  a_ameliorer: { classe: "bg-amber-100 text-amber-950 ring-1 ring-amber-500", icone: TriangleAlert },
  correct: { classe: "bg-heberge-fond text-heberge ring-1 ring-heberge/40", icone: CircleCheck },
  non_verifie: { classe: "bg-fond text-encre-70 ring-1 ring-filet", icone: CircleHelp },
};

export function BadgeNiveau({ niveau }: { niveau: Niveau }) {
  const s = STYLES_NIVEAU[niveau];
  return (
    <span className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold ${s.classe}`}>
      <s.icone aria-hidden="true" className="size-3.5" />
      {LIBELLES_NIVEAU[niveau]}
    </span>
  );
}

/** Évolution d'une note par rapport à l'audit précédent. */
export function Evolution({ avant, apres }: { avant: number | null | undefined; apres: number | null }) {
  if (avant === null || avant === undefined || apres === null) return null;
  const d = apres - avant;
  const I = d > 0 ? ArrowUpRight : d < 0 ? ArrowDownRight : ArrowRight;
  return (
    <span className={`inline-flex items-center gap-0.5 text-xs font-semibold ${d > 0 ? "text-heberge" : d < 0 ? "text-signal" : "text-encre-45"}`}
      title={`Audit précédent : ${avant}/100`}>
      <I aria-hidden="true" className="size-3.5" />
      {d > 0 ? `+${d}` : d}
    </span>
  );
}
