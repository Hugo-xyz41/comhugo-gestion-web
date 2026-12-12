import type { Metadata } from "next";
import Link from "next/link";
import { TitrePage } from "@/components/page";
import { exigerSession } from "@/lib/auth/requete";
import { db } from "@/lib/db";
import { listerFormules } from "@/lib/metier/formules";
import { formaterMontant } from "@/lib/metier/montants";

export const metadata: Metadata = { title: "Formules de maintenance — COM'HUGO GESTION WEB" };

export default async function PageFormules() {
  await exigerSession();
  const formules = await listerFormules(db());
  const groupes = [
    { titre: "Sites vitrines", type: "vitrine" as const },
    { titre: "Sites e-commerce", type: "ecommerce" as const },
  ];
  return (
    <>
      <TitrePage titre="Formules de maintenance">
        Catalogue modifiable à tout moment. Le tarif d&apos;une formule est proposé par défaut lorsqu&apos;elle est choisie pour une nouvelle
        prestation ; les prestations existantes gardent leur propre tarif.
      </TitrePage>
      <div className="space-y-8">
        {groupes.map((g) => (
          <section key={g.type}>
            <h2 className="mb-3 text-lg font-semibold tracking-tight">{g.titre}</h2>
            <ul className="grid gap-3 md:grid-cols-3">
              {formules
                .filter((f) => f.typeSite === g.type)
                .map((f) => (
                  <li key={f.id}>
                    <Link href={`/formules/${f.id}`}
                      className={`flex h-full flex-col gap-2 rounded-2xl border border-filet border-t-4 bg-surface p-5 transition hover:border-encre/30 ${g.type === "vitrine" ? "border-t-vitrine" : "border-t-ecommerce"}`}>
                      <span className="text-[13px] font-semibold text-encre-45">Niveau {f.niveau}</span>
                      <span className="font-semibold">{f.nom}</span>
                      {f.aCompleter ? (
                        <span className="text-sm text-signal">À compléter : description, tarif, prestations incluses, conditions.</span>
                      ) : (
                        <>
                          {f.prix !== null && <span className="text-xl font-semibold">{formaterMontant(f.prix)} HT / an</span>}
                          {f.description && <span className="line-clamp-3 text-sm text-encre-70">{f.description}</span>}
                        </>
                      )}
                      <span className="mt-auto pt-2 text-sm font-medium text-encre-70 underline decoration-filet underline-offset-4">Modifier</span>
                    </Link>
                  </li>
                ))}
            </ul>
          </section>
        ))}
      </div>
    </>
  );
}
