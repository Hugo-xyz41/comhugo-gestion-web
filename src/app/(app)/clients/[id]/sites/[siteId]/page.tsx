import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { FormulaireSite } from "@/components/fiches/formulaire-site";
import { Carte, TitrePage } from "@/components/page";
import { exigerSession } from "@/lib/auth/requete";
import { db } from "@/lib/db";
import { lireClient } from "@/lib/metier/clients";
import { listerContactsClient } from "@/lib/metier/contacts";
import { lireSite, listerSitesClient } from "@/lib/metier/sites";
import { actionModifierSite } from "../../../actions";
import { optionsContacts } from "../options-contacts";
import { optionsReseaux } from "../options-reseaux";

export const metadata: Metadata = { title: "Modifier le site — COM'HUGO GESTION WEB" };

export default async function PageModifierSite({ params }: { params: Promise<{ id: string; siteId: string }> }) {
  await exigerSession();
  const { id, siteId } = await params;
  const [client, site] = await Promise.all([lireClient(db(), id), lireSite(db(), siteId)]);
  if (!client || !site || site.clientId !== id) notFound();
  if (client.archiveLe || site.archiveLe) redirect(`/clients/${id}#sites`);
  const contacts = optionsContacts(await listerContactsClient(db(), id), site.contact_principal);
  const sites = await listerSitesClient(db(), id);
  const principal = sites.some((s) => s.reseau === siteId);
  return (
    <div className="mx-auto max-w-4xl">
      <TitrePage titre={`Modifier ${site.nom}`} fil={[{ href: "/clients", libelle: "Clients" }, { href: `/clients/${id}`, libelle: client.nom }, { href: `/sites/${siteId}`, libelle: site.nom }]} />
      <Carte>
        <FormulaireSite
          action={actionModifierSite.bind(null, siteId)}
          initial={{
            nom: site.nom,
            url: site.url,
            type_site: site.type_site ?? "",
            contact_principal: site.contact_principal ?? "",
            date_debut: site.date_debut ?? "",
            type_debut: site.type_debut ?? "",
            notes: site.notes ?? "",
            reseau: site.reseau ?? "",
          }}
          annuler={`/sites/${siteId}`}
          bouton="Enregistrer"
          contacts={contacts}
          reseaux={optionsReseaux(sites, siteId)}
          principal={principal}
        />
      </Carte>
    </div>
  );
}
