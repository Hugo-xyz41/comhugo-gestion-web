import Link from "next/link";
import { CalendarPlus, CalendarX2, Euro, FilePlus2, Handshake, Mail, Pencil, Plus, RefreshCcw, Settings2, ShieldCheck } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { actionChangerEtape } from "@/app/(app)/prestations/actions";
import { EmblemeMaintenance, estNiveauMaintenance } from "@/components/embleme-maintenance";
import { FormulaireEtape } from "@/components/fiches/formulaire-prestation";
import { BadgeEtat } from "@/components/page";
import { STATUTS_PRESTATION } from "@/lib/metier/libelles";
import { formaterMontant, formaterTaux } from "@/lib/metier/montants";
import type { Prestation } from "@/lib/metier/prestations";
import { delaiTexte } from "@/lib/metier/renouvellements";
import { formaterDate } from "@/lib/metier/validation";
import { FilContrat } from "@/components/fil-contrat";
import type { AnneeFil } from "@/lib/metier/fil-contrat";
import type { EffetEtape } from "@/lib/metier/etapes";

type Suivi = {
  fils: Map<string, AnneeFil[]>;
  effets: EffetEtape[];
  cocher: (periodeId: string, delai: number, fait: boolean) => Promise<{ erreur?: string }>;
  aujourdhui: string;
};

/**
 * Bloc « Maintenance du site » de la fiche du site : fond violet très foncé et rouge Com'Hugo (comme les visuels
 * des formules), pour repérer d'un coup d'œil les maintenances en cours. Chiffres clés dans des tuiles blanches.
 */

type Accent = "rouge" | "bleu" | "orange" | "vert" | "violet";
const ACCENTS: Record<Accent, { barre: string; pastille: string; texte: string }> = {
  rouge: { barre: "bg-signal", pastille: "bg-signal text-white", texte: "text-signal" },
  bleu: { barre: "bg-sky-500", pastille: "bg-sky-600 text-white", texte: "text-sky-800" },
  orange: { barre: "bg-amber-400", pastille: "bg-amber-500 text-white", texte: "text-amber-800" },
  vert: { barre: "bg-emerald-500", pastille: "bg-emerald-600 text-white", texte: "text-emerald-800" },
  violet: { barre: "bg-encre", pastille: "bg-encre text-white", texte: "text-encre" },
};

function Tuile({ icone: I, titre, accent, valeur, sous, grand = false }: { icone: LucideIcon; titre: string; accent: Accent; valeur: React.ReactNode; sous?: React.ReactNode; grand?: boolean }) {
  const a = ACCENTS[accent];
  return (
    <div className="relative overflow-hidden rounded-2xl bg-white p-4 pt-5 text-encre shadow-[0_4px_14px_rgb(0_0_0/0.25)]">
      <span aria-hidden="true" className={`absolute inset-x-0 top-0 h-1.5 ${a.barre}`} />
      <p className="flex items-center gap-2 text-[13px] font-semibold text-encre-70">
        <span className={`grid size-7 shrink-0 place-items-center rounded-lg ${a.pastille}`}>
          <I aria-hidden="true" className="size-4" />
        </span>
        {titre}
      </p>
      <p className={`mt-2 font-bold tracking-tight ${grand ? "text-2xl" : "text-xl"} ${a.texte}`}>{valeur}</p>
      {sous && <p className="text-sm font-medium text-encre-70">{sous}</p>}
    </div>
  );
}

const bouton = "inline-flex h-10 items-center gap-1.5 rounded-xl px-4 text-sm font-semibold transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white";
const boutonClair = `${bouton} bg-white/10 text-white ring-1 ring-white/25 hover:bg-white/20`;

function Prestation({ p, modifiable, suivi }: { p: Prestation; modifiable: boolean; suivi: Suivi }) {
  const per = p.periode;
  const etat = p.etat;
  const inactive = Boolean(p.archiveLe) || p.statut !== "actif";
  // Échéance : rouge si dépassée ou en alerte, orange à moins de 60 jours, vert sinon ou si le renouvellement est réglé.
  const accentFin: Accent = !etat ? "orange" : etat.regle ? "vert" : etat.alerte || etat.joursAvantEcheance < 0 ? "rouge" : etat.joursAvantEcheance <= 60 ? "orange" : "vert";
  const niveau = estNiveauMaintenance(p.formuleNiveau) ? p.formuleNiveau : null;
  return (
    <li className={`rounded-2xl bg-white/[0.06] p-4 ring-1 ring-white/15 sm:p-5 ${inactive ? "opacity-60" : ""}`}>
      <div className="flex flex-col gap-5 md:flex-row">
        {niveau && (
          <div className="shrink-0 self-start">
            <EmblemeMaintenance niveau={niveau} taille={136} />
          </div>
        )}
        <div className="min-w-0 flex-1 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="flex flex-wrap items-center gap-2">
                <Link href={`/prestations/${p.id}`} className="text-xl font-bold tracking-tight text-white hover:underline">{p.libelle}</Link>
                {etat && <BadgeEtat etat={etat} sombre />}
                {p.statut !== "actif" && <span className="rounded-full border border-dashed border-white/40 px-2.5 py-0.5 text-xs font-semibold text-white/80">{STATUTS_PRESTATION[p.statut]}</span>}
              </p>
              {p.formuleNom && <p className="text-[15px] font-medium text-white/80">{p.formuleNom}</p>}
              {etat?.alerte && !etat.regle && (
                <p className="mt-2 inline-flex rounded-lg bg-signal px-3 py-1 text-sm font-semibold text-white">⚠ {etat.alerte}</p>
              )}
            </div>
            <div className="flex flex-wrap gap-2">
              {modifiable && per && etat && !etat.regle && !inactive && (
                <Link href={`/prestations/${p.id}/renouveler?depuis=site`} className={`${bouton} bg-signal text-white shadow-[0_4px_14px_rgb(229_41_58/0.45)] hover:bg-[#c91f2f]`}>
                  <RefreshCcw aria-hidden="true" className="size-4" />Renouveler
                </Link>
              )}
              <Link href={`/emails/nouveau?client=${p.clientId}${per ? `&periode=${per.id}` : ""}`} className={`${bouton} bg-white text-encre hover:bg-white/90`}>
                <Mail aria-hidden="true" className="size-4" />Envoyer un e-mail
              </Link>
              <Link href={`/prestations/${p.id}`} className={boutonClair}>
                <Settings2 aria-hidden="true" className="size-4" />Tout voir
              </Link>
            </div>
          </div>

          {per ? (
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              <Tuile icone={Euro} titre="Prix annuel" accent="rouge" grand valeur={`${formaterMontant(per.ttc)} TTC`} sous={`${formaterMontant(per.ht)} HT · TVA ${formaterTaux(per.taux)}`} />
              <Tuile icone={CalendarPlus} titre="Début de l'année en cours" accent="bleu" valeur={formaterDate(per.debut)} />
              <Tuile icone={CalendarX2} titre="Fin (échéance)" accent={accentFin} valeur={formaterDate(per.echeance)} sous={etat ? delaiTexte(etat.joursAvantEcheance) : undefined} />
              <Tuile icone={Handshake} titre="Client depuis" accent="violet" valeur={p.debutContrat ? formaterDate(p.debutContrat) : "—"} sous="Début du contrat" />
            </div>
          ) : (
            <p className="text-sm text-white/75">Aucune période enregistrée.</p>
          )}

          {per && <FilContrat annees={suivi.fils.get(p.id) ?? []} cocher={suivi.cocher} aujourdhui={suivi.aujourdhui} />}

          {modifiable && !inactive && (
            <div className="flex flex-wrap items-end justify-between gap-4 border-t border-white/15 pt-4">
              {per && (
                <div className="w-full rounded-2xl bg-white p-4 text-encre">
                  <FormulaireEtape action={actionChangerEtape.bind(null, p.id, per.id)} etape={per.etape} effets={suivi.effets} />
                </div>
              )}
              <div className="flex flex-wrap gap-2">
                {per && (
                  <Link href={`/prestations/${p.id}/periodes/${per.id}?depuis=site`} className={boutonClair}>
                    <Euro aria-hidden="true" className="size-4" />Modifier prix et dates
                  </Link>
                )}
                {per && (
                  <Link href={`/prestations/${p.id}/devis/nouveau?periode=${per.id}&depuis=site`} className={boutonClair}>
                    <FilePlus2 aria-hidden="true" className="size-4" />Ajouter le devis
                  </Link>
                )}
                <Link href={`/prestations/${p.id}/modifier?depuis=site`} className={boutonClair}>
                  <Pencil aria-hidden="true" className="size-4" />Formule et contrat
                </Link>
              </div>
            </div>
          )}
        </div>
      </div>
    </li>
  );
}

export function MaintenanceSite({ prestations, archivees, ajout, modifiable, suivi }: { prestations: Prestation[]; archivees: Prestation[]; ajout: string | null; modifiable: boolean; suivi: Suivi }) {
  const enCours = prestations.filter((p) => p.statut === "actif").length;
  return (
    <section id="maintenance" aria-labelledby="titre-maintenance"
      className="overflow-hidden rounded-3xl bg-encre text-white shadow-[0_10px_30px_rgb(17_0_32/0.35)] ring-1 ring-black/30">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 bg-gradient-to-r from-signal/30 via-signal/5 to-transparent px-5 py-4 sm:px-6">
        <h2 id="titre-maintenance" className="flex items-center gap-3 text-xl font-bold tracking-tight sm:text-2xl">
          <span className="grid size-10 place-items-center rounded-xl bg-signal shadow-[0_4px_14px_rgb(229_41_58/0.5)]">
            <ShieldCheck aria-hidden="true" className="size-6" />
          </span>
          Maintenance du site
          <span className="rounded-full bg-white/15 px-3 py-0.5 text-sm font-semibold">{enCours} en cours</span>
        </h2>
        {ajout && (
          <Link href={ajout} className={`${bouton} bg-white text-encre hover:bg-white/90`}>
            <Plus aria-hidden="true" className="size-4" />Ajouter
          </Link>
        )}
      </div>
      <div className="space-y-4 p-4 sm:p-6">
        {prestations.length === 0 ? (
          <div className="rounded-2xl border-2 border-dashed border-white/30 px-5 py-8 text-center">
            <p className="text-lg font-semibold">Aucune maintenance pour ce site.</p>
            {ajout && (
              <Link href={ajout} className={`${bouton} mt-4 bg-signal text-white hover:bg-[#c91f2f]`}>
                <Plus aria-hidden="true" className="size-4" />Ajouter une maintenance ou une prestation
              </Link>
            )}
          </div>
        ) : (
          <ul className="space-y-4">
            {prestations.map((p) => <Prestation key={p.id} p={p} modifiable={modifiable} suivi={suivi} />)}
          </ul>
        )}
        {archivees.length > 0 && (
          <p className="text-sm text-white/75">
            Archivée{archivees.length > 1 ? "s" : ""} :{" "}
            {archivees.map((x, i) => (
              <span key={x.id}>{i > 0 && ", "}<Link href={`/prestations/${x.id}`} className="underline underline-offset-4 hover:text-white">{x.libelle}</Link></span>
            ))}
          </p>
        )}
      </div>
    </section>
  );
}
