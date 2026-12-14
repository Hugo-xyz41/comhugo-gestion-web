import type { Metadata } from "next";
import Link from "next/link";
import { EmblemeMaintenance, estNiveauMaintenance } from "@/components/embleme-maintenance";
import { TitrePage } from "@/components/page";
import { exigerSession } from "@/lib/auth/requete";
import { db } from "@/lib/db";
import { listerFormules } from "@/lib/metier/formules";
import { NIVEAUX_FORMULE, TAILLES_FORMULE, type TailleFormule } from "@/lib/metier/libelles";
import { formaterMontant } from "@/lib/metier/montants";

export const metadata: Metadata = { title: "Formules de maintenance — COM'HUGO GESTION WEB" };

export default async function PageFormules() {
  await exigerSession();
  const formules = await listerFormules(db());
  return (
    <>
      <TitrePage titre="Formules de maintenance">
        Tarifs catalogue, modifiables à tout moment. Le tarif d&apos;une formule est seulement <strong className="font-semibold text-encre">proposé</strong>{" "}
        lors de la création d&apos;une prestation : chaque client garde son propre prix (remises), et changer le catalogue ne modifie
        aucune prestation existante.
      </TitrePage>
      <div className="space-y-8">
        {(Object.keys(TAILLES_FORMULE) as TailleFormule[]).map((taille) => {
          const t = TAILLES_FORMULE[taille];
          const bordure = t.typeSite === "vitrine" ? "border-t-vitrine" : "border-t-ecommerce";
          return (
            <section key={taille}>
              <h2 className="mb-3 text-lg font-semibold tracking-tight">
                {t.libelle} <span className="text-sm font-normal text-encre-45">· {t.detail}</span>
              </h2>
              <ul className="grid gap-3 md:grid-cols-3">
                {formules
                  .filter((f) => f.taille === taille)
                  .map((f) => (
                    <li key={f.id}>
                      <Link href={`/formules/${f.id}`}
                        className={`flex h-full flex-col gap-2 rounded-2xl border border-filet border-t-4 bg-surface p-5 transition hover:border-encre/30 ${bordure}`}>
                        <span className="flex items-center gap-2.5 text-[13px] font-semibold text-encre-45">
                          {estNiveauMaintenance(f.niveau) && <EmblemeMaintenance niveau={f.niveau} taille={44} />}
                          Niveau {f.niveau} · {NIVEAUX_FORMULE[f.niveau as 1 | 2 | 3]}
                        </span>
                        {f.prix !== null ? (
                          <span>
                            <span className="text-xl font-semibold">{formaterMontant(f.prix)} HT / an</span>
                            <span className="block text-sm text-encre-45">soit {formaterMontant(Math.round(f.prix / 12))} HT / mois</span>
                          </span>
                        ) : (
                          <span className="text-sm text-signal">Tarif à compléter</span>
                        )}
                        {f.inclus ? (
                          <span className="text-sm text-encre-70">{f.inclus.split("\n").filter((l) => l.trim()).length} prestations incluses</span>
                        ) : (
                          <span className="text-sm text-signal">Description et prestations incluses à compléter</span>
                        )}
                        <span className="mt-auto pt-2 text-sm font-medium text-encre-70 underline decoration-filet underline-offset-4">Voir et modifier</span>
                      </Link>
                    </li>
                  ))}
              </ul>
            </section>
          );
        })}
      </div>
    </>
  );
}
