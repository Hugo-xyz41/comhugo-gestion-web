"use client";

import Link from "next/link";
import { CircleCheck, Mail, PartyPopper, RefreshCw, TriangleAlert, X } from "lucide-react";
import { useState, useTransition } from "react";

/**
 * Gros bouton du haut de la fiche d'un site : « Site entièrement mis à jour ».
 * Un clic ouvre une confirmation (destinataire, copie) ; « Oui, valider et envoyer » note la mise à jour d'aujourd'hui
 * et envoie l'e-mail HTML « Votre site web a été mis à jour » au client, avec Hugo en copie.
 * Les autres adresses du client (adresse secondaire, autres contacts) peuvent être cochées pour recevoir l'e-mail aussi.
 */

type Apercu =
  | { pret: true; destinataire: string; nom: string; copie: string | null; autres: { email: string; libelle: string }[]; dejaAujourdhui: boolean }
  | { pret: false; raison: string; dejaAujourdhui: boolean };
type Retour = { erreur?: string; message?: string; emailId?: string };

export function BoutonMiseAJourEmail({ apercu, action }: { apercu: Apercu; action: (autres: string[]) => Promise<Retour> }) {
  const [ouvert, setOuvert] = useState(false);
  const [autres, setAutres] = useState<string[]>([]);
  const basculer = (email: string, oui: boolean) => setAutres((l) => (oui ? [...l, email] : l.filter((x) => x !== email)));
  const [retour, setRetour] = useState<Retour | null>(null);
  const [enCours, demarrer] = useTransition();
  const fait = apercu.dejaAujourdhui || Boolean(retour?.message);

  const valider = () =>
    demarrer(async () => {
      try {
        setRetour(await action(autres));
      } catch {
        setRetour({ erreur: "La connexion a échoué : rien n'a été confirmé. Rechargez la page pour vérifier avant de réessayer." });
      }
      setOuvert(false);
    });

  return (
    <section aria-label="Site entièrement mis à jour" className="space-y-3">
      <div className={`flex flex-wrap items-center gap-4 rounded-3xl px-5 py-4 shadow-[0_8px_24px_rgb(5_150_105/0.25)] sm:px-6 ${fait ? "bg-emerald-50 ring-2 ring-emerald-600" : "bg-emerald-600 text-white"}`}>
        <span className={`grid size-14 shrink-0 place-items-center rounded-2xl ${fait ? "bg-emerald-600 text-white" : "bg-white/15"}`}>
          {fait ? <CircleCheck aria-hidden="true" className="size-8" /> : <RefreshCw aria-hidden="true" className="size-7" />}
        </span>
        <div className="min-w-0 flex-1">
          <p className={`text-xl font-bold ${fait ? "text-emerald-800" : ""}`}>{fait ? "Site entièrement mis à jour aujourd'hui ✓" : "Site entièrement mis à jour ?"}</p>
          <p className={`text-sm ${fait ? "text-emerald-900/80" : "text-white/90"}`}>
            {fait
              ? "La mise à jour est notée et l'e-mail « Votre site web a été mis à jour » est parti au client."
              : apercu.pret
                ? <>Un clic note la mise à jour d&apos;aujourd&apos;hui et envoie l&apos;e-mail « Votre site web a été mis à jour » à <strong>{apercu.nom || apercu.destinataire}</strong>{apercu.copie ? ", vous en copie" : ""}.</>
                : <>Bouton indisponible : {apercu.raison}</>}
          </p>
        </div>
        {!fait && (
          <button type="button" onClick={() => setOuvert(true)} disabled={!apercu.pret || enCours}
            className="inline-flex h-14 items-center gap-2 rounded-2xl bg-white px-6 text-[16px] font-bold text-emerald-800 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white disabled:translate-y-0 disabled:opacity-60">
            <CircleCheck aria-hidden="true" className="size-6" />
            Site entièrement mis à jour
          </button>
        )}
      </div>

      {ouvert && apercu.pret && (
        <div role="dialog" aria-label="Confirmer l'envoi" className="rounded-2xl border-2 border-emerald-600 bg-surface px-5 py-4 shadow-md motion-safe:animate-[apparition_200ms_ease-out]">
          <p className="flex items-center gap-2 text-[16px] font-bold"><Mail aria-hidden="true" className="size-5 text-emerald-700" />Confirmer la mise à jour et l&apos;envoi ?</p>
          <ul className="mt-2 space-y-1 text-sm text-encre-70">
            <li>✓ Le site est noté <strong className="text-encre">entièrement mis à jour aujourd&apos;hui</strong>.</li>
            <li>✓ L&apos;e-mail HTML part à <strong className="text-encre">{apercu.destinataire}</strong>{apercu.nom ? ` (${apercu.nom})` : ""}{autres.length ? <>, et en copie à <strong className="text-encre">{autres.join(", ")}</strong></> : null}.</li>
            <li>✓ Copie à <strong className="text-encre">{apercu.copie ?? "personne (votre adresse est déjà la destinataire, ou aucune adresse de copie n'est réglée)"}</strong>.</li>
          </ul>
          {apercu.autres.length > 0 && (
            <fieldset className="mt-3 rounded-xl border border-filet px-4 py-3">
              <legend className="px-1 text-sm font-semibold">Envoyer aussi à (même client) :</legend>
              <ul className="space-y-1.5">
                {apercu.autres.map((a) => (
                  <li key={a.email}>
                    <label className="flex cursor-pointer items-center gap-2 text-sm">
                      <input type="checkbox" className="size-4 accent-emerald-600" checked={autres.includes(a.email)} onChange={(e) => basculer(a.email, e.target.checked)} disabled={enCours} />
                      <span><strong>{a.email}</strong> <span className="text-encre-70">· {a.libelle}</span></span>
                    </label>
                  </li>
                ))}
              </ul>
            </fieldset>
          )}
          <div className="mt-4 flex flex-wrap gap-2">
            <button type="button" onClick={valider} disabled={enCours}
              className="inline-flex h-11 items-center gap-2 rounded-xl bg-emerald-600 px-5 text-sm font-bold text-white hover:bg-emerald-700 disabled:opacity-60">
              {enCours ? <RefreshCw aria-hidden="true" className="size-4 animate-spin" /> : <CircleCheck aria-hidden="true" className="size-4" />}
              {enCours ? "Envoi en cours…" : "Oui, valider et envoyer"}
            </button>
            <button type="button" onClick={() => setOuvert(false)} disabled={enCours}
              className="inline-flex h-11 items-center gap-2 rounded-xl border border-filet px-4 text-sm font-semibold text-encre-70 hover:text-encre">
              <X aria-hidden="true" className="size-4" />Annuler
            </button>
          </div>
        </div>
      )}

      {retour?.message && (
        <div role="status" className="flex flex-wrap items-center gap-3 rounded-2xl bg-emerald-600 px-5 py-3 text-white motion-safe:animate-[pop_450ms_ease-out]">
          <PartyPopper aria-hidden="true" className="size-7 shrink-0" />
          <p className="min-w-0 flex-1 text-sm font-semibold">Bravo ! {retour.message}</p>
          {retour.emailId && <Link href={`/emails/${retour.emailId}`} className="rounded-lg bg-white/15 px-3 py-1.5 text-sm font-semibold hover:bg-white/25">Voir l&apos;e-mail</Link>}
        </div>
      )}
      {retour?.erreur && (
        <div role="alert" className="flex flex-wrap items-center gap-3 rounded-2xl bg-signal px-5 py-3 text-white">
          <TriangleAlert aria-hidden="true" className="size-6 shrink-0" />
          <p className="min-w-0 flex-1 text-sm font-semibold">{retour.erreur}</p>
          {retour.emailId && <Link href={`/emails/${retour.emailId}`} className="rounded-lg bg-white/15 px-3 py-1.5 text-sm font-semibold hover:bg-white/25">Ouvrir l&apos;e-mail</Link>}
        </div>
      )}
    </section>
  );
}
