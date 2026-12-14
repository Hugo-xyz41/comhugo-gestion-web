"use client";

import { Check, CircleCheck, PartyPopper, RefreshCw } from "lucide-react";
import { useActionState, useState } from "react";
import { useFormStatus } from "react-dom";
import { Alerte, Champ, ETAT_INITIAL, ZoneTexte, type EtatFormulaire } from "@/components/formulaire";
import type { ActionFormulaire } from "./commun";

/**
 * « Site entièrement mis à jour » : grande case à cocher animée ; une fois cochée, date et note apparaissent,
 * puis un bouton vert valide. Après validation : bandeau « Bravo ! » avec confettis (sans animation si
 * l'ordinateur demande de réduire les animations).
 */

const COULEURS = ["#e5293a", "#008a20", "#2271b1", "#7f54b3", "#f5b400", "#0e7490"];

function Confettis() {
  return (
    <span aria-hidden="true" className="pointer-events-none absolute left-9 top-1/2">
      {Array.from({ length: 22 }, (_, i) => {
        const angle = (i / 22) * 2 * Math.PI;
        const distance = 70 + (i % 3) * 30;
        return (
          <span
            key={i}
            className="absolute size-2 rounded-[2px] opacity-0 motion-safe:animate-[confetti_1s_ease-out_forwards]"
            style={{
              background: COULEURS[i % COULEURS.length],
              animationDelay: `${(i % 4) * 50}ms`,
              ["--x" as string]: `${Math.round(Math.cos(angle) * distance)}px`,
              ["--y" as string]: `${Math.round(Math.sin(angle) * distance)}px`,
              ["--r" as string]: `${i * 47}deg`,
            }}
          />
        );
      })}
    </span>
  );
}

function Bravo({ message }: { message: string }) {
  return (
    <div role="status" className="relative rounded-2xl bg-emerald-600 px-5 py-4 text-white motion-safe:animate-[pop_450ms_ease-out]">
      <div className="flex items-center gap-3">
        <PartyPopper aria-hidden="true" className="size-8 shrink-0" />
        <div>
          <p className="text-lg font-semibold">Bravo !</p>
          <p className="text-sm text-white/90">{message}</p>
        </div>
      </div>
      <Confettis />
    </div>
  );
}

function BoutonValider() {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-6 text-[15px] font-semibold text-white shadow-sm transition hover:bg-emerald-700 hover:shadow-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-700 disabled:opacity-60 sm:w-auto"
    >
      {pending ? <RefreshCw aria-hidden="true" className="size-5 animate-spin" /> : <Check aria-hidden="true" className="size-5" />}
      {pending ? "Enregistrement…" : "Valider la mise à jour"}
    </button>
  );
}

function Saisie({ etat, aujourdhui }: { etat: EtatFormulaire; aujourdhui: string }) {
  const reussi = Boolean(etat.message);
  const [coche, setCoche] = useState(!reussi && etat.valeurs?.confirme === "oui");
  const erreurCase = etat.champs?.confirme;
  return (
    <>
      <label
        className={`group relative flex cursor-pointer select-none items-center gap-4 rounded-2xl border-2 px-5 py-5 transition-all focus-within:ring-2 focus-within:ring-emerald-600 focus-within:ring-offset-2 ${
          coche
            ? "border-emerald-600 bg-emerald-50 shadow-[0_0_0_4px_rgb(5_150_105/0.15)]"
            : `${erreurCase ? "border-signal" : "border-dashed border-encre/30"} bg-surface hover:-translate-y-0.5 hover:border-emerald-600 hover:bg-emerald-50/60 hover:shadow-md`
        }`}
      >
        <input type="checkbox" name="confirme" value="oui" checked={coche} onChange={(e) => setCoche(e.target.checked)} className="sr-only" />
        <span className={`grid size-14 shrink-0 place-items-center rounded-full transition-colors ${coche ? "bg-emerald-600 text-white" : "bg-fond text-encre group-hover:bg-emerald-100 group-hover:text-emerald-700"}`}>
          {coche ? (
            <CircleCheck aria-hidden="true" className="size-8 motion-safe:animate-[pop_400ms_ease-out]" />
          ) : (
            <RefreshCw aria-hidden="true" className="size-7 motion-safe:group-hover:animate-spin" />
          )}
        </span>
        <span className="min-w-0 flex-1">
          <span className={`block text-lg font-semibold ${coche ? "text-emerald-800" : ""}`}>{coche ? "Site entièrement mis à jour !" : "Site entièrement mis à jour"}</span>
          <span className="block text-[13px] text-encre-70">
            {coche ? "Ajoutez une note si besoin, puis validez." : "Cliquez ici quand WordPress, le thème et les extensions sont à jour."}
          </span>
        </span>
        <span className={`grid size-8 shrink-0 place-items-center rounded-lg border-2 transition-colors ${coche ? "border-emerald-600 bg-emerald-600 text-white" : "border-encre/30 bg-surface"}`}>
          {coche && <Check aria-hidden="true" className="size-5 motion-safe:animate-[pop_300ms_ease-out]" />}
        </span>
      </label>
      {erreurCase && <p className="text-sm text-signal">{erreurCase}</p>}
      {coche && (
        <div className="space-y-4 rounded-2xl border border-emerald-200 bg-emerald-50/40 px-5 py-4 motion-safe:animate-[apparition_250ms_ease-out]">
          <div className="max-w-xs">
            <Champ libelle="Date de la mise à jour" name="date" type="date" max={aujourdhui} defaultValue={reussi ? aujourdhui : (etat.valeurs?.date ?? aujourdhui)} erreur={etat.champs?.date} />
          </div>
          <ZoneTexte libelle="Note (facultative)" name="note" rows={3} maxLength={2000} defaultValue={reussi ? "" : (etat.valeurs?.note ?? "")} erreur={etat.champs?.note}
            placeholder="Ex. : WordPress 6.7.1, Divi 4.27, 12 extensions ; WooCommerce reporté (incompatibilité à vérifier)." />
          <BoutonValider />
        </div>
      )}
    </>
  );
}

export function FormulaireMiseAJour({ action, aujourdhui }: { action: ActionFormulaire; aujourdhui: string }) {
  const [etat, envoyer] = useActionState(action, ETAT_INITIAL);
  return (
    <form action={envoyer} className="space-y-4" noValidate>
      {etat.message && <Bravo key={etat.tentative} message={etat.message} />}
      {etat.erreur && <Alerte>{etat.erreur}</Alerte>}
      <Saisie key={etat.tentative ?? 0} etat={etat} aujourdhui={aujourdhui} />
    </form>
  );
}
