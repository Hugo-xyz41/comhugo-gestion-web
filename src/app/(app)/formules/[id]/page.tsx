import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { FormulaireFormule } from "@/components/fiches/formulaire-prestation";
import { EmblemeMaintenance, estNiveauMaintenance } from "@/components/embleme-maintenance";
import { Carte, TitrePage } from "@/components/page";
import { exigerSession } from "@/lib/auth/requete";
import { db } from "@/lib/db";
import { lireFormule } from "@/lib/metier/formules";
import { montantSaisie } from "@/lib/metier/montants";
import { formaterHorodatage } from "@/lib/metier/validation";
import { actionModifierFormule } from "../../prestations/actions";

export const metadata: Metadata = { title: "Formule — COM'HUGO GESTION WEB" };

export default async function PageFormule({ params }: { params: Promise<{ id: string }> }) {
  await exigerSession();
  const { id } = await params;
  const f = await lireFormule(db(), id);
  if (!f) notFound();
  return (
    <div className="mx-auto max-w-4xl">
      <TitrePage titre={<span className="flex items-center gap-4">{estNiveauMaintenance(f.niveau) && <EmblemeMaintenance niveau={f.niveau} taille={64} />}{f.nom}</span>} fil={[{ href: "/formules", libelle: "Formules" }]}>
        {f.aCompleter ? "Formule encore vide : saisissez son contenu." : `Dernière modification le ${formaterHorodatage(f.modifieLe)}.`}
      </TitrePage>
      <Carte>
        <FormulaireFormule
          action={actionModifierFormule.bind(null, f.id)}
          initial={{ description: f.description ?? "", prix: montantSaisie(f.prix), inclus: f.inclus ?? "", conditions: f.conditions ?? "", resume: f.resume ?? "" }}
          annuler="/formules"
          bouton="Enregistrer la formule"
        />
      </Carte>
    </div>
  );
}
