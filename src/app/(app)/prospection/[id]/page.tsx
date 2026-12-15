import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { BoutonAction } from "@/components/fiches/formulaire-emails";
import { ActionConfirmee, ChampsOpposition, FormulaireStatut } from "@/components/fiches/formulaire-prospection";
import { Alerte, Liste } from "@/components/formulaire";
import { ListeEmails } from "@/components/liste-emails";
import { Alarme, BadgeStatutProspect, Carte, Info, LienBouton, TitrePage } from "@/components/page";
import { exigerSession } from "@/lib/auth/requete";
import { db } from "@/lib/db";
import { aujourdhuiParis } from "@/lib/metier/dates";
import { CODE_MODELE_PROSPECTION, idModele, listerEmails } from "@/lib/metier/emails";
import { BASES_LEGALES, TYPES_SITE } from "@/lib/metier/libelles";
import {
  aExaminer,
  CONSERVATION_ANS,
  dateConservation,
  historiqueProspect,
  lireProspect,
  nomContact,
  oppositionPour,
  prochaineRelance,
  prospectNonModifiable,
} from "@/lib/metier/prospects";
import { lireReglages } from "@/lib/metier/reglages";
import { delaiTexte } from "@/lib/metier/renouvellements";
import { formaterDate, formaterHorodatage } from "@/lib/metier/validation";
import {
  actionOppositionProspect,
  actionPasserRelance,
  actionPreparerRelance,
  actionStatutProspect,
  actionSupprimerProspect,
  actionTransformer,
} from "../actions";

export const metadata: Metadata = { title: "Prospect — COM'HUGO GESTION WEB" };

export default async function PageProspect({ params }: { params: Promise<{ id: string }> }) {
  await exigerSession();
  const { id } = await params;
  const p = await lireProspect(db(), id);
  if (!p) notFound();
  const aujourdhui = aujourdhuiParis();
  const [emails, historique, reglages, modeleContact, opposition] = await Promise.all([
    listerEmails(db(), { prospectId: id }),
    historiqueProspect(db(), id),
    lireReglages(db()),
    idModele(db(), CODE_MODELE_PROSPECTION),
    p.email ? oppositionPour(db(), p.email) : Promise.resolve(null),
  ]);
  const relance = prochaineRelance(p, reglages.relancesProspection, aujourdhui);
  const fige = prospectNonModifiable(p);
  const examiner = aExaminer(p, aujourdhui);
  const lienEcrire = `/emails/nouveau?${new URLSearchParams({ prospect: id, ...(modeleContact && !p.premierContact && { modele: modeleContact }) })}`;
  const domaine = p.email?.split("@")[1] ?? null;

  return (
    <div className="space-y-8">
      <TitrePage
        titre={p.entreprise}
        fil={[{ href: "/prospection", libelle: "Prospection" }]}
        actions={
          <>
            {!fige && <LienBouton href={`/prospection/${id}/modifier`} variante="discret">Modifier</LienBouton>}
            {!fige && p.email && !opposition && <LienBouton href={lienEcrire}>Écrire un e-mail</LienBouton>}
          </>
        }
      >
        <span className="flex flex-wrap items-center gap-2">
          <BadgeStatutProspect statut={p.statut} />
          {p.clientId && <Link href={`/clients/${p.clientId}`} className="text-sm font-semibold underline decoration-signal underline-offset-4">Voir la fiche client</Link>}
          {examiner && <Alarme>Sans contact depuis {CONSERVATION_ANS} ans</Alarme>}
        </span>
      </TitrePage>

      {opposition && p.statut !== "opposition" && (
        <Alerte>
          {opposition.kind === "email" ? "Cette adresse" : `Le domaine ${opposition.value}`} est sur la liste d&apos;opposition : aucun e-mail ne peut lui être envoyé.
        </Alerte>
      )}
      {examiner && (
        <Alerte type="info">
          Aucun contact depuis plus de {CONSERVATION_ANS} ans : la CNIL recommande de supprimer ces données. Utilisez « Supprimer le prospect » en bas de page
          si vous n&apos;en avez plus l&apos;usage.
        </Alerte>
      )}

      <div className="grid items-start gap-8 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <div className="space-y-8">
      {!fige && (
        <Carte titre="Suivi">
          <div className="space-y-5">
            <div className="rounded-lg bg-fond px-4 py-3 text-sm text-encre-70">
              {relance.etat === "a_faire" && <><Alarme>Relance n° {relance.rang}/{relance.total} à faire</Alarme> depuis le {formaterDate(relance.date)}.</>}
              {relance.etat === "prevue" && <>Prochaine relance (n° {relance.rang}/{relance.total}) le <strong className="text-encre">{formaterDate(relance.date)}</strong> ({delaiTexte(relance.jours)}).</>}
              {relance.etat === "terminees" && <>Sans réponse après {relance.total} relances : vous pouvez le passer en « Pas intéressé ».</>}
              {relance.etat === "aucune" && (p.statut === "a_contacter"
                ? <>Pas encore contacté. Le premier e-mail envoyé d&apos;ici lance les relances (J+{reglages.relancesProspection.join(", J+")}).</>
                : <>Pas de relance : le prospect a répondu ou le suivi est arrêté.</>)}
            </div>
            {relance.etat === "a_faire" && (
              <div className="flex flex-wrap items-start gap-2">
                {p.email && !opposition && (
                  <BoutonAction action={actionPreparerRelance.bind(null, id)} enCours="Préparation…" variante="principal">Préparer la relance</BoutonAction>
                )}
                <BoutonAction action={actionPasserRelance.bind(null, id)} enCours="…">Passer cette relance (faite autrement)</BoutonAction>
              </div>
            )}
            <FormulaireStatut action={actionStatutProspect.bind(null, id)} statut={p.statut} />
            <div className="flex flex-wrap items-start gap-3 border-t border-filet pt-5">
              <ActionConfirmee
                action={actionTransformer.bind(null, id)}
                bouton="Transformer en client"
                confirmer="Oui, créer la fiche client"
                question={<>Créer la fiche client <strong>{p.entreprise}</strong>{nomContact(p) && <>, le contact {nomContact(p)}</>}{p.site && <> et le site {p.site}</>} ?</>}
              >
                {p.site && (
                  <Liste libelle="Type de site" name="type_site" defaultValue="" options={[{ valeur: "", libelle: "— Choisir —" }, ...Object.entries(TYPES_SITE).map(([valeur, libelle]) => ({ valeur, libelle }))]} />
                )}
              </ActionConfirmee>
              <ActionConfirmee
                action={actionOppositionProspect.bind(null, id)}
                bouton="Il refuse d'être contacté (STOP)"
                confirmer="Enregistrer l'opposition"
                danger
                question={<>Inscrire <strong>{p.email ?? p.entreprise}</strong> sur la liste d&apos;opposition ? Plus aucun e-mail ne pourra lui être envoyé, et ses brouillons seront annulés.</>}
              >
                <ChampsOpposition avecDomaine={domaine} />
              </ActionConfirmee>
            </div>
          </div>
        </Carte>
      )}

      <Carte
        titre={`E-mails (${emails.length})`}
        actions={!fige && p.email && !opposition ? <LienBouton href={lienEcrire} variante="discret">Écrire un e-mail</LienBouton> : undefined}
      >
        <ListeEmails emails={emails} avecClient={false} vide="Aucun e-mail échangé depuis l'application." />
      </Carte>

        </div>
        <div className="space-y-8">
        <Carte titre="Coordonnées">
          <dl className="grid grid-cols-[8rem_1fr] gap-x-3 gap-y-1.5 text-sm">
            <Info libelle="Contact">{[nomContact(p), p.fonction].filter(Boolean).join(", ")}</Info>
            <Info libelle="E-mail">{p.email}</Info>
            <Info libelle="Téléphone">{p.telephone && <a href={`tel:${p.telephone.replace(/[^0-9+]/g, "")}`} className="hover:underline">{p.telephone}</a>}</Info>
            <Info libelle="Site">{p.site && <a href={p.site} target="_blank" rel="noopener noreferrer" className="break-all underline decoration-filet underline-offset-4">{p.site}</a>}</Info>
            <Info libelle="Technologie">{p.technologie}</Info>
            <Info libelle="Activité">{p.activite}</Info>
            <Info libelle="Ville">{p.ville}</Info>
          </dl>
          {p.notes && <p className="mt-3 whitespace-pre-line text-sm text-encre-70">{p.notes}</p>}
        </Carte>

        <Carte titre="RGPD">
          <dl className="grid grid-cols-[8rem_1fr] gap-x-3 gap-y-1.5 text-sm">
            <Info libelle="Provenance">{p.provenance}</Info>
            <Info libelle="Collecte">{formaterDate(p.collecte)}</Info>
            <Info libelle="Base légale">{BASES_LEGALES[p.baseLegale]}</Info>
            <Info libelle="Premier contact">{formaterDate(p.premierContact)}</Info>
            <Info libelle="Dernier contact">{formaterDate(p.dernierContact)}</Info>
            <Info libelle="Conserver jusqu'au">{p.statut !== "gagne" ? formaterDate(dateConservation(p)) : null}</Info>
            <Info libelle="Opposition">{opposition ? `oui (${opposition.value})` : "non"}</Info>
          </dl>
        </Carte>
      <Carte titre="Historique">
        {historique.length === 0 ? (
          <p className="text-sm text-encre-45">Aucune opération.</p>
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

      <Carte titre="Données personnelles">
        <p className="mb-3 text-sm text-encre-70">
          Suppression définitive de la fiche, des relances, des e-mails échangés et de leur historique (droit à l&apos;effacement, ou fin de la durée de
          conservation). {p.email && "L'opposition éventuelle reste sur la liste, pour qu'il ne soit jamais recontacté."}
          {p.clientId && " Les e-mails restent sur la fiche client."}
        </p>
        <ActionConfirmee
          action={actionSupprimerProspect.bind(null, id)}
          bouton="Supprimer le prospect"
          confirmer="Oui, supprimer définitivement"
          danger
          variante="discret"
          question={<>Supprimer définitivement <strong>{p.entreprise}</strong> et ses données ? Cette opération ne peut pas être annulée (hors restauration d&apos;une sauvegarde).</>}
        />
      </Carte>
        </div>
      </div>
    </div>
  );
}
