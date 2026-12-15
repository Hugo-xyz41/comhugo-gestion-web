import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { FormulairePrestation } from "@/components/fiches/formulaire-prestation";
import { Carte, TitrePage } from "@/components/page";
import { db } from "@/lib/db";
import { listerFormules } from "@/lib/metier/formules";
import { actionModifierPrestation } from "../../actions";
import { optionsFormules } from "../../options";
import { chargerPrestation, origine } from "../chargement";

export const metadata: Metadata = { title: "Modifier la prestation — COM'HUGO GESTION WEB" };

export default async function PageModifierPrestation({ params, searchParams }: { params: Promise<{ id: string }>; searchParams?: Promise<Record<string, string | string[] | undefined>> }) {
  const { prestation: p, fil, modifiable } = await chargerPrestation(params);
  const o = await origine(searchParams, p.siteId, `/prestations/${p.id}`);
  if (!modifiable) redirect(`/prestations/${p.id}`);
  const formules = optionsFormules(await listerFormules(db()), p.siteType, p.formuleId);
  return (
    <div className="mx-auto max-w-4xl">
      <TitrePage titre="Modifier la prestation" fil={fil} />
      <Carte>
        <FormulairePrestation
          action={actionModifierPrestation.bind(null, p.id)}
          initial={{
            type: p.type,
            intitule: p.intitule ?? "",
            formule: p.formuleId ?? "",
            description: p.description ?? "",
            debut_contrat: p.debutContrat ?? "",
            statut: p.statut,
            notes: p.notes ?? "",
          }}
          annuler={o.annuler}
          retour={o.retour}
          bouton="Enregistrer"
          formules={formules}
          creation={false}
        />
      </Carte>
    </div>
  );
}
