import type { Metadata } from "next";
import Link from "next/link";
import { Carte, LienBouton, TitrePage, Vide } from "@/components/page";
import { exigerSession } from "@/lib/auth/requete";
import { db } from "@/lib/db";
import { VARIABLES_MODELE } from "@/lib/emails/format";
import { CODE_MODELE_RAPPEL, listerModeles } from "@/lib/metier/emails";
import { formaterHorodatage } from "@/lib/metier/validation";

export const metadata: Metadata = { title: "Modèles d'e-mails — COM'HUGO GESTION WEB" };

export default async function PageModeles() {
  await exigerSession();
  const modeles = await listerModeles(db());
  return (
    <div className="space-y-6">
      <TitrePage titre="Modèles d'e-mails" fil={[{ href: "/emails", libelle: "E-mails" }]}
        actions={<LienBouton href="/emails/modeles/nouveau">Nouveau modèle</LienBouton>}>
        Textes de départ, que vous pouvez toujours retoucher message par message avant l&apos;envoi. Le modèle « Rappel de renouvellement » sert au
        bouton « Préparer l&apos;e-mail » de la page Rappels.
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
                  {m.code === CODE_MODELE_RAPPEL && <span className="ml-2 rounded-full bg-fond px-2 py-0.5 text-xs font-medium text-encre-70">utilisé par les rappels</span>}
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
