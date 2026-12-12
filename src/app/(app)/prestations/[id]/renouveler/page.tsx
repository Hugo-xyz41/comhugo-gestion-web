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
import { chargerPrestation } from "../chargement";

export const metadata: Metadata = { title: "Renouveler — COM'HUGO GESTION WEB" };

export default async function PageRenouveler({ params }: { params: Promise<{ id: string }> }) {
  const { prestation: p, fil, modifiable } = await chargerPrestation(params);
  if (!modifiable || !p.periode || p.statut === "resilie" || p.periode.etape === "resilie") redirect(`/prestations/${p.id}`);
  const reglages = await lireReglages(db());
  const proposition = propositionRenouvellement(p.periode, reglages.delaiDevisJours);
  return (
    <div className="max-w-3xl">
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
          annuler={`/prestations/${p.id}`}
          bouton="Enregistrer le renouvellement"
          defauts={{ delaiDevis: reglages.delaiDevisJours, tva: tauxSaisie(reglages.tvaDefaut) }}
        />
      </Carte>
    </div>
  );
}
