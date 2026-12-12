"use client";

import { useActionState } from "react";
import { Alerte, BoutonEnvoi, Champ, ETAT_INITIAL } from "@/components/formulaire";
import { actionConnexion } from "../actions";

export function FormulaireConnexion() {
  const [etat, action] = useActionState(actionConnexion, ETAT_INITIAL);
  return (
    <form action={action} className="space-y-5">
      {etat.erreur && <Alerte>{etat.erreur}</Alerte>}
      <Champ libelle="Adresse e-mail" name="email" type="email" autoComplete="username" required autoFocus />
      <Champ libelle="Mot de passe" name="mot_de_passe" type="password" autoComplete="current-password" required />
      <div className="pt-1">
        <BoutonEnvoi enCours="Vérification…">Continuer</BoutonEnvoi>
      </div>
    </form>
  );
}
