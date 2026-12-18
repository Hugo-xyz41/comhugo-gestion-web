"use client";

import { FileDown } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { GenrePeriode, PeriodeRapport } from "@/lib/metier/rapport-maintenance";

/**
 * Choix de la période du rapport de maintenance (mois, trimestre ou année), puis téléchargement du PDF.
 * La page est rafraîchie juste après, pour afficher la date du dernier rapport généré.
 */

const GENRES: { genre: GenrePeriode; libelle: string }[] = [
  { genre: "mois", libelle: "Un mois" },
  { genre: "trimestre", libelle: "Un trimestre" },
  { genre: "annee", libelle: "Une année" },
];

export function ChoixRapportMaintenance({ siteId, periodes, securite }: {
  siteId: string;
  periodes: Record<GenrePeriode, PeriodeRapport[]>;
  /** Note Mozilla Observatory du site (null : pas encore analysé, la case est désactivée). */
  securite: string | null;
}) {
  const router = useRouter();
  const [genre, setGenre] = useState<GenrePeriode>("mois");
  // Par défaut : le dernier mois terminé (le mois en cours n'est pas complet), sinon le premier proposé.
  const defaut = (g: GenrePeriode) => (periodes[g].find((p) => !p.enCours) ?? periodes[g][0])?.code ?? "";
  const [code, setCode] = useState(defaut("mois"));
  const [lance, setLance] = useState(false);
  return (
    <form method="get" action={`/sites/${siteId}/rapport-maintenance`} className="space-y-3"
      onSubmit={() => {
        setLance(true);
        setTimeout(() => { router.refresh(); setLance(false); }, 4000);
      }}>
      <fieldset className="flex flex-wrap gap-2">
        <legend className="mb-1.5 text-[14px] font-semibold">Période du rapport</legend>
        {GENRES.map((g) => (
          <label key={g.genre} className={`cursor-pointer rounded-lg border-2 px-3.5 py-1.5 text-[14px] font-semibold transition ${genre === g.genre ? "border-encre bg-encre text-white" : "border-filet hover:border-encre/40"}`}>
            <input type="radio" className="sr-only" name="genre" value={g.genre} checked={genre === g.genre} onChange={() => { setGenre(g.genre); setCode(defaut(g.genre)); }} />
            {g.libelle}
          </label>
        ))}
      </fieldset>
      <label className={`flex items-center gap-2 text-[14px] ${securite ? "cursor-pointer" : "text-encre-45"}`}>
        <input type="checkbox" name="securite" value="1" disabled={!securite} className="size-4 accent-encre" />
        Ajouter la note de sécurité Mozilla Observatory{securite ? ` (${securite})` : " (site pas encore analysé)"}
      </label>
      <div className="flex flex-wrap items-end gap-3">
        <label className="space-y-1.5">
          <span className="block text-[13px] text-encre-70">{genre === "mois" ? "Mois" : genre === "trimestre" ? "Trimestre" : "Année"}</span>
          <select name="periode" value={code} onChange={(e) => setCode(e.target.value)}
            className="h-11 min-w-60 rounded-lg border border-filet bg-surface px-3 text-[15px] first-letter:uppercase">
            {periodes[genre].map((p) => (
              <option key={p.code} value={p.code}>{p.libelle.charAt(0).toUpperCase() + p.libelle.slice(1)}{p.enCours ? " (en cours)" : ""}</option>
            ))}
          </select>
        </label>
        <button type="submit" disabled={!code}
          className="inline-flex h-11 items-center gap-2 rounded-lg bg-signal px-5 text-[15px] font-semibold text-white shadow-[0_4px_14px_rgb(229_41_58/0.35)] hover:bg-[#c91f2f] disabled:opacity-50">
          <FileDown aria-hidden="true" className="size-4" />{lance ? "Préparation du PDF…" : "Générer le PDF"}
        </button>
      </div>
    </form>
  );
}
