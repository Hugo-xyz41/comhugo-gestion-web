"use client";

import { Champ, Liste, ZoneTexte } from "@/components/formulaire";
import { STATUTS_CLIENT } from "@/lib/metier/libelles";
import { CadreFormulaire, Grille, type ActionFormulaire } from "./commun";

const OPTIONS_STATUT = Object.entries(STATUTS_CLIENT).map(([valeur, libelle]) => ({ valeur, libelle }));

export function FormulaireClient(props: {
  action: ActionFormulaire;
  initial: Record<string, string>;
  annuler: string;
  bouton: string;
}) {
  return (
    <CadreFormulaire {...props}>
      {(valeur, erreur) => (
        <>
          <Grille>
            <Champ libelle="Nom du client" name="nom" defaultValue={valeur("nom")} erreur={erreur("nom")} maxLength={200}
              aide="Entreprise, association ou particulier." required autoFocus />
            <Liste libelle="Statut" name="statut" defaultValue={valeur("statut") || "actif"} erreur={erreur("statut")}
              options={OPTIONS_STATUT} required />
          </Grille>
          <ZoneTexte libelle="Notes" name="notes" defaultValue={valeur("notes")} erreur={erreur("notes")} maxLength={5000} />
        </>
      )}
    </CadreFormulaire>
  );
}
