import type { Metadata } from "next";
import Link from "next/link";
import { FormulaireEmail } from "@/components/fiches/formulaire-emails";
import { Carte, TitrePage } from "@/components/page";
import { exigerSession } from "@/lib/auth/requete";
import { db } from "@/lib/db";
import { lireClient, listerClients } from "@/lib/metier/clients";
import { adressesClient, appliquerModele, listerModeles } from "@/lib/metier/emails";
import { lireProspect, nomContact } from "@/lib/metier/prospects";
import { estUuid } from "@/lib/metier/validation";
import { actionCreerBrouillon } from "../actions";

export const metadata: Metadata = { title: "Écrire un e-mail — COM'HUGO GESTION WEB" };

type Proprietes = { searchParams: Promise<Record<string, string | string[] | undefined>> };
const premier = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

export default async function PageNouvelEmail({ searchParams }: Proprietes) {
  await exigerSession();
  const parametres = await searchParams;
  const clientId = premier(parametres.client);
  const client = estUuid(clientId) ? await lireClient(db(), clientId) : null;
  const prospectId = premier(parametres.prospect);
  const prospect = !client && estUuid(prospectId) ? await lireProspect(db(), prospectId) : null;
  const modeleId = premier(parametres.modele);
  const [adressesClientes, modeles, clients, texte] = await Promise.all([
    client ? adressesClient(db(), client.id) : Promise.resolve([]),
    listerModeles(db()).then((liste) => liste.filter((m) => m.format === "texte")),
    client || prospect ? Promise.resolve([]) : listerClients(db()),
    estUuid(modeleId) ? appliquerModele(db(), modeleId, client?.id ?? null, prospect?.id ?? null) : Promise.resolve(null),
  ]);
  const adresses = prospect?.email ? [{ email: prospect.email, nom: nomContact(prospect) || prospect.entreprise }] : adressesClientes;
  const retour = client ? `/clients/${client.id}#emails` : prospect ? `/prospection/${prospect.id}` : "/emails";
  const lienModele = (id: string) =>
    `/emails/nouveau?${new URLSearchParams({ ...(client && { client: client.id }), ...(prospect && { prospect: prospect.id }), modele: id })}`;

  return (
    <div className="space-y-6">
      <TitrePage
        titre="Écrire un e-mail"
        fil={
          client
            ? [{ href: "/clients", libelle: "Clients" }, { href: `/clients/${client.id}`, libelle: client.nom }]
            : prospect
              ? [{ href: "/prospection", libelle: "Prospection" }, { href: `/prospection/${prospect.id}`, libelle: prospect.entreprise }]
              : [{ href: "/emails", libelle: "E-mails" }]
        }
      >
        {client ? <>Pour <strong className="font-semibold text-encre">{client.nom}</strong>. </> : null}
        {prospect ? <>E-mail de prospection pour <strong className="font-semibold text-encre">{prospect.entreprise}</strong> : la phrase « STOP » (droit d&apos;opposition) est ajoutée automatiquement. </> : null}
        Écrivez votre message, puis vérifiez l&apos;aperçu avant de l&apos;envoyer.
      </TitrePage>

      {modeles.length > 0 && (
        <p className="flex flex-wrap items-center gap-2 text-sm text-encre-70">
          Partir d&apos;un modèle :
          {modeles.map((m) => (
            <Link key={m.id} href={lienModele(m.id)}
              className={`rounded-full border px-3 py-1 font-medium transition ${m.id === modeleId ? "border-encre bg-encre text-white" : "border-filet hover:border-encre/40"}`}>
              {m.nom}
            </Link>
          ))}
        </p>
      )}

      <Carte>
        <FormulaireEmail
          key={modeleId || "vide"}
          action={actionCreerBrouillon}
          annuler={retour}
          clientFixe={client?.id ?? (prospect ? "" : undefined)}
          prospect={prospect?.id}
          clients={clients.filter((c) => !c.archiveLe).map((c) => ({ valeur: c.id, libelle: c.nom }))}
          adresses={adresses}
          initial={{ client: client?.id ?? "", destinataire: adresses[0]?.email ?? "", objet: texte?.objet ?? "", message: texte?.message ?? "" }}
        />
      </Carte>
    </div>
  );
}
