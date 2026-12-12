import Link from "next/link";
import { STATUTS_CLIENT, TYPES_SITE, type StatutClient, type TypeSite } from "@/lib/metier/libelles";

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
      <span className="text-encre-45">· Repère vert « hébergement / domaine compris » : avec les prestations (partie 1c)</span>
    </p>
  );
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
