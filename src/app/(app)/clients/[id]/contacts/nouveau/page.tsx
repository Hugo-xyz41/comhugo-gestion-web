import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { FormulaireContact } from "@/components/fiches/formulaire-contact";
import { Carte, TitrePage } from "@/components/page";
import { exigerSession } from "@/lib/auth/requete";
import { db } from "@/lib/db";
import { lireClient } from "@/lib/metier/clients";
import { actionCreerContact } from "../../../actions";

export const metadata: Metadata = { title: "Nouveau contact — COM'HUGO GESTION WEB" };

export default async function PageNouveauContact({ params }: { params: Promise<{ id: string }> }) {
  await exigerSession();
  const { id } = await params;
  const client = await lireClient(db(), id);
  if (!client) notFound();
  if (client.archiveLe) redirect(`/clients/${id}`);
  return (
    <div className="mx-auto max-w-4xl">
      <TitrePage titre="Nouveau contact" fil={[{ href: "/clients", libelle: "Clients" }, { href: `/clients/${id}`, libelle: client.nom }]} />
      <Carte>
        <FormulaireContact action={actionCreerContact.bind(null, id)} initial={{}} annuler={`/clients/${id}#contacts`} bouton="Ajouter le contact" />
      </Carte>
    </div>
  );
}
