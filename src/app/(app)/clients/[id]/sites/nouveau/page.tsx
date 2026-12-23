import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { FormulaireSite } from "@/components/fiches/formulaire-site";
import { Carte, TitrePage } from "@/components/page";
import { exigerSession } from "@/lib/auth/requete";
import { db } from "@/lib/db";
import { lireClient } from "@/lib/metier/clients";
import { listerContactsClient } from "@/lib/metier/contacts";
import { actionCreerSite } from "../../../actions";
import { listerSitesClient } from "@/lib/metier/sites";
import { optionsContacts } from "../options-contacts";
import { optionsReseaux } from "../options-reseaux";

export const metadata: Metadata = { title: "Nouveau site — COM'HUGO GESTION WEB" };

export default async function PageNouveauSite({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await exigerSession();
  const { id } = await params;
  const client = await lireClient(db(), id);
  if (!client) notFound();
  if (client.archiveLe) redirect(`/clients/${id}`);
  const [listeContacts, sites, { reseau }] = await Promise.all([listerContactsClient(db(), id), listerSitesClient(db(), id), searchParams]);
  const contacts = optionsContacts(listeContacts);
  const reseaux = optionsReseaux(sites);
  // « Ajouter un site au réseau » (fiche du site principal) : réseau, type et contact déjà choisis.
  const principal = sites.find((s) => s.id === reseau && reseaux.some((r) => r.valeur === s.id)) ?? null;
  const contactPrincipal = contacts.some((c) => c.valeur === principal?.contact_principal) ? principal!.contact_principal! : contacts.length === 1 ? contacts[0].valeur : "";
  return (
    <div className="mx-auto max-w-4xl">
      <TitrePage titre={principal ? `Nouveau site dans le réseau de ${principal.nom}` : "Nouveau site"} fil={[{ href: "/clients", libelle: "Clients" }, { href: `/clients/${id}`, libelle: client.nom }]} />
      <Carte>
        <FormulaireSite
          action={actionCreerSite.bind(null, id)}
          initial={{ contact_principal: contactPrincipal, reseau: principal?.id ?? "", type_site: principal?.type_site ?? "" }}
          annuler={principal ? `/sites/${principal.id}#reseau` : `/clients/${id}#sites`}
          bouton="Ajouter le site"
          contacts={contacts}
          reseaux={reseaux}
        />
      </Carte>
    </div>
  );
}
