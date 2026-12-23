import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { BoutonArchivage } from "@/components/fiches/commun";
import Link from "next/link";
import { CalendarClock, Globe, History, Mail, Phone, Users, Wrench } from "lucide-react";
import { dateCourte } from "@/components/echeances";
import { delaiCourt, tonEcheance } from "@/lib/metier/tableau";
import { formaterMontant } from "@/lib/metier/montants";
import { EmblemeMaintenance, estNiveauMaintenance } from "@/components/embleme-maintenance";
import { BadgeArchive, BadgeEtat, BadgeReseau, BadgeStatut, BadgeTypeSite, Carte, COULEURS_SITE, Info, LienBouton, RepereHeberge, TitrePage, Vide } from "@/components/page";
import { LogoSite } from "@/components/logo-site";
import { exigerSession } from "@/lib/auth/requete";
import { db } from "@/lib/db";
import { lireClient } from "@/lib/metier/clients";
import { listerEmails } from "@/lib/metier/emails";
import { ListeEmails } from "@/components/liste-emails";
import { listerContactsClient, nomComplet } from "@/lib/metier/contacts";
import { historiqueClient } from "@/lib/metier/historique";
import { TYPES_DEBUT } from "@/lib/metier/libelles";
import { listerPrestationsClient } from "@/lib/metier/prestations";
import { delaiTexte } from "@/lib/metier/renouvellements";
import { listerSitesClient } from "@/lib/metier/sites";
import { formaterDate, formaterHorodatage } from "@/lib/metier/validation";
import { actionArchivageClient, actionArchivageContact, actionArchivageSite } from "../actions";

export const metadata: Metadata = { title: "Fiche client — COM'HUGO GESTION WEB" };

export default async function PageClient({ params }: { params: Promise<{ id: string }> }) {
  await exigerSession();
  const { id } = await params;
  const client = await lireClient(db(), id);
  if (!client) notFound();
  const [contacts, sites, historique, prestations, emails] = await Promise.all([
    listerContactsClient(db(), id),
    listerSitesClient(db(), id),
    historiqueClient(db(), id),
    listerPrestationsClient(db(), id),
    listerEmails(db(), { clientId: id }),
  ]);
  const modifiable = !client.archiveLe;
  const sitesActifs = sites.filter((s) => !s.archiveLe);
  const contactsActifs = contacts.filter((c) => !c.archiveLe);
  const enCours = prestations
    .filter((p) => p.statut === "actif" && !p.archiveLe && p.periode && p.etat && p.etat.code !== "resilie")
    .sort((a, b) => a.periode!.echeance.localeCompare(b.periode!.echeance));
  const totalTtc = enCours.reduce((t, p) => t + (p.periode!.ttc ?? 0), 0);
  const prochaine = enCours[0] ?? null;
  const tonProchaine = prochaine ? tonEcheance(prochaine.etat!) : "neutre";
  const principal = contactsActifs.find((c) => c.email || c.telephone) ?? null;
  const SOMMAIRE = [
    { ancre: "sites", libelle: `Sites et maintenance (${sitesActifs.length})`, Icone: Wrench },
    { ancre: "contacts", libelle: `Contacts (${contactsActifs.length})`, Icone: Users },
    { ancre: "emails", libelle: `E-mails (${emails.length})`, Icone: Mail },
    { ancre: "historique", libelle: "Historique", Icone: History },
  ];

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

      <section className="overflow-hidden rounded-3xl bg-encre text-white shadow-[0_10px_30px_rgb(17_0_32/0.25)]">
        <div className="grid gap-px bg-white/10 sm:grid-cols-2 lg:grid-cols-4">
          <a href="#sites" className="flex items-center gap-4 bg-encre px-5 py-4 transition hover:bg-white/5">
            <Globe aria-hidden="true" className="size-6 text-white/70" />
            <span><span className="block text-3xl font-bold leading-none">{sitesActifs.length}</span>
              <span className="text-[13px] font-semibold text-white/80">site{sitesActifs.length > 1 ? "s" : ""} suivi{sitesActifs.length > 1 ? "s" : ""}</span></span>
          </a>
          <a href="#sites" className="flex items-center gap-4 bg-encre px-5 py-4 transition hover:bg-white/5">
            <Wrench aria-hidden="true" className="size-6 text-white/70" />
            <span><span className="block text-3xl font-bold leading-none">{enCours.length}</span>
              <span className="text-[13px] font-semibold text-white/80">contrat{enCours.length > 1 ? "s" : ""} en cours{totalTtc ? ` · ${formaterMontant(totalTtc)} TTC / an` : ""}</span></span>
          </a>
          {prochaine ? (
            <Link href={`/sites/${prochaine.siteId}#maintenance`}
              className={`flex items-center gap-4 px-5 py-4 transition ${tonProchaine === "rouge" ? "bg-signal hover:bg-signal/90" : tonProchaine === "orange" ? "bg-amber-300 text-encre hover:bg-amber-200" : "bg-encre hover:bg-white/5"}`}>
              <CalendarClock aria-hidden="true" className="size-6 opacity-80" />
              <span><span className="block text-lg font-bold leading-tight">{dateCourte(prochaine.periode!.echeance)}</span>
                <span className="text-[13px] font-semibold opacity-90">Prochaine échéance · {delaiCourt(prochaine.etat!.joursAvantEcheance)}</span></span>
            </Link>
          ) : (
            <div className="flex items-center gap-4 bg-encre px-5 py-4 text-white/75">
              <CalendarClock aria-hidden="true" className="size-6" /><span className="text-sm font-semibold">Aucun contrat en cours</span>
            </div>
          )}
          <div className="flex flex-col justify-center gap-2 bg-encre px-5 py-4">
            {principal ? (
              <>
                <span className="truncate text-[13px] font-semibold text-white/80">{nomComplet(principal)}</span>
                <span className="flex flex-wrap gap-2">
                  {principal.email && (
                    <Link href={`/emails/nouveau?client=${id}`} className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-white px-3 text-sm font-bold text-encre hover:bg-white/90">
                      <Mail aria-hidden="true" className="size-4" />Écrire
                    </Link>
                  )}
                  {principal.telephone && (
                    <a href={`tel:${principal.telephone.replace(/[^0-9+]/g, "")}`} className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-white/15 px-3 text-sm font-bold text-white hover:bg-white/25">
                      <Phone aria-hidden="true" className="size-4" />{principal.telephone}
                    </a>
                  )}
                </span>
              </>
            ) : (
              <span className="text-sm font-semibold text-white/75">Aucun contact joignable</span>
            )}
          </div>
        </div>
      </section>

      <nav aria-label="Aller à une partie de la fiche"
        className="sticky top-2 z-20 flex flex-wrap items-center gap-1.5 rounded-2xl border border-filet bg-surface/95 p-2 shadow-[0_2px_8px_rgb(17_0_32/0.08)] backdrop-blur">
        {SOMMAIRE.map(({ ancre, libelle, Icone }, i) => (
          <a key={ancre} href={`#${ancre}`} className={`inline-flex h-9 items-center gap-1.5 rounded-xl px-3 text-sm font-semibold transition ${i === 0 ? "bg-encre text-white hover:bg-encre/90" : "text-encre-70 hover:bg-fond hover:text-encre"}`}>
            <Icone aria-hidden="true" className="size-4" />{libelle}
          </a>
        ))}
      </nav>

      {client.notes && (
        <Carte titre="Notes">
          <p className="whitespace-pre-line text-[15px] leading-relaxed text-encre-70">{client.notes}</p>
        </Carte>
      )}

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
              <li key={s.id} className={`rounded-2xl border border-filet border-l-[6px] bg-surface p-4 shadow-[0_1px_3px_rgb(17_0_32/0.08)] ${COULEURS_SITE[s.type_site ?? "inconnu"].barre} ${s.archiveLe ? "opacity-60" : ""}`}>
               <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="flex min-w-0 items-start gap-4">
                <Link href={`/sites/${s.id}`} tabIndex={-1} aria-hidden="true"><LogoSite site={s} taille={60} /></Link>
                <div className="min-w-0 space-y-1">
                  <p className="flex flex-wrap items-center gap-2">
                    <Link href={`/sites/${s.id}`} className={`text-[18px] font-bold tracking-tight hover:underline ${s.archiveLe ? "text-encre-45" : ""}`}>{s.nom}</Link>
                    <BadgeTypeSite type={s.type_site} />
                    <BadgeReseau reseauNom={s.reseauNom} nbRattaches={s.nbRattaches} />
                    {s.heberge && <RepereHeberge />}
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
                </div>
                {modifiable && (
                  <div className="flex flex-wrap items-start gap-2">
                    <LienBouton href={`/sites/${s.id}`}>Fiche du site</LienBouton>
                    {!s.archiveLe && (
                      <LienBouton href={`/clients/${id}/sites/${s.id}`} variante="discret">
                        Modifier
                      </LienBouton>
                    )}
                    <BoutonArchivage action={actionArchivageSite.bind(null, s.id, !s.archiveLe)} archive={Boolean(s.archiveLe)} />
                  </div>
                )}
               </div>
                {s.reseau && (
                  <p className="mt-3 rounded-xl bg-fond px-3 py-2 text-sm text-encre-70">
                    Maintenance commune au réseau : elle est suivie sur <Link href={`/sites/${s.reseau}#maintenance`} className="font-semibold text-encre underline underline-offset-4">{s.reseauNom}</Link>.
                  </p>
                )}
                <PrestationsSite prestations={prestations.filter((p) => p.siteId === s.id)}
                  ajout={modifiable && !s.archiveLe && !s.reseau ? `/prestations/nouvelle?site=${s.id}` : null} />
              </li>
            ))}
          </ul>
        )}
      </Carte>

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
              <li key={c.id} className={`rounded-2xl border border-filet p-4 shadow-[0_1px_3px_rgb(17_0_32/0.08)] ${c.archiveLe ? "bg-fond/50 opacity-70" : "bg-surface"}`}>
                <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-3">
                    <span aria-hidden="true" className="inline-flex size-11 shrink-0 items-center justify-center rounded-full bg-encre text-[15px] font-bold text-white">
                      {(c.prenom?.charAt(0) ?? "") + (c.nom?.charAt(0) ?? "") || "?"}
                    </span>
                    <div className="min-w-0">
                      <p className={`text-[16px] font-bold ${c.archiveLe ? "text-encre-45" : ""}`}>{nomComplet(c)}</p>
                      {c.fonction && <p className="text-sm text-encre-70">{c.fonction}</p>}
                    </div>
                  </div>
                  {c.archiveLe && <BadgeArchive />}
                </div>
                {!c.archiveLe && (c.email || c.telephone) && (
                  <div className="mb-3 flex flex-wrap gap-2">
                    {c.email && (
                      <a href={`mailto:${c.email}`} className="inline-flex h-9 min-w-0 items-center gap-1.5 rounded-lg bg-encre px-3 text-sm font-semibold text-white hover:bg-encre/90">
                        <Mail aria-hidden="true" className="size-4 shrink-0" /><span className="truncate">{c.email}</span>
                      </a>
                    )}
                    {c.telephone && (
                      <a href={`tel:${c.telephone.replace(/[^0-9+]/g, "")}`} className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-filet bg-surface px-3 text-sm font-semibold hover:border-encre/40">
                        <Phone aria-hidden="true" className="size-4" />{c.telephone}
                      </a>
                    )}
                  </div>
                )}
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
        id="emails"
        titre={`E-mails (${emails.length})`}
        actions={<LienBouton href={`/emails/nouveau?client=${id}`} variante="discret">Écrire un e-mail</LienBouton>}
      >
        <ListeEmails emails={emails} avecClient={false} vide="Aucun e-mail envoyé à ce client depuis l'application." />
      </Carte>

      <Carte titre="Historique" id="historique">
        {historique.length === 0 ? (
          <Vide>Aucune opération enregistrée.</Vide>
        ) : (
          <>
            <LignesHistorique lignes={historique.slice(0, 8)} />
            {historique.length > 8 && (
              <details className="group mt-3">
                <summary className="cursor-pointer text-sm font-semibold underline decoration-signal underline-offset-4">
                  <span className="group-open:hidden">Voir les {historique.length - 8} opérations plus anciennes</span>
                  <span className="hidden group-open:inline">Masquer les opérations plus anciennes</span>
                </summary>
                <div className="mt-3"><LignesHistorique lignes={historique.slice(8)} /></div>
              </details>
            )}
          </>
        )}
      </Carte>
    </div>
  );
}

function PrestationsSite({ prestations, ajout }: { prestations: Awaited<ReturnType<typeof listerPrestationsClient>>; ajout: string | null }) {
  if (prestations.length === 0 && !ajout) return null;
  return (
    <div className="mt-4 rounded-2xl bg-encre p-3 text-white shadow-[0_4px_14px_rgb(17_0_32/0.25)] sm:p-4">
      <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
        <p className="flex items-center gap-2 text-[13px] font-bold uppercase tracking-wide">
          <span aria-hidden="true" className="h-4 w-1 rounded-full bg-signal" />Maintenance et prestations
        </p>
        {ajout && (
          <Link href={ajout} className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-white px-3 text-sm font-semibold text-encre hover:bg-white/90">
            + Ajouter
          </Link>
        )}
      </div>
      {prestations.length === 0 ? (
        <p className="text-sm text-white/75">Aucune prestation sur ce site.</p>
      ) : (
        <ul className="space-y-1.5">
          {prestations.map((p) => (
            <li key={p.id}>
              <Link href={`/prestations/${p.id}`}
                className={`flex flex-wrap items-center justify-between gap-x-4 gap-y-1 rounded-xl bg-white/[0.07] px-3 py-2 text-sm ring-1 ring-white/10 transition hover:bg-white/15 ${p.statut !== "actif" || p.archiveLe ? "opacity-60" : ""}`}>
                <span className="flex flex-wrap items-center gap-2.5">
                  {estNiveauMaintenance(p.formuleNiveau) && <EmblemeMaintenance niveau={p.formuleNiveau} taille={40} />}
                  <span className="font-semibold">{p.libelle}</span>
                  {p.formuleNom && <span className="text-white/75">{p.formuleNom}</span>}
                  {p.etat && <BadgeEtat etat={p.etat} sombre />}
                  {p.archiveLe && <span className="rounded-full border border-dashed border-white/40 px-2 py-0.5 text-xs text-white/80">Archivée</span>}
                </span>
                {p.periode && p.etat && (
                  <span className="flex flex-wrap items-center gap-2 font-medium text-white/90">
                    {p.etat.alerte && !p.etat.regle && <span className="rounded-md bg-signal px-2 py-0.5 text-xs font-semibold text-white">⚠ {p.etat.alerte}</span>}
                    {p.periode.ttc ? `${formaterMontant(p.periode.ttc)} TTC · ` : ""}Échéance le {formaterDate(p.periode.echeance)}
                    {!p.etat.regle && <span className="text-white/70">({delaiTexte(p.etat.joursAvantEcheance)})</span>}
                  </span>
                )}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function LignesHistorique({ lignes }: { lignes: Awaited<ReturnType<typeof historiqueClient>> }) {
  return (
    <ol className="divide-y divide-filet text-sm">
      {lignes.map((e) => (
        <li key={e.id} className="grid gap-x-4 py-2 sm:grid-cols-[11rem_1fr]">
          <span className="font-medium text-encre-70">{formaterHorodatage(e.quand)}</span>
          <span>{e.texte}</span>
        </li>
      ))}
    </ol>
  );
}
