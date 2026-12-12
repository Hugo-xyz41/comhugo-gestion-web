import Link from "next/link";
import { STATUTS_CLIENT, type StatutClient } from "@/lib/metier/libelles";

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
