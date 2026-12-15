"use client";

import Link from "next/link";
import { CircleCheck, Mail, RefreshCw, TriangleAlert, X } from "lucide-react";
import { useState, useTransition } from "react";
import type { ApercuEmailMaj } from "@/lib/metier/mises-a-jour";

/**
 * Bouton « Fait » d'un site de la tournée : une confirmation (destinataire, copie), puis la mise à jour est notée aujourd'hui
 * et l'e-mail « Votre site web a été mis à jour » part au client. Sans contact e-mail, on peut seulement noter la mise à jour.
 */

type Retour = { erreur?: string; message?: string; emailId?: string };

export function BoutonFaitTournee({ siteNom, apercu, envoyer, noterSansEmail }: {
  siteNom: string;
  apercu: ApercuEmailMaj;
  envoyer: () => Promise<Retour>;
  noterSansEmail: () => Promise<Retour>;
}) {
  const [ouvert, setOuvert] = useState(false);
  const [retour, setRetour] = useState<Retour | null>(null);
  const [enCours, demarrer] = useTransition();
  const lancer = (action: () => Promise<Retour>) =>
    demarrer(async () => {
      try {
        setRetour(await action());
      } catch {
        setRetour({ erreur: "La connexion a échoué : rechargez la page pour vérifier avant de réessayer." });
      }
      setOuvert(false);
    });

  if (apercu.dejaAujourdhui || retour?.message)
    return (
      <div className="space-y-1 text-sm">
        <p className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-2 font-bold text-white"><CircleCheck aria-hidden="true" className="size-4" />Fait aujourd&apos;hui</p>
        {retour?.message && <p className="max-w-64 text-[12.5px] text-encre-70">{retour.message}</p>}
        {retour?.emailId && <Link href={`/emails/${retour.emailId}`} className="block text-[12.5px] font-semibold underline underline-offset-4">Voir l&apos;e-mail</Link>}
      </div>
    );

  return (
    <div className="space-y-2">
      {!ouvert && (
        <button type="button" onClick={() => setOuvert(true)} disabled={enCours}
          className="inline-flex h-11 items-center gap-2 rounded-xl bg-emerald-600 px-4 text-sm font-bold text-white shadow-sm transition hover:bg-emerald-700 disabled:opacity-60">
          <CircleCheck aria-hidden="true" className="size-5" />Fait
        </button>
      )}
      {ouvert && (
        <div role="dialog" aria-label={`Confirmer la mise à jour de ${siteNom}`} className="w-72 space-y-2 rounded-2xl border-2 border-emerald-600 bg-surface p-3 text-sm shadow-md">
          {apercu.pret ? (
            <>
              <p className="flex items-center gap-1.5 font-bold"><Mail aria-hidden="true" className="size-4 text-emerald-700" />{siteNom} entièrement mis à jour ?</p>
              <p className="text-encre-70">
                La mise à jour est notée aujourd&apos;hui et l&apos;e-mail « Votre site web a été mis à jour » part à <strong className="text-encre">{apercu.destinataire}</strong>
                {apercu.copie ? <>, copie à {apercu.copie}</> : null}.
              </p>
              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={() => lancer(envoyer)} disabled={enCours}
                  className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-emerald-600 px-3 font-bold text-white hover:bg-emerald-700 disabled:opacity-60">
                  {enCours ? <RefreshCw aria-hidden="true" className="size-4 animate-spin" /> : <CircleCheck aria-hidden="true" className="size-4" />}
                  {enCours ? "Envoi…" : "Oui, valider et envoyer"}
                </button>
                <button type="button" onClick={() => setOuvert(false)} disabled={enCours} className="inline-flex h-10 items-center gap-1 px-2 font-semibold text-encre-70 hover:text-encre">
                  <X aria-hidden="true" className="size-4" />Annuler
                </button>
              </div>
            </>
          ) : (
            <>
              <p className="font-bold">E-mail impossible : {apercu.raison}</p>
              <p className="text-encre-70">Vous pouvez seulement noter la mise à jour d&apos;aujourd&apos;hui, sans e-mail.</p>
              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={() => lancer(noterSansEmail)} disabled={enCours}
                  className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-encre px-3 font-bold text-white disabled:opacity-60">
                  {enCours ? "Enregistrement…" : "Noter sans e-mail"}
                </button>
                <button type="button" onClick={() => setOuvert(false)} className="h-10 px-2 font-semibold text-encre-70 hover:text-encre">Annuler</button>
              </div>
            </>
          )}
        </div>
      )}
      {retour?.erreur && (
        <p role="alert" className="flex max-w-72 items-start gap-1.5 rounded-lg bg-signal px-3 py-2 text-[12.5px] font-semibold text-white">
          <TriangleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" />{retour.erreur}
        </p>
      )}
    </div>
  );
}
