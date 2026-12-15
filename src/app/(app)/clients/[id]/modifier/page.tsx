import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { FormulaireClient } from "@/components/fiches/formulaire-client";
import { Carte, TitrePage } from "@/components/page";
import { exigerSession } from "@/lib/auth/requete";
import { db } from "@/lib/db";
import { lireClient } from "@/lib/metier/clients";
import { actionModifierClient } from "../../actions";

export const metadata: Metadata = { title: "Modifier le client — COM'HUGO GESTION WEB" };

export default async function PageModifierClient({ params }: { params: Promise<{ id: string }> }) {
  await exigerSession();
  const { id } = await params;
  const client = await lireClient(db(), id);
  if (!client) notFound();
  if (client.archiveLe) redirect(`/clients/${id}`);
  return (
    <div className="mx-auto max-w-4xl">
      <TitrePage titre="Modifier le client" fil={[{ href: "/clients", libelle: "Clients" }, { href: `/clients/${id}`, libelle: client.nom }]} />
      <Carte>
        <FormulaireClient
          action={actionModifierClient.bind(null, id)}
          initial={{ nom: client.nom, statut: client.statut, notes: client.notes ?? "" }}
          annuler={`/clients/${id}`}
          bouton="Enregistrer"
        />
      </Carte>
    </div>
  );
}
