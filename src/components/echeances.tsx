import { CircleCheck, Clock, Package, Server, TriangleAlert, Wrench, type LucideIcon } from "lucide-react";
import type { TypePrestation } from "@/lib/metier/libelles";
import { categorieEcheance, delaiCourt, tonEcheance, type CategorieEcheance, type LignePrestationFiche } from "@/lib/metier/tableau";

/**
 * Échéances visibles d'un coup d'œil : à gauche la couleur de la prestation (hébergement en vert, maintenance en bleu canard),
 * à droite la date, sur un fond qui dit l'urgence (rouge : dépassée ; orange : moins de 60 jours).
 */

const CATEGORIES: Record<CategorieEcheance, { classe: string; icones: LucideIcon[] }> = {
  hebergement: { classe: "bg-heberge text-white", icones: [Server] },
  complet: { classe: "bg-linear-to-r from-heberge to-maintenance text-white", icones: [Server, Wrench] },
  maintenance: { classe: "bg-maintenance text-white", icones: [Wrench] },
  autre: { classe: "bg-encre/70 text-white", icones: [Package] },
};

const LIBELLES_COURTS: Record<TypePrestation, string> = {
  hebergement: "Hébergement",
  hebergement_domaine: "Hébergement + domaine",
  hebergement_domaine_maintenance: "Héberg. + domaine + maintenance",
  maintenance: "Maintenance",
  autre: "Autre",
};

const TONS = {
  rouge: "bg-signal text-white",
  orange: "bg-amber-100 text-amber-950",
  vert: "bg-white text-encre-70",
  neutre: "bg-white text-encre",
};

const DATE = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
export const dateCourte = (iso: string) => DATE.format(new Date(`${iso}T00:00:00Z`));

/** Pastille de couleur et pictogramme d'une prestation (sans la date). */
export function PastilleCategorie({ type, compacte = false }: { type: TypePrestation; compacte?: boolean }) {
  const c = CATEGORIES[categorieEcheance(type)];
  return (
    <span className={`inline-flex shrink-0 items-center gap-1 rounded-md font-semibold ${compacte ? "px-1.5 py-0.5 text-[11px]" : "px-2 py-0.5 text-xs"} ${c.classe}`}>
      {c.icones.map((I, i) => <I key={i} aria-hidden="true" className="size-3.5" />)}
      {LIBELLES_COURTS[type]}
    </span>
  );
}

/** Une échéance : couleur de la prestation, date en gras, délai restant. */
export function Echeance({ ligne, compacte = false }: { ligne: LignePrestationFiche; compacte?: boolean }) {
  const ton = tonEcheance(ligne.etat);
  const c = CATEGORIES[categorieEcheance(ligne.type)];
  const IconeDelai = ton === "rouge" ? TriangleAlert : ton === "vert" ? CircleCheck : Clock;
  const detail = ton === "vert" ? ligne.etat.libelle : delaiCourt(ligne.etat.joursAvantEcheance);
  return (
    <div title={`${ligne.libelle} — ${ligne.etat.libelle}${ligne.etat.alerte ? ` — ${ligne.etat.alerte}` : ""}`}
      className={`flex overflow-hidden rounded-lg ring-1 ${ton === "rouge" ? "ring-signal" : ton === "orange" ? "ring-amber-500" : "ring-filet"}`}>
      <span className={`flex shrink-0 items-center gap-0.5 ${compacte ? "px-1.5" : "px-2"} ${c.classe}`}>
        {c.icones.map((I, i) => <I key={i} aria-hidden="true" className={compacte ? "size-3.5" : "size-4"} />)}
        <span className="sr-only">{LIBELLES_COURTS[ligne.type]}</span>
      </span>
      <span className={`flex min-w-0 flex-1 flex-col ${compacte ? "px-2 py-1" : "px-3 py-1.5"} ${TONS[ton]}`}>
        <span className={`truncate font-semibold opacity-80 ${compacte ? "text-[10px] uppercase tracking-wide" : "text-[11px] uppercase tracking-wide"}`}>
          {LIBELLES_COURTS[ligne.type]}
        </span>
        <strong className={`leading-tight ${compacte ? "text-[15px]" : "text-[17px]"}`}>{dateCourte(ligne.echeance)}</strong>
        <span className={`inline-flex items-center gap-1 font-medium ${compacte ? "text-[11px]" : "text-xs"}`}>
          <IconeDelai aria-hidden="true" className="size-3" />
          {detail}
        </span>
      </span>
    </div>
  );
}

/** Légende du code couleur des échéances. */
export function LegendeEcheances() {
  const pastille = (classe: string, texte: string, icones: LucideIcon[]) => (
    <span className="flex items-center gap-1.5">
      <span className={`inline-flex h-5 items-center gap-0.5 rounded px-1 ${classe}`} aria-hidden="true">
        {icones.map((I, i) => <I key={i} className="size-3" />)}
      </span>
      {texte}
    </span>
  );
  return (
    <div className="flex flex-wrap items-center gap-x-5 gap-y-2 rounded-xl border border-filet bg-surface px-4 py-2.5 text-[13px] text-encre-70">
      <span className="font-semibold text-encre">Code couleur</span>
      {pastille(CATEGORIES.hebergement.classe, "Hébergement / domaine", CATEGORIES.hebergement.icones)}
      {pastille(CATEGORIES.maintenance.classe, "Maintenance", CATEGORIES.maintenance.icones)}
      {pastille(CATEGORIES.complet.classe, "Les deux", CATEGORIES.complet.icones)}
      <span className="hidden h-4 w-px bg-filet sm:block" aria-hidden="true" />
      <span className="flex items-center gap-1.5"><span className="size-3.5 rounded bg-signal" aria-hidden="true" />Dépassée ou en alerte</span>
      <span className="flex items-center gap-1.5"><span className="size-3.5 rounded bg-amber-100 ring-1 ring-amber-500" aria-hidden="true" />Moins de 60 jours</span>
      <span className="flex items-center gap-1.5"><CircleCheck aria-hidden="true" className="size-3.5" />Renouvellement réglé</span>
    </div>
  );
}
