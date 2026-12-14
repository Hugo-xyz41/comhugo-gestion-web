"use client";

import { useActionState } from "react";
import { Alerte, BoutonEnvoi, Champ, ETAT_INITIAL, Liste, type EtatFormulaire } from "@/components/formulaire";
import type { ActionFormulaire } from "./commun";
import { Grille } from "./commun";

/** Formulaires du rapport quotidien (étape 7). */

function Retour({ etat }: { etat: EtatFormulaire }) {
  if (etat.erreur) return <Alerte>{etat.erreur}</Alerte>;
  if (etat.message) return <Alerte type="succes">{etat.message}</Alerte>;
  return null;
}

/** Bouton qui lance une action (actualiser, m'envoyer le résumé) et affiche son résultat. */
export function BoutonRapport({ action, children, enCours, variante = "secondaire" }: {
  action: ActionFormulaire; children: React.ReactNode; enCours: string; variante?: "principal" | "secondaire" | "discret";
}) {
  const [etat, envoyer] = useActionState(action, ETAT_INITIAL);
  return (
    <form action={envoyer} className="flex flex-col items-start gap-2">
      <BoutonEnvoi enCours={enCours} variante={variante}>{children}</BoutonEnvoi>
      <Retour etat={etat} />
    </form>
  );
}

export function FormulaireReglagesRapport({ action, initial, adresseParDefaut }: {
  action: ActionFormulaire; initial: Record<string, string>; adresseParDefaut: string | null;
}) {
  const [etat, envoyer] = useActionState(action, ETAT_INITIAL);
  const valeur = (c: string) => etat.valeurs?.[c] ?? initial[c] ?? "";
  return (
    <form action={envoyer} key={etat.tentative ?? 0} className="space-y-5" noValidate>
      <Retour etat={etat} />
      <Grille>
        <Liste libelle="Heure du rapport (Paris)" name="heure" defaultValue={valeur("heure")} erreur={etat.champs?.heure}
          options={Array.from({ length: 24 }, (_, h) => ({ valeur: String(h), libelle: `${h} h` }))}
          aide="Le serveur prépare le rapport une fois par jour, à partir de cette heure." />
        <Liste libelle="Résumé par e-mail" name="email" defaultValue={valeur("email")} erreur={etat.champs?.email}
          options={[{ valeur: "oui", libelle: "Oui, m'envoyer le résumé chaque jour" }, { valeur: "non", libelle: "Non, je le consulte dans l'application" }]} />
      </Grille>
      <Champ libelle="Adresse du résumé" name="destinataire" type="email" defaultValue={valeur("destinataire")} erreur={etat.champs?.destinataire}
        autoComplete="email" placeholder={adresseParDefaut ?? ""}
        aide={adresseParDefaut ? `Vide : ${adresseParDefaut} (adresse de copie de vos réglages d'envoi). Indiquez uniquement votre propre adresse.` : "Indiquez votre propre adresse."} />
      <BoutonEnvoi enCours="Enregistrement…">Enregistrer les réglages du rapport</BoutonEnvoi>
    </form>
  );
}
