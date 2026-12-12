"use client";

import { Champ, ZoneTexte } from "@/components/formulaire";
import { CadreFormulaire, Grille, type ActionFormulaire } from "./commun";

export function FormulaireContact(props: {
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
            <Champ libelle="Prénom" name="prenom" defaultValue={valeur("prenom")} erreur={erreur("prenom")} maxLength={100} autoComplete="off" autoFocus />
            <Champ libelle="Nom" name="nom" defaultValue={valeur("nom")} erreur={erreur("nom")} maxLength={100} autoComplete="off" required />
            <Champ libelle="Fonction" name="fonction" defaultValue={valeur("fonction")} erreur={erreur("fonction")} maxLength={100}
              placeholder="Gérant, assistante…" />
            <Champ libelle="Téléphone" name="telephone" type="tel" defaultValue={valeur("telephone")} erreur={erreur("telephone")} maxLength={30} />
            <Champ libelle="E-mail principal" name="email" type="email" defaultValue={valeur("email")} erreur={erreur("email")} maxLength={254} />
            <Champ libelle="E-mail secondaire" name="email_secondaire" type="email" defaultValue={valeur("email_secondaire")}
              erreur={erreur("email_secondaire")} maxLength={254} />
          </Grille>
          <Champ libelle="Adresse" name="adresse" defaultValue={valeur("adresse")} erreur={erreur("adresse")} maxLength={255} />
          <div className="grid gap-5 sm:grid-cols-[9rem_1fr_1fr]">
            <Champ libelle="Code postal" name="code_postal" defaultValue={valeur("code_postal")} erreur={erreur("code_postal")} maxLength={10} />
            <Champ libelle="Ville" name="ville" defaultValue={valeur("ville")} erreur={erreur("ville")} maxLength={100} />
            <Champ libelle="Pays" name="pays" defaultValue={valeur("pays")} erreur={erreur("pays")} maxLength={100} placeholder="France" />
          </div>
          <ZoneTexte libelle="Notes" name="notes" defaultValue={valeur("notes")} erreur={erreur("notes")} maxLength={5000} />
        </>
      )}
    </CadreFormulaire>
  );
}
