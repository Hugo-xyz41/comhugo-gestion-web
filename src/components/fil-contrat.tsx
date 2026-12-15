"use client";

import Link from "next/link";
import { CalendarClock, CalendarPlus, CalendarX2, Check, FilePen, FileText, Flag, Mail, MailCheck, MailWarning, RefreshCcw, Square, SquareCheckBig } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { useState, useTransition } from "react";
import { nomPalier } from "@/lib/metier/libelles";
import type { AnneeFil, EvenementFil } from "@/lib/metier/fil-contrat";

/**
 * Fil du renouvellement d'un contrat (fiche du site, sous les chiffres clés) : tout ce qui s'est passé et ce qui est prévu,
 * dans l'ordre des dates, avec un repère « aujourd'hui ». Les relances manuelles conseillées se cochent quand elles sont faites.
 */

const DATE = new Intl.DateTimeFormat("fr-FR", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "UTC" });
const date = (iso: string) => DATE.format(new Date(`${iso}T00:00:00Z`));

type Cocher = (periodeId: string, delai: number, fait: boolean) => Promise<{ erreur?: string }>;

const STATUTS_EMAIL: Record<string, string> = {
  envoye: "envoyé", erreur: "en erreur", a_verifier: "à vérifier", envoi_en_cours: "en cours d'envoi", brouillon: "brouillon préparé",
};
const GENRES: Record<string, string> = { rappel: "E-mail de renouvellement", relance: "Relance", libre: "E-mail", renvoi: "E-mail renvoyé" };

function Pastille({ icone: I, teinte }: { icone: LucideIcon; teinte: string }) {
  return (
    <span className={`relative z-10 grid size-8 shrink-0 place-items-center rounded-full ring-4 ring-white ${teinte}`}>
      <I aria-hidden="true" className="size-4" />
    </span>
  );
}

function CaseRelance({ e, periodeId, cocher, aujourdhui }: { e: Extract<EvenementFil, { type: "relance" }>; periodeId: string; cocher: Cocher; aujourdhui: string }) {
  const [enCours, demarrer] = useTransition();
  const [erreur, setErreur] = useState<string | null>(null);
  const fait = e.etat === "fait";
  const enRetard = e.etat === "a_faire" && e.date < aujourdhui;
  const basculer = () =>
    demarrer(async () => {
      setErreur(null);
      const r = await cocher(periodeId, e.delai, !fait);
      if (r.erreur) setErreur(r.erreur);
    });
  const Icone = fait ? SquareCheckBig : Square;
  return (
    <div className="min-w-0 flex-1">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        {e.modifiable ? (
          <button type="button" onClick={basculer} disabled={enCours} aria-pressed={fait}
            className={`inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-[14px] font-semibold transition disabled:opacity-50 ${fait ? "bg-emerald-50 text-emerald-800 hover:bg-emerald-100" : "bg-fond text-encre hover:bg-filet"}`}
            title={fait ? "Décocher (pas encore faite)" : "Cocher quand la relance est faite"}>
            <Icone aria-hidden="true" className="size-4.5" />
            {fait ? "Relance faite" : "Relance à faire"}
          </button>
        ) : (
          <span className={`inline-flex items-center gap-1.5 text-[14px] font-semibold ${fait ? "text-emerald-800" : "text-encre-45"}`}>
            <Icone aria-hidden="true" className="size-4.5" />
            {fait ? "Relance faite" : e.etat === "ignore" ? "Relance ignorée" : "Relance"}
          </span>
        )}
        <span className="text-[13px] text-encre-70">
          {nomPalier(e.delai)} avant la date limite de signature
          {fait && e.faitLe && ` · cochée le ${date(e.faitLe)}`}
          {e.etat === "a_venir" && " · conseillée à cette date"}
        </span>
        {enRetard && <span className="rounded bg-signal px-1.5 py-0.5 text-[11px] font-bold text-white">À FAIRE</span>}
        {e.etat === "a_faire" && !enRetard && <span className="rounded bg-amber-400 px-1.5 py-0.5 text-[11px] font-bold text-encre">AUJOURD&apos;HUI</span>}
      </div>
      {!fait && e.etat !== "ignore" && (
        <p className="mt-0.5 text-[13px] text-encre-70">
          Conseil : un appel ou un court e-mail (modèle « Relance : avez-vous reçu mon e-mail ? »).
          {e.etat === "a_faire" && <> <Link href="/rappels" className="font-semibold text-encre underline decoration-signal underline-offset-4">Écrire au client</Link></>}
        </p>
      )}
      {e.note && <p className="mt-0.5 text-[13px] text-encre-45">« {e.note} »</p>}
      {erreur && <p role="alert" className="mt-1 text-[13px] font-semibold text-signal">{erreur}</p>}
    </div>
  );
}

function Ligne({ e, periodeId, cocher, aujourdhui }: { e: EvenementFil; periodeId: string; cocher: Cocher; aujourdhui: string }) {
  const futur = e.date > aujourdhui;
  let icone: LucideIcon = CalendarClock;
  let teinte = "bg-fond text-encre-70";
  let contenu: React.ReactNode = null;
  switch (e.type) {
    case "debut":
      icone = CalendarPlus; teinte = "bg-sky-100 text-sky-800";
      contenu = <p className="text-[14px] font-semibold">Début de l&apos;année de contrat</p>;
      break;
    case "limite":
      icone = Flag; teinte = "bg-amber-100 text-amber-900";
      contenu = <p className="text-[14px] font-semibold">Date limite de signature du devis</p>;
      break;
    case "echeance":
      icone = CalendarX2; teinte = "bg-signal/10 text-signal";
      contenu = <p className="text-[14px] font-semibold">Fin du contrat (échéance)</p>;
      break;
    case "renouvele":
      icone = RefreshCcw; teinte = "bg-emerald-600 text-white";
      contenu = <p className="text-[14px] font-semibold text-emerald-800">Renouvelé : nouvelle année du {date(e.debut)} au {date(e.echeance)}</p>;
      break;
    case "etape":
      icone = Flag; teinte = "bg-encre text-white";
      contenu = <p className="text-[14px]"><span className="font-semibold">Étape changée</span> : {e.avant || "—"} → <span className="font-semibold">{e.apres}</span></p>;
      break;
    case "devis":
      icone = FileText; teinte = e.quoi === "signe" ? "bg-emerald-600 text-white" : "bg-sky-600 text-white";
      contenu = <p className="text-[14px] font-semibold">Devis n° {e.numero} {e.quoi === "signe" ? "signé" : "envoyé"}</p>;
      break;
    case "auto": {
      const ok = e.etat === "envoye";
      icone = ok ? MailCheck : MailWarning; teinte = ok ? "bg-heberge text-white" : "bg-signal text-white";
      contenu = (
        <div className="min-w-0">
          <p className="text-[14px]">
            <span className="font-semibold">E-mail automatique {nomPalier(e.palier)}</span> {STATUTS_EMAIL[e.etat] ?? e.etat}
            <span className="text-encre-70"> à {e.destinataire}</span>
          </p>
          <Link href={`/emails/${e.emailId}`} className="block truncate text-[13px] text-encre-70 underline decoration-filet underline-offset-4 hover:text-encre">« {e.objet} »</Link>
        </div>
      );
      break;
    }
    case "auto_prevu":
      icone = Mail; teinte = "border-2 border-dashed border-encre/30 bg-white text-encre-45";
      contenu = (
        <p className="text-[14px] text-encre-70">
          <span className="font-semibold text-encre">E-mail automatique {nomPalier(e.palier)}</span> prévu
          {e.bloque && <span className="text-encre-45"> · {e.bloque}</span>}
        </p>
      );
      break;
    case "email":
      icone = e.etat === "brouillon" ? FilePen : e.etat === "envoye" ? MailCheck : MailWarning;
      teinte = e.etat === "envoye" ? "bg-violet-600 text-white" : e.etat === "brouillon" ? "bg-amber-100 text-amber-900" : "bg-signal text-white";
      contenu = (
        <div className="min-w-0">
          <p className="text-[14px]"><span className="font-semibold">{GENRES[e.genre] ?? "E-mail"}</span> {STATUTS_EMAIL[e.etat] ?? e.etat}<span className="text-encre-70"> à {e.destinataire}</span></p>
          <Link href={`/emails/${e.emailId}`} className="block truncate text-[13px] text-encre-70 underline decoration-filet underline-offset-4 hover:text-encre">« {e.objet} »</Link>
        </div>
      );
      break;
    case "relance":
      icone = e.etat === "fait" ? Check : CalendarClock;
      teinte = e.etat === "fait" ? "bg-emerald-600 text-white" : e.etat === "a_faire" ? "bg-signal text-white" : "border-2 border-dashed border-encre/30 bg-white text-encre-70";
      contenu = <CaseRelance e={e} periodeId={periodeId} cocher={cocher} aujourdhui={aujourdhui} />;
      break;
  }
  return (
    <li className={`relative flex gap-3 pb-4 ${futur && e.type !== "relance" ? "opacity-80" : ""}`}>
      <Pastille icone={icone} teinte={teinte} />
      <div className="flex min-w-0 flex-1 flex-col gap-0.5 pt-1 sm:flex-row sm:gap-3">
        <time dateTime={e.date} className={`w-24 shrink-0 text-[13px] font-semibold tabular-nums ${futur ? "text-encre-45" : "text-encre-70"}`}>{date(e.date)}</time>
        {contenu}
      </div>
    </li>
  );
}

function Frise({ annee, cocher, aujourdhui }: { annee: AnneeFil; cocher: Cocher; aujourdhui: string }) {
  const passes = annee.evenements.filter((e) => e.date <= aujourdhui);
  const avenir = annee.evenements.filter((e) => e.date > aujourdhui);
  return (
    <>
      {annee.notes.map((n) => <p key={n} className="mb-3 rounded-lg bg-fond px-3 py-2 text-[13px] text-encre-70">ℹ {n}</p>)}
      <ol className="relative before:absolute before:bottom-4 before:left-[15px] before:top-1 before:w-0.5 before:bg-filet">
        {passes.map((e) => <Ligne key={e.cle} e={e} periodeId={annee.periodeId} cocher={cocher} aujourdhui={aujourdhui} />)}
        {passes.length > 0 && avenir.length > 0 && (
          <li className="relative mb-4 flex items-center gap-3">
            <span className="relative z-10 grid h-6 w-8 place-items-center"><span className="size-3 rounded-full bg-signal ring-4 ring-signal/20" /></span>
            <span className="rounded-full bg-signal px-2.5 py-0.5 text-[12px] font-bold uppercase tracking-wider text-white">Aujourd&apos;hui · {date(aujourdhui)}</span>
          </li>
        )}
        {avenir.map((e) => <Ligne key={e.cle} e={e} periodeId={annee.periodeId} cocher={cocher} aujourdhui={aujourdhui} />)}
      </ol>
    </>
  );
}

export function FilContrat({ annees, cocher, aujourdhui }: { annees: AnneeFil[]; cocher: Cocher; aujourdhui: string }) {
  if (annees.length === 0) return null;
  const [actuelle, ...anciennes] = annees;
  return (
    <div className="rounded-2xl bg-white p-4 text-encre sm:p-5">
      <h3 className="text-[16px] font-bold">Fil du renouvellement</h3>
      <p className="mb-4 text-[13px] text-encre-70">
        Année du {date(actuelle.debut)} au {date(actuelle.echeance)} : e-mails automatiques, relances à faire (cochez-les une fois faites),
        devis et étapes, dans l&apos;ordre des dates.
      </p>
      <Frise annee={actuelle} cocher={cocher} aujourdhui={aujourdhui} />
      {anciennes.map((a) => (
        <details key={a.periodeId} className="mt-2 border-t border-filet pt-3">
          <summary className="cursor-pointer text-[14px] font-semibold">Année précédente : du {date(a.debut)} au {date(a.echeance)} ({a.evenements.length} repères)</summary>
          <div className="mt-3"><Frise annee={a} cocher={cocher} aujourdhui={aujourdhui} /></div>
        </details>
      ))}
    </div>
  );
}
