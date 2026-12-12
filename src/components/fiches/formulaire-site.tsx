"use client";

import { Champ, Liste, ZoneTexte } from "@/components/formulaire";
import { TYPES_DEBUT } from "@/lib/metier/libelles";
import { CadreFormulaire, Grille, type ActionFormulaire } from "./commun";

const OPTIONS_DEBUT = [{ valeur: "", libelle: "—" }, ...Object.entries(TYPES_DEBUT).map(([valeur, libelle]) => ({ valeur, libelle }))];

export function FormulaireSite(props: {
  action: ActionFormulaire;
  initial: Record<string, string>;
  annuler: string;
  bouton: string;
  contacts: { valeur: string; libelle: string }[];
}) {
  const { contacts, ...cadre } = props;
  return (
    <CadreFormulaire {...cadre}>
      {(valeur, erreur) => (
        <>
          <Grille>
            <Champ libelle="Nom du site" name="nom" defaultValue={valeur("nom")} erreur={erreur("nom")} maxLength={200}
              placeholder="Site vitrine, boutique…" required autoFocus />
            <Champ libelle="Adresse du site" name="url" type="text" inputMode="url" defaultValue={valeur("url")} erreur={erreur("url")}
              maxLength={500} placeholder="https://www.exemple.fr" autoComplete="off" spellCheck={false} required />
          </Grille>
          <Liste libelle="Contact principal" name="contact_principal" defaultValue={valeur("contact_principal")}
            erreur={erreur("contact_principal")} options={[{ valeur: "", libelle: "Aucun" }, ...contacts]}
            aide={contacts.length === 0 ? "Ajoutez d'abord un contact à ce client pour pouvoir le choisir ici." : undefined} />
          <Grille>
            <Liste libelle="Création ou reprise" name="type_debut" defaultValue={valeur("type_debut")} erreur={erreur("type_debut")}
              options={OPTIONS_DEBUT} aide="Site créé par Com'Hugo, ou repris d'un autre prestataire." />
            <Champ libelle="Date de création ou de reprise" name="date_debut" type="date" min="1990-01-01" max="2100-12-31"
              defaultValue={valeur("date_debut")} erreur={erreur("date_debut")} />
          </Grille>
          <ZoneTexte libelle="Notes" name="notes" defaultValue={valeur("notes")} erreur={erreur("notes")} maxLength={5000} />
        </>
      )}
    </CadreFormulaire>
  );
}
