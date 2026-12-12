"use client";

import { useFormStatus } from "react-dom";

/** Éléments de formulaire communs, aux couleurs de Com'Hugo. */

export type EtatFormulaire = { erreur?: string; message?: string; codes?: string[]; recommencer?: boolean };
export const ETAT_INITIAL: EtatFormulaire = {};

type ProprietesChamp = React.InputHTMLAttributes<HTMLInputElement> & { libelle: string; aide?: string; name: string };

export function Champ({ libelle, aide, name, className = "", ...attributs }: ProprietesChamp) {
  const idAide = aide ? `${name}-aide` : undefined;
  return (
    <div className="space-y-1.5">
      <label htmlFor={name} className="block text-sm font-medium text-encre">
        {libelle}
      </label>
      <input
        id={name}
        name={name}
        aria-describedby={idAide}
        className={`block h-11 w-full rounded-lg border border-filet bg-surface px-3.5 text-[15px] text-encre outline-none transition placeholder:text-encre-45 focus:border-encre focus:ring-2 focus:ring-encre/10 ${className}`}
        {...attributs}
      />
      {aide && (
        <p id={idAide} className="text-[13px] leading-snug text-encre-45">
          {aide}
        </p>
      )}
    </div>
  );
}

export function BoutonEnvoi({
  children,
  enCours,
  variante = "principal",
}: {
  children: React.ReactNode;
  enCours: string;
  variante?: "principal" | "secondaire";
}) {
  const { pending } = useFormStatus();
  const styles =
    variante === "principal"
      ? "bg-encre text-white hover:bg-encre/90"
      : "border border-filet bg-surface text-encre hover:border-encre/40";
  return (
    <button
      type="submit"
      disabled={pending}
      className={`inline-flex h-11 w-full items-center justify-center rounded-lg px-5 text-[15px] font-semibold transition disabled:cursor-wait disabled:opacity-60 sm:w-auto ${styles}`}
    >
      {pending ? enCours : children}
    </button>
  );
}

export function Alerte({ type = "erreur", children }: { type?: "erreur" | "succes" | "info"; children: React.ReactNode }) {
  const styles = {
    erreur: "border-signal bg-signal/5 text-encre",
    succes: "border-emerald-600 bg-emerald-50 text-encre",
    info: "border-encre/30 bg-fond text-encre",
  }[type];
  return (
    <div role={type === "erreur" ? "alert" : "status"} className={`rounded-lg border-l-4 px-4 py-3 text-sm leading-relaxed ${styles}`}>
      {children}
    </div>
  );
}
