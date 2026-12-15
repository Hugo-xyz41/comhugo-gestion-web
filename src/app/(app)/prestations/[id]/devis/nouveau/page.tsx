import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { FormulaireDevis } from "@/components/fiches/formulaire-prestation";
import { Carte, TitrePage } from "@/components/page";
import { db } from "@/lib/db";
import { montantSaisie } from "@/lib/metier/montants";
import { lirePeriode } from "@/lib/metier/prestations";
import { formaterDate } from "@/lib/metier/validation";
import { actionCreerDevis } from "../../../actions";
import { chargerPrestation, origine } from "../../chargement";

export const metadata: Metadata = { title: "Nouveau devis — COM'HUGO GESTION WEB" };

export default async function PageNouveauDevis({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { prestation: p, fil, modifiable } = await chargerPrestation(params);
  const { periode: periodeId } = await searchParams;
  const o = await origine(searchParams, p.siteId, `/prestations/${p.id}#devis`);
  const periode = typeof periodeId === "string" ? await lirePeriode(db(), periodeId) : p.periode;
  if (!periode || periode.prestationId !== p.id) notFound();
  if (!modifiable) redirect(`/prestations/${p.id}`);
  return (
    <div className="mx-auto max-w-4xl">
      <TitrePage titre="Nouveau devis" fil={fil}>
        Renouvellement de l&apos;échéance du {formaterDate(periode.echeance)} — à faire signer avant le {formaterDate(periode.limiteDevis)}.
      </TitrePage>
      <Carte>
        <FormulaireDevis
          action={actionCreerDevis.bind(null, p.id, periode.id)}
          initial={{ ht: montantSaisie(periode.ht) }}
          annuler={o.annuler}
          retour={o.retour}
          bouton="Enregistrer le devis"
          pieceActuelle={null}
        />
      </Carte>
    </div>
  );
}
