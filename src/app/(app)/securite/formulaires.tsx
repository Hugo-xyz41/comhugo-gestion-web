"use client";

import { useActionState } from "react";
import { CodesSecours } from "@/components/codes-secours";
import { Alerte, BoutonEnvoi, Champ, ETAT_INITIAL } from "@/components/formulaire";
import { actionChangerMotDePasse, actionRegenererCodes } from "../actions";

function ChampCode() {
  return (
    <Champ
      libelle="Code à 6 chiffres de votre application"
      name="code"
      inputMode="numeric"
      autoComplete="one-time-code"
      pattern="[0-9 ]{6,7}"
      maxLength={7}
      placeholder="123456"
      className="font-mono tracking-[0.3em]"
      required
    />
  );
}

export function FormulaireMotDePasse() {
  const [etat, action] = useActionState(actionChangerMotDePasse, ETAT_INITIAL);
  return (
    <form action={action} className="space-y-5" key={etat.message ?? "formulaire"}>
      {etat.erreur && <Alerte>{etat.erreur}</Alerte>}
      {etat.message && <Alerte type="succes">{etat.message}</Alerte>}
      <Champ libelle="Mot de passe actuel" name="actuel" type="password" autoComplete="current-password" required />
      <Champ
        libelle="Nouveau mot de passe"
        name="nouveau"
        type="password"
        autoComplete="new-password"
        minLength={12}
        maxLength={128}
        aide="12 caractères minimum."
        required
      />
      <Champ libelle="Confirmation du nouveau mot de passe" name="confirmation" type="password" autoComplete="new-password" required />
      <ChampCode />
      <BoutonEnvoi enCours="Enregistrement…">Modifier le mot de passe</BoutonEnvoi>
    </form>
  );
}

export function FormulaireCodesSecours() {
  const [etat, action] = useActionState(actionRegenererCodes, ETAT_INITIAL);
  if (etat.codes) {
    return (
      <div className="space-y-4">
        <Alerte type="succes">
          Nouveaux codes générés : les anciens ne fonctionnent plus. Rangez ceux-ci maintenant, ils ne seront plus affichés.
        </Alerte>
        <CodesSecours codes={etat.codes} />
      </div>
    );
  }
  return (
    <form action={action} className="space-y-5">
      {etat.erreur && <Alerte>{etat.erreur}</Alerte>}
      <ChampCode />
      <BoutonEnvoi enCours="Génération…" variante="secondaire">
        Générer de nouveaux codes
      </BoutonEnvoi>
    </form>
  );
}
