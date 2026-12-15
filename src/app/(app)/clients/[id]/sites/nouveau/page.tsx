import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { FormulaireSite } from "@/components/fiches/formulaire-site";
import { Carte, TitrePage } from "@/components/page";
import { exigerSession } from "@/lib/auth/requete";
import { db } from "@/lib/db";
import { lireClient } from "@/lib/metier/clients";
import { listerContactsClient } from "@/lib/metier/contacts";
import { actionCreerSite } from "../../../actions";
import { optionsContacts } from "../options-contacts";

export const metadata: Metadata = { title: "Nouveau site — COM'HUGO GESTION WEB" };

export default async function PageNouveauSite({ params }: { params: Promise<{ id: string }> }) {
  await exigerSession();
  const { id } = await params;
  const client = await lireClient(db(), id);
  if (!client) notFound();
  if (client.archiveLe) redirect(`/clients/${id}`);
  const contacts = optionsContacts(await listerContactsClient(db(), id));
  return (
    <div className="mx-auto max-w-4xl">
      <TitrePage titre="Nouveau site" fil={[{ href: "/clients", libelle: "Clients" }, { href: `/clients/${id}`, libelle: client.nom }]} />
      <Carte>
        <FormulaireSite
          action={actionCreerSite.bind(null, id)}
          initial={{ contact_principal: contacts.length === 1 ? contacts[0].valeur : "" }}
          annuler={`/clients/${id}#sites`}
          bouton="Ajouter le site"
          contacts={contacts}
        />
      </Carte>
    </div>
  );
}
