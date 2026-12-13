"use client";

import { useFormStatus } from "react-dom";
import { iconeBouton, ICONES, Picto } from "./icones";

/** Éléments de formulaire communs, aux couleurs de Com'Hugo. */

export type EtatFormulaire = {
  erreur?: string;
  message?: string;
  codes?: string[];
  recommencer?: boolean;
  /** Erreurs par champ. */
  champs?: Record<string, string>;
  /** Valeurs saisies, réaffichées après une erreur (le navigateur vide le formulaire à chaque envoi). */
  valeurs?: Record<string, string>;
  /** Change à chaque réponse : force le réaffichage du formulaire avec les valeurs saisies. */
  tentative?: number;
};
export const ETAT_INITIAL: EtatFormulaire = {};

const STYLE_SAISIE =
  "block w-full rounded-lg border bg-surface px-3.5 text-[15px] text-encre outline-none transition placeholder:text-encre-45 focus:border-encre focus:ring-2 focus:ring-encre/10";

function Libelle({ pour, libelle, obligatoire }: { pour: string; libelle: string; obligatoire?: boolean }) {
  return (
    <label htmlFor={pour} className="block text-sm font-medium text-encre">
      {libelle}
      {obligatoire && <span className="text-signal"> *</span>}
    </label>
  );
}

function Aide({ id, aide, erreur }: { id: string; aide?: string; erreur?: string }) {
  if (erreur)
    return (
      <p id={id} className="text-[13px] font-medium leading-snug text-signal">
        {erreur}
      </p>
    );
  if (aide)
    return (
      <p id={id} className="text-[13px] leading-snug text-encre-45">
        {aide}
      </p>
    );
  return null;
}

type ProprietesChamp = React.InputHTMLAttributes<HTMLInputElement> & {
  libelle: string;
  aide?: string;
  erreur?: string;
  name: string;
};

export function Champ({ libelle, aide, erreur, name, className = "", required, ...attributs }: ProprietesChamp) {
  const idAide = aide || erreur ? `${name}-aide` : undefined;
  return (
    <div className="space-y-1.5">
      <Libelle pour={name} libelle={libelle} obligatoire={required} />
      <input
        id={name}
        name={name}
        required={required}
        aria-invalid={erreur ? true : undefined}
        aria-describedby={idAide}
        className={`${STYLE_SAISIE} h-11 ${erreur ? "border-signal" : "border-filet"} ${className}`}
        {...attributs}
      />
      {idAide && <Aide id={idAide} aide={aide} erreur={erreur} />}
    </div>
  );
}

type ProprietesZone = React.TextareaHTMLAttributes<HTMLTextAreaElement> & {
  libelle: string;
  aide?: string;
  erreur?: string;
  name: string;
};

export function ZoneTexte({ libelle, aide, erreur, name, required, ...attributs }: ProprietesZone) {
  const idAide = aide || erreur ? `${name}-aide` : undefined;
  return (
    <div className="space-y-1.5">
      <Libelle pour={name} libelle={libelle} obligatoire={required} />
      <textarea
        id={name}
        name={name}
        required={required}
        rows={4}
        aria-invalid={erreur ? true : undefined}
        aria-describedby={idAide}
        className={`${STYLE_SAISIE} py-2.5 leading-relaxed ${erreur ? "border-signal" : "border-filet"}`}
        {...attributs}
      />
      {idAide && <Aide id={idAide} aide={aide} erreur={erreur} />}
    </div>
  );
}

type ProprietesListe = React.SelectHTMLAttributes<HTMLSelectElement> & {
  libelle: string;
  aide?: string;
  erreur?: string;
  name: string;
  options: { valeur: string; libelle: string }[];
};

export function Liste({ libelle, aide, erreur, name, options, required, ...attributs }: ProprietesListe) {
  const idAide = aide || erreur ? `${name}-aide` : undefined;
  return (
    <div className="space-y-1.5">
      <Libelle pour={name} libelle={libelle} obligatoire={required} />
      <select
        id={name}
        name={name}
        required={required}
        aria-invalid={erreur ? true : undefined}
        aria-describedby={idAide}
        className={`${STYLE_SAISIE} h-11 ${erreur ? "border-signal" : "border-filet"}`}
        {...attributs}
      >
        {options.map((o) => (
          <option key={o.valeur} value={o.valeur}>
            {o.libelle}
          </option>
        ))}
      </select>
      {idAide && <Aide id={idAide} aide={aide} erreur={erreur} />}
    </div>
  );
}

export function BoutonEnvoi({
  children,
  enCours,
  variante = "principal",
  icone,
}: {
  children: React.ReactNode;
  enCours: string;
  variante?: "principal" | "secondaire" | "discret";
  /** Icône imposée ; par défaut, choisie d'après le texte du bouton. */
  icone?: keyof typeof ICONES | "aucune";
}) {
  const { pending } = useFormStatus();
  const I = icone === "aucune" ? null : icone ? ICONES[icone] : iconeBouton(children);
  const styles = {
    principal: "h-11 w-full bg-encre px-5 text-white hover:bg-encre/90 sm:w-auto",
    secondaire: "h-11 w-full border border-filet bg-surface px-5 text-encre hover:border-encre/40 sm:w-auto",
    discret: "h-9 border border-filet bg-surface px-3.5 text-sm text-encre-70 hover:border-encre/40 hover:text-encre",
  }[variante];
  return (
    <button
      type="submit"
      disabled={pending}
      className={`inline-flex items-center justify-center gap-2 rounded-lg text-[15px] font-semibold transition disabled:cursor-wait disabled:opacity-60 ${styles}`}
    >
      <Picto icone={pending ? ICONES.horloge : I} className={variante === "discret" ? "size-3.5" : "size-4"} />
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
