import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { FormulairePeriode } from "@/components/fiches/formulaire-prestation";
import { Carte, TitrePage } from "@/components/page";
import { db } from "@/lib/db";
import { montantSaisie, tauxSaisie } from "@/lib/metier/montants";
import { lirePeriode } from "@/lib/metier/prestations";
import { lireReglages } from "@/lib/metier/reglages";
import { actionModifierPeriode } from "../../../actions";
import { chargerPrestation } from "../../chargement";

export const metadata: Metadata = { title: "Modifier la période — COM'HUGO GESTION WEB" };

export default async function PageModifierPeriode({ params }: { params: Promise<{ id: string; periodeId: string }> }) {
  const { prestation: p, fil, modifiable } = await chargerPrestation(params);
  const { periodeId } = await params;
  const periode = await lirePeriode(db(), periodeId);
  if (!periode || periode.prestationId !== p.id) notFound();
  if (!modifiable) redirect(`/prestations/${p.id}`);
  const reglages = await lireReglages(db());
  return (
    <div className="max-w-3xl">
      <TitrePage titre="Modifier la période" fil={fil}>
        Si la date limite de signature change, les rappels en attente sont recalculés tout de suite à partir de la nouvelle date.
      </TitrePage>
      <Carte>
        <FormulairePeriode
          action={actionModifierPeriode.bind(null, p.id, periode.id)}
          initial={{
            debut: periode.debut,
            echeance: periode.echeance,
            limite_devis: periode.limiteDevis,
            ht: montantSaisie(periode.ht),
            tva: tauxSaisie(periode.taux),
            notes_periode: periode.notes ?? "",
          }}
          annuler={`/prestations/${p.id}#periodes`}
          bouton="Enregistrer"
          defauts={{ delaiDevis: reglages.delaiDevisJours, tva: tauxSaisie(reglages.tvaDefaut) }}
        />
      </Carte>
    </div>
  );
}
