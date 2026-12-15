import type { Metadata } from "next";
import Link from "next/link";
import { Check, Pencil, ShoppingCart, Store } from "lucide-react";
import { EmblemeMaintenance, estNiveauMaintenance } from "@/components/embleme-maintenance";
import { Bandeau, TitrePage } from "@/components/page";
import { exigerSession } from "@/lib/auth/requete";
import { db } from "@/lib/db";
import { listerFormules, type Formule } from "@/lib/metier/formules";
import { NIVEAUX_FORMULE, TAILLES_FORMULE, type TailleFormule } from "@/lib/metier/libelles";
import { formaterMontant } from "@/lib/metier/montants";

export const metadata: Metadata = { title: "Formules de maintenance — COM'HUGO GESTION WEB" };

/** Couleur de chaque niveau : bandeau du haut de la carte. */
const TONS_NIVEAU: Record<number, string> = {
  1: "from-[#2b6cb0] to-[#2271b1]",
  2: "from-[#7f54b3] to-[#5b2d91]",
  3: "from-[#e5293a] to-[#8f1022]",
};

const TYPES = [
  { typeSite: "vitrine", titre: "Sites vitrines", Icone: Store, fond: "bg-vitrine-fond border-y border-vitrine/20", pastille: "bg-vitrine" },
  { typeSite: "ecommerce", titre: "Boutiques en ligne", Icone: ShoppingCart, fond: "bg-ecommerce-fond border-y border-ecommerce/20", pastille: "bg-ecommerce" },
] as const;

function CarteFormule({ f }: { f: Formule }) {
  const inclus = (f.inclus ?? "").split("\n").map((l) => l.replace(/^[-•✓*\s]+/, "").trim()).filter(Boolean);
  return (
    <Link href={`/formules/${f.id}`}
      className="group flex h-full flex-col overflow-hidden rounded-3xl border border-filet bg-surface shadow-[0_2px_10px_rgb(17_0_32/0.08)] transition hover:-translate-y-1 hover:shadow-[0_14px_30px_rgb(17_0_32/0.16)]">
      <span className={`flex items-center gap-3 bg-linear-to-r px-5 py-4 text-white ${TONS_NIVEAU[f.niveau] ?? "from-encre to-encre"}`}>
        {estNiveauMaintenance(f.niveau) && <span className="rounded-full bg-white p-1"><EmblemeMaintenance niveau={f.niveau} taille={44} /></span>}
        <span>
          <span className="block text-[12px] font-bold uppercase tracking-wider text-white/80">Niveau {f.niveau}</span>
          <span className="block text-xl font-bold">{NIVEAUX_FORMULE[f.niveau as 1 | 2 | 3] ?? f.nom}</span>
        </span>
      </span>
      <span className="flex flex-1 flex-col gap-4 p-5">
        {f.prix !== null ? (
          <span>
            <span className="text-3xl font-bold tracking-tight">{formaterMontant(f.prix).replace(/,00 €$/, " €")}</span>
            <span className="ml-1 text-sm font-semibold text-encre-70">HT / an</span>
            <span className="block text-sm text-encre-70">soit {formaterMontant(Math.round(f.prix / 12))} HT / mois</span>
          </span>
        ) : (
          <span className="rounded-xl bg-signal/10 px-3 py-2 text-sm font-semibold text-signal">Tarif à compléter</span>
        )}
        {inclus.length > 0 ? (
          <ul className="space-y-1.5 text-sm text-encre-70">
            {inclus.slice(0, 5).map((l, i) => (
              <li key={i} className="flex gap-2"><Check aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-heberge" />{l}</li>
            ))}
            {inclus.length > 5 && <li className="pl-6 font-semibold text-encre">+ {inclus.length - 5} autre{inclus.length - 5 > 1 ? "s" : ""}</li>}
          </ul>
        ) : (
          <span className="text-sm font-semibold text-signal">Description et prestations incluses à compléter</span>
        )}
        <span className="mt-auto inline-flex items-center gap-1.5 border-t border-filet pt-3 text-sm font-bold text-encre group-hover:text-signal">
          <Pencil aria-hidden="true" className="size-4" />Voir et modifier
        </span>
      </span>
    </Link>
  );
}

export default async function PageFormules() {
  await exigerSession();
  const formules = await listerFormules(db());
  const tailles = Object.keys(TAILLES_FORMULE) as TailleFormule[];
  return (
    <div className="space-y-0">
      <TitrePage titre="Formules de maintenance">
        Tarifs catalogue, modifiables à tout moment. Le tarif d&apos;une formule est seulement <strong className="font-semibold text-encre">proposé</strong>{" "}
        lors de la création d&apos;une prestation : chaque client garde son propre prix (remises), et changer le catalogue ne modifie
        aucune prestation existante.
      </TitrePage>
      {TYPES.map((t, i) => (
        <Bandeau key={t.typeSite} ton="libre" className={`${t.fond} ${i === 0 ? "-mt-8 sm:-mt-10" : ""}`}>
          <h2 className="mb-6 flex items-center gap-3 text-2xl font-bold tracking-tight">
            <span className={`inline-flex size-11 items-center justify-center rounded-xl text-white ${t.pastille}`} aria-hidden="true"><t.Icone className="size-6" /></span>
            {t.titre}
          </h2>
          <div className="grid gap-8 2xl:grid-cols-2">
            {tailles.filter((taille) => TAILLES_FORMULE[taille].typeSite === t.typeSite).map((taille) => (
              <section key={taille}>
                <h3 className="mb-3 text-lg font-bold">
                  {TAILLES_FORMULE[taille].libelle} <span className="text-sm font-medium text-encre-70">· {TAILLES_FORMULE[taille].detail}</span>
                </h3>
                <ul className="grid gap-4 md:grid-cols-3">
                  {formules.filter((f) => f.taille === taille).map((f) => (
                    <li key={f.id}><CarteFormule f={f} /></li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
        </Bandeau>
      ))}
    </div>
  );
}
