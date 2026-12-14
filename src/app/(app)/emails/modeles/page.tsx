import type { Metadata } from "next";
import Link from "next/link";
import { Carte, LienBouton, TitrePage, Vide } from "@/components/page";
import { exigerSession } from "@/lib/auth/requete";
import { db } from "@/lib/db";
import { VARIABLES_MODELE } from "@/lib/emails/format";
import { CODE_MODELE_EXPIREE, CODE_MODELE_MAJ, CODE_MODELE_RAPPEL, listerModeles } from "@/lib/metier/emails";
import { TYPES_PRESTATION } from "@/lib/metier/libelles";
import { formaterHorodatage } from "@/lib/metier/validation";

export const metadata: Metadata = { title: "Modèles d'e-mails — COM'HUGO GESTION WEB" };

export default async function PageModeles() {
  await exigerSession();
  const modeles = await listerModeles(db());
  return (
    <div className="space-y-6">
      <TitrePage titre="Modèles d'e-mails" fil={[{ href: "/emails", libelle: "E-mails" }]}
        actions={
          <>
            <LienBouton href="/emails/modeles/nouveau?format=html" variante="discret">Nouveau modèle HTML</LienBouton>
            <LienBouton href="/emails/modeles/nouveau">Nouveau modèle texte</LienBouton>
          </>
        }>
        Deux sortes de modèles : <strong className="font-semibold text-encre">texte</strong> (mis en page automatiquement, retouchable message par message) et{" "}
        <strong className="font-semibold text-encre">HTML</strong> (votre propre mise en page, envoyée telle quelle). Sur la page Rappels, « Préparer
        l&apos;e-mail » propose le modèle relié au type de prestation, sinon « Rappel de renouvellement » ; vous pouvez en choisir un autre.
      </TitrePage>
      <Carte>
        {modeles.length === 0 ? (
          <Vide>Aucun modèle.</Vide>
        ) : (
          <ul className="divide-y divide-filet">
            {modeles.map((m) => (
              <li key={m.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <div className="min-w-0">
                  <Link href={`/emails/modeles/${m.id}`} className="font-semibold hover:underline">{m.nom}</Link>
                  {m.format === "html" && <span className="ml-2 rounded-full bg-encre px-2 py-0.5 text-xs font-medium text-white">HTML</span>}
                  {m.code === CODE_MODELE_RAPPEL && <span className="ml-2 rounded-full bg-fond px-2 py-0.5 text-xs font-medium text-encre-70">rappels (par défaut)</span>}
                  {m.code === CODE_MODELE_MAJ && <span className="ml-2 rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-semibold text-emerald-900">bouton « Site entièrement mis à jour »</span>}
                  {m.code === CODE_MODELE_EXPIREE && <span className="ml-2 rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-950">automatique : J+30 après la fin</span>}
                  {m.typePrestation && (
                    <span className="ml-2 rounded-full bg-fond px-2 py-0.5 text-xs font-medium text-encre-70">proposé pour : {TYPES_PRESTATION[m.typePrestation]}</span>
                  )}
                  <p className="truncate text-sm text-encre-70">Objet : {m.objet}</p>
                  <p className="text-[13px] text-encre-45">Modifié le {formaterHorodatage(m.modifieLe)}</p>
                </div>
                <LienBouton href={`/emails/modeles/${m.id}`} variante="discret">Modifier</LienBouton>
              </li>
            ))}
          </ul>
        )}
      </Carte>
      <Carte titre="Variables disponibles">
        <p className="mb-3 text-sm text-encre-70">
          Écrivez-les entre doubles accolades, par exemple <code className="rounded bg-fond px-1">{"{{echeance}}"}</code>. Elles sont remplacées à la préparation du
          message ; une variable sans valeur disparaît.
        </p>
        <dl className="grid gap-x-6 gap-y-1.5 text-sm sm:grid-cols-[11rem_1fr]">
          {Object.entries(VARIABLES_MODELE).map(([nom, explication]) => (
            <div key={nom} className="contents">
              <dt><code className="rounded bg-fond px-1">{`{{${nom}}}`}</code></dt>
              <dd className="text-encre-70">{explication}</dd>
            </div>
          ))}
        </dl>
      </Carte>
    </div>
  );
}
