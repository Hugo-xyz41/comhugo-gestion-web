"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { Alerte, BoutonEnvoi, Champ, ETAT_INITIAL } from "@/components/formulaire";
import { actionCode } from "../../actions";

export function FormulaireCode() {
  const [etat, action] = useActionState(actionCode, ETAT_INITIAL);
  const [secours, setSecours] = useState(false);

  if (etat.recommencer) {
    return (
      <div className="space-y-5">
        <Alerte>{etat.erreur}</Alerte>
        <Link href="/connexion" className="inline-flex h-11 items-center rounded-lg bg-encre px-5 text-[15px] font-semibold text-white">
          Recommencer la connexion
        </Link>
      </div>
    );
  }

  return (
    <form action={action} className="space-y-5">
      {etat.erreur && <Alerte>{etat.erreur}</Alerte>}
      {secours ? (
        <Champ
          key="secours"
          libelle="Code de secours"
          name="code"
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          placeholder="abcde-fghij"
          aide="Chaque code de secours ne fonctionne qu'une seule fois."
          required
          autoFocus
        />
      ) : (
        <Champ
          key="code"
          libelle="Code à 6 chiffres"
          name="code"
          inputMode="numeric"
          autoComplete="one-time-code"
          pattern="[0-9 ]{6,7}"
          maxLength={7}
          placeholder="123456"
          className="font-mono text-lg tracking-[0.3em]"
          required
          autoFocus
        />
      )}
      <div className="flex flex-col-reverse items-stretch gap-4 pt-1 sm:flex-row sm:items-center sm:justify-between">
        <button
          type="button"
          onClick={() => setSecours(!secours)}
          className="text-left text-sm font-medium text-encre-70 underline decoration-filet underline-offset-4 hover:text-encre"
        >
          {secours ? "Utiliser le code de l'application" : "Téléphone indisponible ? Code de secours"}
        </button>
        <BoutonEnvoi enCours="Vérification…">Se connecter</BoutonEnvoi>
      </div>
    </form>
  );
}
