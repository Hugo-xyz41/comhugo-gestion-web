import type { Metadata } from "next";
import { FormulaireProspect } from "@/components/fiches/formulaire-prospection";
import { Carte, TitrePage } from "@/components/page";
import { exigerSession } from "@/lib/auth/requete";
import { aujourdhuiParis } from "@/lib/metier/dates";
import { actionCreerProspect } from "../actions";

export const metadata: Metadata = { title: "Nouveau prospect — COM'HUGO GESTION WEB" };

export default async function PageNouveauProspect() {
  await exigerSession();
  return (
    <div className="space-y-6">
      <TitrePage titre="Nouveau prospect" fil={[{ href: "/prospection", libelle: "Prospection" }]}>
        Doublons refusés : même entreprise, même e-mail ou même site qu&apos;un prospect ou un client existant, et adresses de la liste d&apos;opposition.
      </TitrePage>
      <Carte>
        <FormulaireProspect action={actionCreerProspect} annuler="/prospection" bouton="Enregistrer le prospect"
          initial={{ statut: "a_contacter", base_legale: "interet_legitime", collecte: aujourdhuiParis() }} />
      </Carte>
    </div>
  );
}
