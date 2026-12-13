"use client";

import { Champ, ZoneTexte } from "@/components/formulaire";
import { CadreFormulaire, Grille, type ActionFormulaire } from "./commun";

/** Coordonnées de Com'Hugo, reprises dans les rapports PDF. */
export function FormulaireCoordonnees({ action, initial }: { action: ActionFormulaire; initial: Record<string, string> }) {
  return (
    <CadreFormulaire action={action} initial={initial} annuler="/regles" bouton="Enregistrer les coordonnées">
      {(valeur, erreur) => (
        <>
          <Grille>
            <Champ libelle="Nom de l'entreprise" name="nom" required defaultValue={valeur("nom")} erreur={erreur("nom")} maxLength={100} />
            <Champ libelle="Responsable" name="responsable" defaultValue={valeur("responsable")} erreur={erreur("responsable")} maxLength={100} autoComplete="name" />
          </Grille>
          <ZoneTexte libelle="Adresse" name="adresse" rows={2} defaultValue={valeur("adresse")} erreur={erreur("adresse")} maxLength={300} />
          <Grille>
            <Champ libelle="Téléphone" name="telephone" type="tel" defaultValue={valeur("telephone")} erreur={erreur("telephone")} maxLength={30} />
            <Champ libelle="E-mail" name="email" type="email" defaultValue={valeur("email")} erreur={erreur("email")} maxLength={200} />
          </Grille>
          <Grille>
            <Champ libelle="Site internet" name="site" defaultValue={valeur("site")} erreur={erreur("site")} maxLength={200} aide="Exemple : comhugo.xyz" />
            <Champ libelle="SIRET" name="siret" inputMode="numeric" defaultValue={valeur("siret")} erreur={erreur("siret")} maxLength={20} />
          </Grille>
        </>
      )}
    </CadreFormulaire>
  );
}
