import type { Metadata } from "next";
import { FormulaireClient } from "@/components/fiches/formulaire-client";
import { Carte, TitrePage } from "@/components/page";
import { exigerSession } from "@/lib/auth/requete";
import { actionCreerClient } from "../actions";

export const metadata: Metadata = { title: "Nouveau client — COM'HUGO GESTION WEB" };

export default async function PageNouveauClient() {
  await exigerSession();
  return (
    <div className="mx-auto max-w-4xl">
      <TitrePage titre="Nouveau client" fil={[{ href: "/clients", libelle: "Clients" }]}>
        Les contacts et les sites s&apos;ajoutent ensuite depuis la fiche du client.
      </TitrePage>
      <Carte>
        <FormulaireClient action={actionCreerClient} initial={{ statut: "actif" }} annuler="/clients" bouton="Créer le client" />
      </Carte>
    </div>
  );
}
