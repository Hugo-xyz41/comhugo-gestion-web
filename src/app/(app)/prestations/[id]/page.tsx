import type { Metadata } from "next";
import Link from "next/link";
import { BoutonArchivage } from "@/components/fiches/commun";
import { FormulaireEtape } from "@/components/fiches/formulaire-prestation";
import { EmblemeMaintenance, estNiveauMaintenance } from "@/components/embleme-maintenance";
import { Alerte } from "@/components/formulaire";
import { Alarme, BadgeArchive, BadgeEtat, BadgeTypeSite, Carte, Info, LienBouton, RepereHeberge, TitrePage, Vide } from "@/components/page";
import { db } from "@/lib/db";
import { aujourdhuiParis, joursEntre } from "@/lib/metier/dates";
import { listerDevisPrestation } from "@/lib/metier/devis";
import { historiquePrestation } from "@/lib/metier/historique";
import { STATUTS_PRESTATION, TYPES_PRESTATION } from "@/lib/metier/libelles";
import { lireFormule } from "@/lib/metier/formules";
import { ecartCatalogue, formaterMontant, formaterTaux } from "@/lib/metier/montants";
import { comprendHebergement, listerPeriodes } from "@/lib/metier/prestations";
import { listerRappelsPrestation, STATUTS_RAPPEL } from "@/lib/metier/rappels";
import { effetsEtapes } from "@/lib/metier/etapes";
import { lireReglages } from "@/lib/metier/reglages";
import { delaiTexte, etatPeriode } from "@/lib/metier/renouvellements";
import { formaterDate, formaterHorodatage } from "@/lib/metier/validation";
import { actionArchivagePrestation, actionChangerEtape } from "../actions";
import { chargerPrestation } from "./chargement";

export const metadata: Metadata = { title: "Prestation — COM'HUGO GESTION WEB" };

const lien = "underline decoration-filet underline-offset-4 hover:decoration-encre";

export default async function PagePrestation({ params }: { params: Promise<{ id: string }> }) {
  const { prestation: p, fil, modifiable } = await chargerPrestation(params);
  const [periodes, devis, historique, formule, rappels, reglages] = await Promise.all([
    listerPeriodes(db(), p.id),
    listerDevisPrestation(db(), p.id),
    historiquePrestation(db(), p.id),
    p.formuleId ? lireFormule(db(), p.formuleId) : null,
    listerRappelsPrestation(db(), p.id),
    lireReglages(db()),
  ]);
  const ecart = p.periode && formule ? ecartCatalogue(p.periode.ht, formule.prix) : null;
  const aujourdhui = aujourdhuiParis();
  const actuelle = p.periode;
  const etat = p.etat;
  const renouvelable = modifiable && actuelle && p.statut !== "resilie" && actuelle.etape !== "resilie";
  const devisActuels = actuelle ? devis.filter((d) => d.periodeId === actuelle.id) : [];

  return (
    <div className="space-y-6">
      <TitrePage
        titre={<span className="flex items-center gap-4">{estNiveauMaintenance(p.formuleNiveau) && <EmblemeMaintenance niveau={p.formuleNiveau} taille={64} />}{p.libelle}</span>}
        fil={fil.slice(0, 3)}
        actions={
          <>
            {modifiable && (
              <LienBouton href={`/prestations/${p.id}/modifier`} variante="discret">
                Modifier
              </LienBouton>
            )}
            {!p.siteArchive && !p.clientArchive && (
              <BoutonArchivage action={actionArchivagePrestation.bind(null, p.id, !p.archiveLe)} archive={Boolean(p.archiveLe)} />
            )}
          </>
        }
      >
        <span className="flex flex-wrap items-center gap-2">
          {p.intitule && <span className="text-sm text-encre-70">{TYPES_PRESTATION[p.type]}</span>}
          {etat && <BadgeEtat etat={etat} />}
          {comprendHebergement(p) && <RepereHeberge />}
          {p.statut !== "actif" && <BadgeArchive texte={STATUTS_PRESTATION[p.statut]} />}
          {p.archiveLe && <BadgeArchive texte={`Archivée le ${formaterHorodatage(p.archiveLe)}`} />}
        </span>
      </TitrePage>

      {actuelle && etat && (
        <Carte
          titre="Période en cours"
          actions={
            renouvelable && (
              <LienBouton href={`/prestations/${p.id}/renouveler`} variante={etat.regle ? "discret" : "principal"}>
                Renouveler pour un an
              </LienBouton>
            )
          }
        >
          {etat.alerte && !etat.regle && (
            <div className="mb-4">
              <Alerte>
                {etat.alerte} : {etat.code === "expire" || etat.alerte === "Échéance dépassée"
                  ? `l'échéance était le ${formaterDate(actuelle.echeance)}.`
                  : `le devis devait être signé avant le ${formaterDate(actuelle.limiteDevis)}.`}
              </Alerte>
            </div>
          )}
          <div className="grid gap-4 sm:grid-cols-3">
            <CaseDate titre="Échéance technique" date={actuelle.echeance} sous={delaiTexte(etat.joursAvantEcheance)} fort />
            <CaseDate
              titre="Date limite de signature du devis"
              date={actuelle.limiteDevis}
              sous={delaiTexte(joursEntre(aujourdhui, actuelle.limiteDevis))}
            />
            <div className="rounded-xl border border-filet p-4">
              <p className="text-[13px] text-encre-45">Tarif annuel</p>
              <p className="mt-1 text-xl font-semibold">{formaterMontant(actuelle.ttc)} TTC</p>
              <p className="text-sm text-encre-70">
                {formaterMontant(actuelle.ht)} HT · TVA {formaterTaux(actuelle.taux)}
              </p>
              {formule?.prix != null && (
                <p className="mt-1 text-[13px] text-encre-45">
                  Catalogue : {formaterMontant(formule.prix)} HT{ecart && <span className="font-semibold text-encre-70"> · {ecart}</span>}
                </p>
              )}
            </div>
          </div>
          <p className="mt-3 text-sm text-encre-45">
            Période du {formaterDate(actuelle.debut)} au {formaterDate(actuelle.echeance)}
          </p>
          {modifiable && (
            <div className="mt-5 flex flex-wrap items-end justify-between gap-4 border-t border-filet pt-5">
              <div className="w-full">
                <FormulaireEtape action={actionChangerEtape.bind(null, p.id, actuelle.id)} etape={actuelle.etape} effets={effetsEtapes(reglages.arret)} />
              </div>
              <div className="flex flex-wrap gap-2">
                <LienBouton href={`/prestations/${p.id}/devis/nouveau?periode=${actuelle.id}`} variante="discret">
                  {devisActuels.length ? "Autre devis" : "Ajouter le devis"}
                </LienBouton>
                <LienBouton href={`/prestations/${p.id}/periodes/${actuelle.id}`} variante="discret">
                  Modifier la période
                </LienBouton>
              </div>
            </div>
          )}
        </Carte>
      )}

      <Carte titre="Offre">
        <dl className="grid grid-cols-[9rem_1fr] gap-x-4 gap-y-2 text-[15px]">
          <Info libelle="Client">
            <Link href={`/clients/${p.clientId}`} className={lien}>
              {p.clientNom}
            </Link>
          </Info>
          <Info libelle="Site">
            <span className="flex flex-wrap items-center gap-2">
              <Link href={`/sites/${p.siteId}`} className={lien}>
                {p.siteNom}
              </Link>
              <BadgeTypeSite type={p.siteType} />
              <a href={p.siteUrl} target="_blank" rel="noopener noreferrer" className="text-sm text-encre-70 hover:text-signal">
                Ouvrir le site ↗
              </a>
            </span>
          </Info>
          <Info libelle="Type">{TYPES_PRESTATION[p.type]}</Info>
          <Info libelle="Formule">
            {p.formuleId && (
              <Link href={`/formules/${p.formuleId}`} className={lien}>
                {p.formuleNom}
              </Link>
            )}
          </Info>
          <Info libelle="Début du contrat">{formaterDate(p.debutContrat)}</Info>
        </dl>
        {p.description && <p className="mt-4 whitespace-pre-line text-[15px] leading-relaxed text-encre-70">{p.description}</p>}
        {p.notes && (
          <div className="mt-4 rounded-xl bg-fond p-4">
            <p className="text-[13px] font-semibold text-encre-45">Commentaires internes</p>
            <p className="mt-1 whitespace-pre-line text-sm leading-relaxed">{p.notes}</p>
          </div>
        )}
      </Carte>

      <Carte id="devis" titre={`Devis (${devis.length})`}>
        {devis.length === 0 ? (
          <Vide>Aucun devis enregistré.</Vide>
        ) : (
          <ul className="divide-y divide-filet">
            {devis.map((d) => {
              const periode = periodes.find((x) => x.id === d.periodeId);
              return (
                <li key={d.id} className="flex flex-wrap items-start justify-between gap-3 py-3 first:pt-0 last:pb-0">
                  <div className="min-w-0 space-y-0.5">
                    <p className="font-semibold">
                      Devis {d.numero}
                      {d.ht !== null && <span className="ml-2 font-normal text-encre-70">{formaterMontant(d.ht)} HT</span>}
                    </p>
                    <p className="text-sm text-encre-70">
                      {[
                        periode && `Échéance du ${formaterDate(periode.echeance)}`,
                        d.envoyeLe && `envoyé le ${formaterDate(d.envoyeLe)}`,
                        d.signeLe ? `signé le ${formaterDate(d.signeLe)}` : "non signé",
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </p>
                    {d.pieceId && (
                      <a href={`/fichiers/${d.pieceId}`} target="_blank" rel="noopener" className={`text-sm ${lien}`}>
                        {d.pieceNom} (PDF)
                      </a>
                    )}
                    {d.notes && <p className="whitespace-pre-line text-sm text-encre-45">{d.notes}</p>}
                  </div>
                  {modifiable && (
                    <LienBouton href={`/prestations/${p.id}/devis/${d.id}`} variante="discret">
                      {d.signeLe ? "Modifier" : "Enregistrer la signature"}
                    </LienBouton>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </Carte>

      <Carte id="periodes" titre="Périodes">
        <ol className="divide-y divide-filet">
          {periodes.map((x) => {
            const e = etatPeriode(x, aujourdhui);
            return (
              <li key={x.id} className="grid gap-2 py-3 first:pt-0 last:pb-0 sm:grid-cols-[1fr_auto] sm:items-center">
                <div className="space-y-0.5">
                  <p className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold">
                      {formaterDate(x.debut)} → {formaterDate(x.echeance)}
                    </span>
                    <BadgeEtat etat={e} />
                    {e.alerte && !e.regle && <Alarme>{e.alerte}</Alarme>}
                  </p>
                  <p className="text-sm text-encre-70">
                    Signature avant le {formaterDate(x.limiteDevis)} · {formaterMontant(x.ht)} HT · TVA {formaterTaux(x.taux)} ·{" "}
                    {formaterMontant(x.ttc)} TTC
                  </p>
                  {x.notes && <p className="whitespace-pre-line text-sm text-encre-45">{x.notes}</p>}
                </div>
                {modifiable && (
                  <LienBouton href={`/prestations/${p.id}/periodes/${x.id}`} variante="discret">
                    Modifier
                  </LienBouton>
                )}
              </li>
            );
          })}
        </ol>
      </Carte>

      <Carte titre="Rappels" id="rappels" actions={<Link href="/rappels" className={`text-sm font-medium text-encre-70 ${lien}`}>Tous les rappels</Link>}>
        {rappels.length === 0 ? (
          <Vide>Aucun rappel pour l&apos;instant. Ils sont calculés chaque matin à partir de la date limite de signature.</Vide>
        ) : (
          <ol className="space-y-2 text-sm">
            {rappels.map((r) => (
              <li key={r.id} className="grid gap-x-4 sm:grid-cols-[11rem_1fr]">
                <span className="text-encre-45">{formaterDate(r.date)}</span>
                <span>
                  <strong className="font-semibold">J-{r.delai}</strong> avant le {formaterDate(r.limiteDevis)} ·{" "}
                  <span className={r.statut === "a_traiter" ? "font-semibold text-signal" : "text-encre-70"}>{STATUTS_RAPPEL[r.statut]}</span>
                  {r.note && <span className="text-encre-70"> · « {r.note} »</span>}
                </span>
              </li>
            ))}
          </ol>
        )}
      </Carte>

      <Carte titre="Historique du contrat">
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

function CaseDate({ titre, date, sous, fort = false }: { titre: string; date: string; sous: string; fort?: boolean }) {
  return (
    <div className={`rounded-xl border p-4 ${fort ? "border-encre/30" : "border-filet"}`}>
      <p className="text-[13px] text-encre-45">{titre}</p>
      <p className="mt-1 text-xl font-semibold">{formaterDate(date)}</p>
      <p className="text-sm text-encre-70">{sous}</p>
    </div>
  );
}
