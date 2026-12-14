import Link from "next/link";
import { CalendarPlus, CalendarX2, Euro, FilePlus2, Handshake, Pencil, Plus, RefreshCcw, Settings2 } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { actionChangerEtape } from "@/app/(app)/prestations/actions";
import { EmblemeMaintenance, estNiveauMaintenance } from "@/components/embleme-maintenance";
import { FormulaireEtape } from "@/components/fiches/formulaire-prestation";
import { BadgeArchive, BadgeEtat } from "@/components/page";
import { TEINTES_CASE, type Teinte } from "@/components/teintes";
import { STATUTS_PRESTATION } from "@/lib/metier/libelles";
import { formaterMontant, formaterTaux } from "@/lib/metier/montants";
import type { Prestation } from "@/lib/metier/prestations";
import { delaiTexte } from "@/lib/metier/renouvellements";
import { formaterDate } from "@/lib/metier/validation";

/** Carte « Maintenance » de la fiche du site : prix, dates et état de chaque prestation, en cases de couleur. */

function Tuile({ icone: I, titre, teinte, valeur, sous }: { icone: LucideIcon; titre: string; teinte: Teinte; valeur: React.ReactNode; sous?: React.ReactNode }) {
  const t = TEINTES_CASE[teinte];
  return (
    <div className={`rounded-2xl border-2 p-4 ${t.fond}`}>
      <p className={`flex items-center gap-2 text-[13px] font-semibold ${t.texte}`}>
        <span className={`grid size-7 shrink-0 place-items-center rounded-lg ${t.pastille}`}>
          <I aria-hidden="true" className="size-4" />
        </span>
        {titre}
      </p>
      <p className={`mt-2 text-xl font-semibold ${t.texte}`}>{valeur}</p>
      {sous && <p className="text-sm text-encre-70">{sous}</p>}
    </div>
  );
}

const bouton = "inline-flex h-9 items-center gap-1.5 rounded-lg px-3.5 text-sm font-semibold transition";

function Prestation({ p, modifiable }: { p: Prestation; modifiable: boolean }) {
  const per = p.periode;
  const etat = p.etat;
  const inactive = Boolean(p.archiveLe) || p.statut !== "actif";
  // Échéance : rouge si dépassée ou alerte, orange à moins de 60 jours, vert sinon ou si le renouvellement est réglé.
  const teinteFin: Teinte = !etat ? "fin" : etat.regle ? "contrat" : etat.alerte || etat.joursAvantEcheance < 0 ? "devis" : etat.joursAvantEcheance <= 60 ? "fin" : "contrat";
  return (
    <li className={`rounded-2xl border border-filet bg-surface p-4 sm:p-5 ${inactive ? "opacity-60" : ""}`}>
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-3">
        {estNiveauMaintenance(p.formuleNiveau) && <EmblemeMaintenance niveau={p.formuleNiveau} taille={56} />}
        <div className="min-w-0">
          <p className="flex flex-wrap items-center gap-2">
            <Link href={`/prestations/${p.id}`} className="text-lg font-semibold hover:underline">{p.libelle}</Link>
            {etat && <BadgeEtat etat={etat} />}
            {p.statut !== "actif" && <BadgeArchive texte={STATUTS_PRESTATION[p.statut]} />}
            {p.archiveLe && <BadgeArchive texte="Archivée" />}
          </p>
          {p.formuleNom && <p className="text-sm text-encre-70">Formule {p.formuleNom}</p>}
          {etat?.alerte && !etat.regle && <p className="mt-1 text-sm font-semibold text-signal">⚠ {etat.alerte}</p>}
        </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {modifiable && per && etat && !etat.regle && !inactive && (
            <Link href={`/prestations/${p.id}/renouveler?depuis=site`} className={`${bouton} bg-encre text-white hover:bg-encre/90`}>
              <RefreshCcw aria-hidden="true" className="size-4" />Renouveler
            </Link>
          )}
          <Link href={`/prestations/${p.id}`} className={`${bouton} border border-filet bg-surface hover:border-encre/40`}>
            <Settings2 aria-hidden="true" className="size-4" />Tout voir
          </Link>
        </div>
      </div>
      {per ? (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <Tuile icone={Euro} titre="Prix annuel" teinte="prix" valeur={`${formaterMontant(per.ttc)} TTC`} sous={`${formaterMontant(per.ht)} HT · TVA ${formaterTaux(per.taux)}`} />
          <Tuile icone={CalendarPlus} titre="Début de l'année en cours" teinte="debut" valeur={formaterDate(per.debut)} />
          <Tuile icone={CalendarX2} titre="Fin (échéance)" teinte={teinteFin} valeur={formaterDate(per.echeance)} sous={etat ? delaiTexte(etat.joursAvantEcheance) : undefined} />
          <Tuile icone={Handshake} titre="Client depuis" teinte="neutre" valeur={p.debutContrat ? formaterDate(p.debutContrat) : "—"} sous="Début du contrat" />
        </div>
      ) : (
        <p className="text-sm text-encre-45">Aucune période enregistrée.</p>
      )}
      {modifiable && !inactive && (
        <div className="mt-4 flex flex-wrap items-end justify-between gap-4 border-t border-filet pt-4">
          {per && (
            <div className="w-full max-w-sm">
              <FormulaireEtape action={actionChangerEtape.bind(null, p.id, per.id)} etape={per.etape} />
            </div>
          )}
          <div className="flex flex-wrap gap-2">
            {per && (
              <Link href={`/prestations/${p.id}/periodes/${per.id}?depuis=site`} className={`${bouton} border border-violet-300 bg-violet-50 text-violet-900 hover:border-violet-500`}>
                <Euro aria-hidden="true" className="size-4" />Modifier prix et dates
              </Link>
            )}
            {per && (
              <Link href={`/prestations/${p.id}/devis/nouveau?periode=${per.id}&depuis=site`} className={`${bouton} border border-rose-300 bg-rose-50 text-rose-900 hover:border-rose-500`}>
                <FilePlus2 aria-hidden="true" className="size-4" />Ajouter le devis
              </Link>
            )}
            <Link href={`/prestations/${p.id}/modifier?depuis=site`} className={`${bouton} border border-filet bg-surface hover:border-encre/40`}>
              <Pencil aria-hidden="true" className="size-4" />Formule et contrat
            </Link>
          </div>
        </div>
      )}
    </li>
  );
}

export function MaintenanceSite({ prestations, ajout, modifiable }: { prestations: Prestation[]; ajout: string | null; modifiable: boolean }) {
  return (
    <div className="space-y-4">
      {prestations.length === 0 ? (
        <p className="rounded-2xl border-2 border-dashed border-encre/25 px-5 py-6 text-center text-[15px] text-encre-70">
          Aucune maintenance ni prestation pour ce site.
        </p>
      ) : (
        <ul className="space-y-4">
          {prestations.map((p) => <Prestation key={p.id} p={p} modifiable={modifiable} />)}
        </ul>
      )}
      {ajout && (
        <Link href={ajout} className={`${bouton} h-11 border-2 border-dashed border-encre/30 px-5 text-[15px] hover:border-encre hover:bg-fond`}>
          <Plus aria-hidden="true" className="size-5" />Ajouter une maintenance ou une prestation
        </Link>
      )}
    </div>
  );
}
