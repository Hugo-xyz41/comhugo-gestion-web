import type { Metadata } from "next";
import { ActionConfirmee, FormulaireAjoutOpposition } from "@/components/fiches/formulaire-prospection";
import { Carte, TitrePage, Vide } from "@/components/page";
import { exigerSession } from "@/lib/auth/requete";
import { db } from "@/lib/db";
import { RAISONS_OPPOSITION } from "@/lib/metier/libelles";
import { listerOppositions } from "@/lib/metier/prospects";
import { formaterHorodatage } from "@/lib/metier/validation";
import { actionAjouterOpposition, actionRetirerOpposition } from "../actions";

export const metadata: Metadata = { title: "Liste d'opposition — COM'HUGO GESTION WEB" };

export default async function PageOppositions() {
  await exigerSession();
  const oppositions = await listerOppositions(db());
  return (
    <div className="space-y-6">
      <TitrePage titre="Liste d'opposition" fil={[{ href: "/prospection", libelle: "Prospection" }]}>
        Adresses et domaines qui ne doivent plus être contactés. La liste est vérifiée avant <strong className="font-semibold text-encre">chaque</strong> envoi
        d&apos;e-mail, quel qu&apos;il soit : un envoi vers une adresse de la liste est bloqué.
      </TitrePage>
      <Carte titre="Ajouter">
        <FormulaireAjoutOpposition action={actionAjouterOpposition} />
      </Carte>
      <Carte titre={`Liste (${oppositions.length})`}>
        {oppositions.length === 0 ? (
          <Vide>Aucune opposition enregistrée.</Vide>
        ) : (
          <ul className="divide-y divide-filet">
            {oppositions.map((o) => (
              <li key={o.id} className="flex flex-wrap items-start justify-between gap-3 py-3">
                <div className="min-w-0 text-sm">
                  <p className="font-semibold">{o.type === "domaine" ? `@${o.valeur} (tout le domaine)` : o.valeur}</p>
                  <p className="text-encre-70">{RAISONS_OPPOSITION[o.raison]} · le {formaterHorodatage(o.creeLe)}{o.note && ` · « ${o.note} »`}</p>
                </div>
                <ActionConfirmee action={actionRetirerOpposition.bind(null, o.id)} bouton="Retirer" variante="discret" danger
                  confirmer="Oui, retirer"
                  question={<>Retirer <strong>{o.valeur}</strong> de la liste ? À faire uniquement si la personne a de nouveau accepté d&apos;être contactée.</>} />
              </li>
            ))}
          </ul>
        )}
      </Carte>
    </div>
  );
}
