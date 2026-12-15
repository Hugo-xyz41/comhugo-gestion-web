import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { FormulairePeriode } from "@/components/fiches/formulaire-prestation";
import { Carte, TitrePage } from "@/components/page";
import { montantSaisie, tauxSaisie } from "@/lib/metier/montants";
import { db } from "@/lib/db";
import { propositionRenouvellement } from "@/lib/metier/prestations";
import { lireReglages } from "@/lib/metier/reglages";
import { formaterDate } from "@/lib/metier/validation";
import { actionRenouveler } from "../../actions";
import { chargerPrestation, origine } from "../chargement";

export const metadata: Metadata = { title: "Renouveler — COM'HUGO GESTION WEB" };

export default async function PageRenouveler({ params, searchParams }: { params: Promise<{ id: string }>; searchParams?: Promise<Record<string, string | string[] | undefined>> }) {
  const { prestation: p, fil, modifiable } = await chargerPrestation(params);
  const o = await origine(searchParams, p.siteId, `/prestations/${p.id}`);
  if (!modifiable || !p.periode || p.statut === "resilie" || p.periode.etape === "resilie") redirect(`/prestations/${p.id}`);
  const reglages = await lireReglages(db());
  const proposition = propositionRenouvellement(p.periode, reglages.delaiDevisJours);
  return (
    <div className="mx-auto max-w-4xl">
      <TitrePage titre="Renouveler pour un an" fil={fil}>
        Nouvelle période dupliquée de la précédente (échéance du {formaterDate(p.periode.echeance)}) : vérifiez les dates et le tarif.
        La période précédente passera à « Renouvellement confirmé ».
      </TitrePage>
      <Carte>
        <FormulairePeriode
          action={actionRenouveler.bind(null, p.id)}
          initial={{
            debut: proposition.debut,
            echeance: proposition.echeance,
            limite_devis: proposition.limiteDevis,
            ht: montantSaisie(proposition.ht),
            tva: tauxSaisie(proposition.taux),
          }}
          annuler={o.annuler}
          retour={o.retour}
          bouton="Enregistrer le renouvellement"
          defauts={{ delaiDevis: reglages.delaiDevisJours, tva: tauxSaisie(reglages.tvaDefaut) }}
        />
      </Carte>
    </div>
  );
}
