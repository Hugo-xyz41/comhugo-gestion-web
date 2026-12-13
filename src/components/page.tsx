import Link from "next/link";
import { STATUTS_CLIENT, STATUTS_EMAIL, STATUTS_PROSPECT, TYPES_SITE, type StatutClient, type StatutEmail, type StatutProspect, type TypeSite } from "@/lib/metier/libelles";
import type { EtatPeriode } from "@/lib/metier/renouvellements";

/** Briques de mise en page de l'espace connecté. */

export function TitrePage({
  titre,
  fil,
  actions,
  children,
}: {
  titre: React.ReactNode;
  fil?: { href: string; libelle: string }[];
  actions?: React.ReactNode;
  children?: React.ReactNode;
}) {
  return (
    <div className="mb-8">
      {fil && fil.length > 0 && (
        <nav aria-label="Fil d'Ariane" className="mb-4 flex flex-wrap items-center gap-1.5 text-sm text-encre-45">
          {fil.map((e, i) => (
            <span key={e.href} className="flex items-center gap-1.5">
              {i > 0 && <span aria-hidden="true">/</span>}
              <Link href={e.href} className="hover:text-encre">
                {e.libelle}
              </Link>
            </span>
          ))}
        </nav>
      )}
      <span className="mb-5 block h-1 w-12 bg-signal" aria-hidden="true" />
      <div className="flex flex-wrap items-start justify-between gap-4">
        <h1 className="text-3xl font-semibold tracking-tight">{titre}</h1>
        {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      </div>
      {children && <div className="mt-3 text-[15px] leading-relaxed text-encre-70">{children}</div>}
    </div>
  );
}

export function Carte({
  titre,
  actions,
  children,
  id,
}: {
  titre?: string;
  actions?: React.ReactNode;
  children: React.ReactNode;
  id?: string;
}) {
  return (
    <section id={id} className="scroll-mt-6 rounded-2xl border border-filet bg-surface p-5 sm:p-7">
      {(titre || actions) && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          {titre && <h2 className="text-lg font-semibold tracking-tight">{titre}</h2>}
          {actions}
        </div>
      )}
      {children}
    </section>
  );
}

export function LienBouton({
  href,
  children,
  variante = "principal",
}: {
  href: string;
  children: React.ReactNode;
  variante?: "principal" | "secondaire" | "discret";
}) {
  const styles = {
    principal: "h-11 bg-encre px-5 text-[15px] text-white hover:bg-encre/90",
    secondaire: "h-11 border border-filet bg-surface px-5 text-[15px] text-encre hover:border-encre/40",
    discret: "h-9 border border-filet bg-surface px-3.5 text-sm text-encre-70 hover:border-encre/40 hover:text-encre",
  }[variante];
  return (
    <Link href={href} className={`inline-flex items-center justify-center rounded-lg font-semibold transition ${styles}`}>
      {children}
    </Link>
  );
}

const STYLES_STATUT: Record<StatutClient, string> = {
  actif: "bg-encre text-white",
  prospect: "border border-signal text-signal",
  inactif: "bg-fond text-encre-70",
  ancien: "border border-filet text-encre-45",
};

export function BadgeStatut({ statut }: { statut: StatutClient }) {
  return (
    <span className={`inline-flex shrink-0 items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${STYLES_STATUT[statut]}`}>
      {STATUTS_CLIENT[statut]}
    </span>
  );
}

/** Couleurs par type de site : barre latérale, fond léger et pastille. */
export const COULEURS_SITE: Record<TypeSite | "inconnu", { barre: string; fond: string; pastille: string }> = {
  vitrine: { barre: "border-l-vitrine", fond: "bg-vitrine-fond/60", pastille: "bg-vitrine-fond text-vitrine" },
  ecommerce: { barre: "border-l-ecommerce", fond: "bg-ecommerce-fond/60", pastille: "bg-ecommerce-fond text-ecommerce" },
  autre: { barre: "border-l-encre/25", fond: "bg-fond/60", pastille: "bg-fond text-encre-70" },
  inconnu: { barre: "border-l-encre/10", fond: "", pastille: "border border-dashed border-encre/30 text-encre-45" },
};

export function BadgeTypeSite({ type }: { type: TypeSite | null }) {
  return (
    <span className={`inline-flex shrink-0 items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${COULEURS_SITE[type ?? "inconnu"].pastille}`}>
      {type ? TYPES_SITE[type] : "Type à préciser"}
    </span>
  );
}

/** Légende du code couleur. */
export function LegendeSites() {
  return (
    <p className="flex flex-wrap items-center gap-x-4 gap-y-2 text-[13px] text-encre-70">
      {(Object.keys(TYPES_SITE) as TypeSite[]).map((t) => (
        <span key={t} className="flex items-center gap-1.5">
          <span className={`size-3 rounded-sm ${COULEURS_SITE[t].pastille}`} aria-hidden="true" />
          {TYPES_SITE[t]}
        </span>
      ))}
      <span className="flex items-center gap-1.5">
        <span className="size-2.5 rounded-full bg-heberge" aria-hidden="true" />
        Hébergement ou domaine compris
      </span>
    </p>
  );
}

/** Repère vert : hébergement ou nom de domaine compris dans une prestation active. */
export function RepereHeberge({ compact = false }: { compact?: boolean }) {
  if (compact)
    return <span className="inline-block size-2.5 shrink-0 rounded-full bg-heberge" title="Hébergement ou domaine compris" aria-label="Hébergement ou domaine compris" />;
  return (
    <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-heberge-fond px-2.5 py-0.5 text-xs font-semibold text-heberge">
      <span className="size-1.5 rounded-full bg-heberge" aria-hidden="true" />
      Hébergement / domaine
    </span>
  );
}

const STYLES_ETAT: Record<EtatPeriode["code"], string> = {
  en_cours: "bg-fond text-encre-70",
  a_preparer: "border border-signal/60 text-signal",
  devis_envoye: "border border-encre/40 text-encre",
  devis_signe: "bg-encre/80 text-white",
  confirme: "bg-encre text-white",
  resilie: "border border-dashed border-encre/30 text-encre-45",
  expire: "bg-signal text-white",
};

/** Étape du renouvellement (avec « Expiré » calculé d'après la date). */
export function BadgeEtat({ etat }: { etat: EtatPeriode }) {
  return (
    <span className={`inline-flex shrink-0 items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${STYLES_ETAT[etat.code]}`}>
      {etat.code === "confirme" && <span aria-hidden="true" className="mr-1">✓</span>}
      {etat.libelle}
    </span>
  );
}

export function Alarme({ children }: { children: React.ReactNode }) {
  return <span className="inline-flex items-center gap-1 text-xs font-semibold text-signal">▲ {children}</span>;
}

export function BadgeArchive({ texte = "Archivé" }: { texte?: string }) {
  return (
    <span className="inline-flex shrink-0 items-center rounded-full border border-dashed border-encre/30 px-2.5 py-0.5 text-xs font-medium text-encre-45">
      {texte}
    </span>
  );
}

export function Vide({ children }: { children: React.ReactNode }) {
  return <p className="rounded-xl border border-dashed border-filet px-5 py-8 text-center text-sm text-encre-45">{children}</p>;
}

/** Ligne « libellé : valeur » ; n'affiche rien si la valeur est vide. */
export function Info({ libelle, children }: { libelle: string; children: React.ReactNode }) {
  if (children === null || children === undefined || children === "") return null;
  return (
    <>
      <dt className="text-encre-45">{libelle}</dt>
      <dd className="min-w-0 break-words">{children}</dd>
    </>
  );
}

const STYLES_EMAIL: Record<StatutEmail, string> = {
  brouillon: "border border-encre/40 text-encre",
  envoi_en_cours: "bg-fond text-encre-70",
  envoye: "bg-emerald-50 text-emerald-800 border border-emerald-600/40",
  erreur: "bg-signal text-white",
  a_verifier: "border border-signal text-signal",
  annule: "border border-dashed border-encre/30 text-encre-45",
};

/** Statut d'un e-mail (brouillon, envoyé, erreur…). */
export function BadgeStatutEmail({ statut }: { statut: StatutEmail }) {
  return (
    <span className={`inline-flex shrink-0 items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${STYLES_EMAIL[statut]}`}>
      {statut === "envoye" && <span aria-hidden="true" className="mr-1">✓</span>}
      {STATUTS_EMAIL[statut]}
    </span>
  );
}

const STYLES_PROSPECT: Record<StatutProspect, string> = {
  a_contacter: "border border-encre/40 text-encre",
  contacte: "bg-fond text-encre-70",
  interesse: "bg-encre/80 text-white",
  devis_envoye: "bg-encre text-white",
  gagne: "bg-emerald-50 text-emerald-800 border border-emerald-600/40",
  perdu: "border border-dashed border-encre/30 text-encre-45",
  opposition: "bg-signal text-white",
};

export function BadgeStatutProspect({ statut }: { statut: StatutProspect }) {
  return (
    <span className={`inline-flex shrink-0 items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${STYLES_PROSPECT[statut]}`}>
      {STATUTS_PROSPECT[statut]}
    </span>
  );
}
