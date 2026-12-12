import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { BoutonArchivage } from "@/components/fiches/commun";
import { BadgeArchive, BadgeStatut, BadgeTypeSite, Carte, COULEURS_SITE, Info, LienBouton, TitrePage, Vide } from "@/components/page";
import { exigerSession } from "@/lib/auth/requete";
import { db } from "@/lib/db";
import { lireClient } from "@/lib/metier/clients";
import { listerContactsClient, nomComplet } from "@/lib/metier/contacts";
import { historiqueClient } from "@/lib/metier/historique";
import { TYPES_DEBUT } from "@/lib/metier/libelles";
import { listerSitesClient } from "@/lib/metier/sites";
import { formaterDate, formaterHorodatage } from "@/lib/metier/validation";
import { actionArchivageClient, actionArchivageContact, actionArchivageSite } from "../actions";

export const metadata: Metadata = { title: "Fiche client — COM'HUGO GESTION WEB" };

export default async function PageClient({ params }: { params: Promise<{ id: string }> }) {
  await exigerSession();
  const { id } = await params;
  const client = await lireClient(db(), id);
  if (!client) notFound();
  const [contacts, sites, historique] = await Promise.all([
    listerContactsClient(db(), id),
    listerSitesClient(db(), id),
    historiqueClient(db(), id),
  ]);
  const modifiable = !client.archiveLe;

  return (
    <div className="space-y-6">
      <TitrePage
        titre={client.nom}
        fil={[{ href: "/clients", libelle: "Clients" }]}
        actions={
          <>
            {modifiable && (
              <LienBouton href={`/clients/${id}/modifier`} variante="discret">
                Modifier
              </LienBouton>
            )}
            <BoutonArchivage action={actionArchivageClient.bind(null, id, !client.archiveLe)} archive={Boolean(client.archiveLe)} />
          </>
        }
      >
        <span className="flex flex-wrap items-center gap-2">
          <BadgeStatut statut={client.statut} />
          {client.archiveLe && <BadgeArchive texte={`Archivé le ${formaterHorodatage(client.archiveLe)}`} />}
          <span className="text-sm text-encre-45">Fiche créée le {formaterHorodatage(client.creeLe)}</span>
        </span>
      </TitrePage>

      {client.notes && (
        <Carte titre="Notes">
          <p className="whitespace-pre-line text-[15px] leading-relaxed text-encre-70">{client.notes}</p>
        </Carte>
      )}

      <Carte
        id="contacts"
        titre={`Contacts (${contacts.filter((c) => !c.archiveLe).length})`}
        actions={modifiable && <LienBouton href={`/clients/${id}/contacts/nouveau`} variante="discret">Ajouter un contact</LienBouton>}
      >
        {contacts.length === 0 ? (
          <Vide>Aucun contact.</Vide>
        ) : (
          <ul className="grid gap-3 md:grid-cols-2">
            {contacts.map((c) => (
              <li key={c.id} className={`rounded-xl border border-filet p-4 ${c.archiveLe ? "bg-fond/50" : ""}`}>
                <div className="mb-2 flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className={`font-semibold ${c.archiveLe ? "text-encre-45" : ""}`}>{nomComplet(c)}</p>
                    {c.fonction && <p className="text-sm text-encre-45">{c.fonction}</p>}
                  </div>
                  {c.archiveLe && <BadgeArchive />}
                </div>
                <dl className="grid grid-cols-[6.5rem_1fr] gap-x-3 gap-y-1 text-sm">
                  <Info libelle="E-mail">{c.email && <a href={`mailto:${c.email}`} className="underline decoration-filet underline-offset-4 hover:decoration-encre">{c.email}</a>}</Info>
                  <Info libelle="E-mail 2">{c.email_secondaire && <a href={`mailto:${c.email_secondaire}`} className="underline decoration-filet underline-offset-4 hover:decoration-encre">{c.email_secondaire}</a>}</Info>
                  <Info libelle="Téléphone">{c.telephone && <a href={`tel:${c.telephone.replace(/[^0-9+]/g, "")}`} className="hover:underline">{c.telephone}</a>}</Info>
                  <Info libelle="Adresse">
                    {[c.adresse, [c.code_postal, c.ville].filter(Boolean).join(" "), c.pays].filter(Boolean).join(", ")}
                  </Info>
                </dl>
                {c.notes && <p className="mt-2 whitespace-pre-line text-sm text-encre-70">{c.notes}</p>}
                {modifiable && (
                  <div className="mt-3 flex flex-wrap items-start justify-end gap-2 border-t border-filet pt-3">
                    {!c.archiveLe && (
                      <LienBouton href={`/clients/${id}/contacts/${c.id}`} variante="discret">
                        Modifier
                      </LienBouton>
                    )}
                    <BoutonArchivage action={actionArchivageContact.bind(null, c.id, !c.archiveLe)} archive={Boolean(c.archiveLe)} />
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </Carte>

      <Carte
        id="sites"
        titre={`Sites (${sites.filter((s) => !s.archiveLe).length})`}
        actions={modifiable && <LienBouton href={`/clients/${id}/sites/nouveau`} variante="discret">Ajouter un site</LienBouton>}
      >
        {sites.length === 0 ? (
          <Vide>Aucun site.</Vide>
        ) : (
          <ul className="space-y-3">
            {sites.map((s) => (
              <li key={s.id} className={`flex flex-wrap items-start justify-between gap-4 rounded-xl border border-filet border-l-4 p-4 ${COULEURS_SITE[s.type_site ?? "inconnu"].barre} ${s.archiveLe ? "opacity-60" : COULEURS_SITE[s.type_site ?? "inconnu"].fond}`}>
                <div className="min-w-0 space-y-1">
                  <p className="flex flex-wrap items-center gap-2">
                    <span className={`font-semibold ${s.archiveLe ? "text-encre-45" : ""}`}>{s.nom}</span>
                    <BadgeTypeSite type={s.type_site} />
                    {s.archiveLe && <BadgeArchive />}
                  </p>
                  <a href={s.url} target="_blank" rel="noopener noreferrer" className="block break-all text-sm text-encre-70 underline decoration-filet underline-offset-4 hover:decoration-signal">
                    {s.url}
                  </a>
                  <p className="text-sm text-encre-45">
                    {[
                      s.contactNom && `Contact : ${s.contactNom}${s.contactArchive ? " (archivé)" : ""}`,
                      s.type_debut && `${TYPES_DEBUT[s.type_debut]}${s.date_debut ? ` le ${formaterDate(s.date_debut)}` : ""}`,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                  {s.notes && <p className="whitespace-pre-line text-sm text-encre-70">{s.notes}</p>}
                </div>
                {modifiable && (
                  <div className="flex flex-wrap items-start gap-2">
                    {!s.archiveLe && (
                      <LienBouton href={`/clients/${id}/sites/${s.id}`} variante="discret">
                        Modifier
                      </LienBouton>
                    )}
                    <BoutonArchivage action={actionArchivageSite.bind(null, s.id, !s.archiveLe)} archive={Boolean(s.archiveLe)} />
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </Carte>

      <Carte titre="Historique">
        {historique.length === 0 ? (
          <Vide>Aucune opération enregistrée.</Vide>
        ) : (
          <ol className="space-y-2 text-sm">
            {historique.map((e) => (
              <li key={e.id} className="grid gap-x-4 sm:grid-cols-[11rem_1fr]">
                <span className="text-encre-45">{formaterHorodatage(e.quand)}</span>
                <span>{e.texte}</span>
              </li>
            ))}
          </ol>
        )}
      </Carte>
    </div>
  );
}
