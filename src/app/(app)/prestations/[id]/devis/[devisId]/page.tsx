import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { FormulaireDevis } from "@/components/fiches/formulaire-prestation";
import { Carte, TitrePage } from "@/components/page";
import { db } from "@/lib/db";
import { lireDevis } from "@/lib/metier/devis";
import { montantSaisie } from "@/lib/metier/montants";
import { lirePeriode } from "@/lib/metier/prestations";
import { actionModifierDevis } from "../../../actions";
import { chargerPrestation, origine } from "../../chargement";

export const metadata: Metadata = { title: "Devis — COM'HUGO GESTION WEB" };

export default async function PageDevis({ params, searchParams }: { params: Promise<{ id: string; devisId: string }>; searchParams?: Promise<Record<string, string | string[] | undefined>> }) {
  const { prestation: p, fil, modifiable } = await chargerPrestation(params);
  const o = await origine(searchParams, p.siteId, `/prestations/${p.id}#devis`);
  const { devisId } = await params;
  const devis = await lireDevis(db(), devisId);
  const periode = devis && (await lirePeriode(db(), devis.periodeId));
  if (!devis || periode?.prestationId !== p.id) notFound();
  if (!modifiable) redirect(`/prestations/${p.id}#devis`);
  return (
    <div className="mx-auto max-w-4xl">
      <TitrePage titre={`Devis ${devis.numero}`} fil={fil}>
        Enregistrez ici la signature du client (date et, si vous l&apos;avez, le PDF signé).
      </TitrePage>
      <Carte>
        <FormulaireDevis
          action={actionModifierDevis.bind(null, p.id, devis.id)}
          initial={{
            numero: devis.numero,
            ht: montantSaisie(devis.ht),
            envoye_le: devis.envoyeLe ?? "",
            signe_le: devis.signeLe ?? "",
            notes: devis.notes ?? "",
          }}
          annuler={o.annuler}
          retour={o.retour}
          bouton="Enregistrer"
          pieceActuelle={devis.pieceNom}
        />
      </Carte>
    </div>
  );
}
