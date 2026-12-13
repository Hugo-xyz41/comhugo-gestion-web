import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { FormulaireProspect } from "@/components/fiches/formulaire-prospection";
import { Carte, TitrePage } from "@/components/page";
import { exigerSession } from "@/lib/auth/requete";
import { db } from "@/lib/db";
import { lireProspect, prospectNonModifiable } from "@/lib/metier/prospects";
import { actionModifierProspect } from "../../actions";

export const metadata: Metadata = { title: "Modifier un prospect — COM'HUGO GESTION WEB" };

export default async function PageModifierProspect({ params }: { params: Promise<{ id: string }> }) {
  await exigerSession();
  const { id } = await params;
  const p = await lireProspect(db(), id);
  if (!p) notFound();
  if (prospectNonModifiable(p)) redirect(`/prospection/${id}`);
  return (
    <div className="space-y-6">
      <TitrePage titre={`Modifier · ${p.entreprise}`} fil={[{ href: "/prospection", libelle: "Prospection" }, { href: `/prospection/${id}`, libelle: p.entreprise }]} />
      <Carte>
        <FormulaireProspect action={actionModifierProspect.bind(null, id)} annuler={`/prospection/${id}`} bouton="Enregistrer"
          initial={{
            entreprise: p.entreprise, prenom: p.prenom ?? "", nom: p.nom ?? "", fonction: p.fonction ?? "", email: p.email ?? "", telephone: p.telephone ?? "",
            site: p.site ?? "", activite: p.activite ?? "", technologie: p.technologie ?? "", ville: p.ville ?? "", statut: p.statut, provenance: p.provenance,
            collecte: p.collecte, base_legale: p.baseLegale, premier_contact: p.premierContact ?? "", notes: p.notes ?? "",
          }} />
      </Carte>
    </div>
  );
}
