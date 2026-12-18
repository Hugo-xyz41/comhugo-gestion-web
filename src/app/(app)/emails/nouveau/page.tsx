import type { Metadata } from "next";
import Link from "next/link";
import { ApercuClientFlottant } from "@/components/apercu-client";
import { FormulaireEmail } from "@/components/fiches/formulaire-emails";
import { BoutonRapport } from "@/components/fiches/formulaire-rapport";
import { Carte, TitrePage } from "@/components/page";
import { exigerSession } from "@/lib/auth/requete";
import { db, lignes } from "@/lib/db";
import { apercuClient, contratsDuClient } from "@/lib/metier/apercu-client";
import { lireClient, listerClients } from "@/lib/metier/clients";
import { aujourdhuiParis } from "@/lib/metier/dates";
import { adressesClient, appliquerModele, contextePeriode, listerModeles } from "@/lib/metier/emails";
import { lireProspect, listerProspects, nomContact } from "@/lib/metier/prospects";
import { lireSite } from "@/lib/metier/sites";
import { delaiTexte } from "@/lib/metier/renouvellements";
import { estUuid, formaterDate } from "@/lib/metier/validation";
import { actionCreerBrouillon, actionPreparerModele } from "../actions";

export const metadata: Metadata = { title: "Écrire un e-mail — COM'HUGO GESTION WEB" };

type Proprietes = { searchParams: Promise<Record<string, string | string[] | undefined>> };
const premier = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
const SELECT = "h-11 min-w-64 rounded-lg border border-filet bg-surface px-3 text-[15px]";
const BOUTON = "inline-flex h-11 items-center rounded-lg bg-encre px-5 text-[15px] font-semibold text-white hover:bg-encre/90";

export default async function PageNouvelEmail({ searchParams }: Proprietes) {
  await exigerSession();
  const parametres = await searchParams;
  const aujourdhui = aujourdhuiParis();
  const clientId = premier(parametres.client);
  const client = estUuid(clientId) ? await lireClient(db(), clientId) : null;
  const prospectId = premier(parametres.prospect);
  const prospect = !client && estUuid(prospectId) ? await lireProspect(db(), prospectId) : null;
  const modeleId = premier(parametres.modele);
  const tous = await listerModeles(db());
  const modele = tous.find((m) => m.id === modeleId) ?? null;
  const html = modele?.format === "html";
  // Contrat d'où vient l'e-mail (bouton « Envoyer un e-mail » de la fiche du site) : seulement s'il est bien à ce client.
  const periodeDemandee = premier(parametres.periode);
  const contexte = client && estUuid(periodeDemandee) ? await contextePeriode(db(), periodeDemandee) : null;
  const periode = contexte && contexte.ligne.client_id === client!.id ? periodeDemandee : null;
  // Site d'où vient l'e-mail (onglet « Envoyer un e-mail au client » de la fiche du site) : seulement s'il est bien à ce client.
  const siteDemande = premier(parametres.site);
  const siteLu = client && estUuid(siteDemande) ? await lireSite(db(), siteDemande) : null;
  const site = siteLu && siteLu.clientId === client!.id ? siteLu : null;
  const prospection = Boolean(modele?.code.startsWith("prospection"));
  const sansDestinataire = !client && !prospect;

  const [adressesClientes, clients, prospects, texte, apercu] = await Promise.all([
    client ? adressesClient(db(), client.id) : Promise.resolve([]),
    sansDestinataire ? listerClients(db()) : Promise.resolve([]),
    sansDestinataire && prospection ? listerProspects(db()) : Promise.resolve([]),
    modele && !html ? appliquerModele(db(), modele.id, client?.id ?? null, prospect?.id ?? null, periode, site?.id ?? null) : Promise.resolve(null),
    client ? apercuClient(db(), client.id, aujourdhui) : Promise.resolve(null),
  ]);
  const clientsActifs = clients.filter((c) => !c.archiveLe);
  const adresses = prospect?.email ? [{ email: prospect.email, nom: nomContact(prospect) || prospect.entreprise }] : adressesClientes;
  const retour = client ? (periode ? `/sites/${await siteDe(periode)}#maintenance` : site ? `/sites/${site.id}` : `/clients/${client.id}#emails`) : prospect ? `/prospection/${prospect.id}` : "/emails";
  const lien = (changements: Record<string, string | null>) => {
    const p = new URLSearchParams({ ...(client && { client: client.id }), ...(prospect && { prospect: prospect.id }), ...(periode && { periode }), ...(site && { site: site.id }), ...(modele && { modele: modele.id }) });
    for (const [k, v] of Object.entries(changements)) if (v) p.set(k, v); else p.delete(k);
    return `/emails/nouveau?${p}`;
  };
  const tousContrats = apercu ? contratsDuClient(apercu) : [];
  // Depuis la fiche d'un site : ses contrats d'abord (les autres seulement s'il n'en a aucun).
  const duSite = site ? tousContrats.filter((c) => c.siteId === site.id) : [];
  const contrats = duSite.length ? duSite : tousContrats;
  const contratChoisi = contrats.find((c) => c.periodeId === periode) ?? null;

  const contenu = (
    <div className="min-w-0 space-y-6">
      {tous.length > 0 && (
        <p className="flex flex-wrap items-center gap-2 text-sm text-encre-70">
          Partir d&apos;un modèle :
          {tous.filter((m) => !prospect || m.format === "texte").map((m) => (
            <Link key={m.id} href={lien({ modele: m.id })}
              className={`rounded-full border px-3 py-1 font-medium transition ${m.id === modeleId ? "border-encre bg-encre text-white" : "border-filet hover:border-encre/40"}`}>
              {m.nom}{m.format === "html" && <span className="ml-1 text-[11px] font-bold opacity-70">HTML</span>}
            </Link>
          ))}
          {modele && <Link href={lien({ modele: null })} className="text-[13px] underline underline-offset-4">sans modèle</Link>}
        </p>
      )}

      {modele && sansDestinataire && (
        <Carte titre={`Pour qui est « ${modele.nom} » ?`}>
          <p className="mb-3 text-sm text-encre-70">Choisissez le destinataire : le modèle sera rempli avec son nom, ses sites et ses dates.</p>
          <div className="flex flex-wrap gap-6">
            <form method="get" action="/emails/nouveau" className="flex flex-wrap items-end gap-2">
              <input type="hidden" name="modele" value={modele.id} />
              <label className="space-y-1.5">
                <span className="block text-[13px] font-semibold">Client</span>
                <select name="client" required className={SELECT} defaultValue="">
                  <option value="" disabled>— Choisir un client —</option>
                  {clientsActifs.map((c) => <option key={c.id} value={c.id}>{c.nom}</option>)}
                </select>
              </label>
              <button type="submit" className={BOUTON}>Continuer</button>
            </form>
            {prospection && !html && (
              <form method="get" action="/emails/nouveau" className="flex flex-wrap items-end gap-2">
                <input type="hidden" name="modele" value={modele.id} />
                <label className="space-y-1.5">
                  <span className="block text-[13px] font-semibold">ou un prospect</span>
                  <select name="prospect" required className={SELECT} defaultValue="">
                    <option value="" disabled>— Choisir un prospect —</option>
                    {prospects.filter((p) => p.statut !== "opposition" && p.email).map((p) => <option key={p.id} value={p.id}>{p.entreprise}</option>)}
                  </select>
                </label>
                <button type="submit" className={BOUTON}>Continuer</button>
              </form>
            )}
          </div>
        </Carte>
      )}

      {modele && html && client && (
        <Carte titre={`Modèle HTML « ${modele.nom} »`}>
          {!contratChoisi ? (
            contrats.length === 0 ? (
              <p className="text-sm text-encre-70">Ce client n&apos;a aucun contrat en cours : un modèle HTML a besoin d&apos;un contrat (site, date de fin…). Choisissez un modèle texte.</p>
            ) : (
              <>
                <p className="mb-3 text-sm text-encre-70">Pour quel contrat ? Le modèle sera rempli avec ce site et ses dates.</p>
                <ul className="grid gap-2 sm:grid-cols-2">
                  {contrats.map((c) => (
                    <li key={c.periodeId}>
                      <Link href={lien({ periode: c.periodeId })} className="block rounded-xl border border-filet p-3 text-sm transition hover:border-encre/40 hover:bg-fond">
                        <span className="block font-semibold">{c.siteNom}</span>
                        <span className="text-encre-70">{c.libelle} · fin le {formaterDate(c.echeance)} ({delaiTexte(c.joursAvantEcheance)})</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </>
            )
          ) : (
            <div className="space-y-3">
              <p className="text-sm">
                Pour <strong>{contratChoisi.siteNom}</strong> · {contratChoisi.libelle} · fin le {formaterDate(contratChoisi.echeance)}.{" "}
                <Link href={lien({ periode: null })} className="text-encre-70 underline underline-offset-4">changer de contrat</Link>
              </p>
              <p className="text-sm text-encre-70">
                Le brouillon est préparé pour le contact principal du site. Vous verrez l&apos;aperçu exact, pourrez changer le destinataire ou l&apos;objet,
                puis confirmerez l&apos;envoi. Rien ne part à cette étape.
              </p>
              <BoutonRapport action={actionPreparerModele.bind(null, modele.id, contratChoisi.periodeId)} enCours="Préparation…" variante="principal">
                Préparer l&apos;e-mail et voir l&apos;aperçu
              </BoutonRapport>
            </div>
          )}
        </Carte>
      )}

      {!html && !(modele && sansDestinataire) && (
        <Carte>
          <FormulaireEmail
            key={`${modeleId || "vide"}-${periode ?? ""}-${site?.id ?? ""}`}
            action={actionCreerBrouillon}
            annuler={retour}
            clientFixe={client?.id ?? (prospect ? "" : undefined)}
            prospect={prospect?.id}
            periode={periode ?? undefined}
            clients={clientsActifs.map((c) => ({ valeur: c.id, libelle: c.nom }))}
            adresses={adresses}
            initial={{ client: client?.id ?? "", destinataire: contexte?.contact?.email ?? (site && adressesClientes.find((a) => a.contactId === site.contact_principal)?.email) ?? adresses[0]?.email ?? "", objet: texte?.objet ?? "", message: texte?.message ?? "" }}
          />
        </Carte>
      )}
    </div>
  );

  return (
    <div className="space-y-6">
      <TitrePage
        titre="Écrire un e-mail"
        fil={
          client
            ? [{ href: "/clients", libelle: "Clients" }, { href: `/clients/${client.id}`, libelle: client.nom }, ...(site ? [{ href: `/sites/${site.id}`, libelle: site.nom }] : [])]
            : prospect
              ? [{ href: "/prospection", libelle: "Prospection" }, { href: `/prospection/${prospect.id}`, libelle: prospect.entreprise }]
              : [{ href: "/emails", libelle: "E-mails" }]
        }
      >
        {client ? <>Pour <strong className="font-semibold text-encre">{client.nom}</strong>{contratChoisi ? <> · {contratChoisi.siteNom} ({contratChoisi.libelle.toLowerCase()})</> : site ? <> · site {site.nom}</> : null}. </> : null}
        {prospect ? <>E-mail de prospection pour <strong className="font-semibold text-encre">{prospect.entreprise}</strong> : la phrase « STOP » (droit d&apos;opposition) est ajoutée automatiquement. </> : null}
        Écrivez votre message, puis vérifiez l&apos;aperçu avant de l&apos;envoyer.
      </TitrePage>

      {apercu ? (
        <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
          {contenu}
          <ApercuClientFlottant apercu={apercu} periodeId={periode} aujourdhui={aujourdhui} />
        </div>
      ) : contenu}
    </div>
  );
}

/** Site d'un contrat (pour le bouton « Annuler » qui ramène à la fiche du site). */
async function siteDe(periodeId: string): Promise<string> {
  const [s] = await lignes<{ site_id: string }>(db(), "SELECT sv.site_id FROM service_periods p JOIN services sv ON sv.id = p.service_id WHERE p.id = ?", [periodeId]);
  return s?.site_id ?? "";
}
