"use client";

import { useActionState, useState } from "react";
import { useFormStatus } from "react-dom";
import { Alerte, BoutonEnvoi, Champ, ETAT_INITIAL, Liste, ZoneTexte, type EtatFormulaire } from "@/components/formulaire";
import { BASES_LEGALES, RAISONS_OPPOSITION, STATUTS_PROSPECT } from "@/lib/metier/libelles";
import type { ActionFormulaire } from "./commun";
import { CadreFormulaire, Grille } from "./commun";

const STATUTS_SAISIS = ["a_contacter", "contacte", "interesse", "devis_envoye", "perdu"] as const;
const optionsStatut = STATUTS_SAISIS.map((s) => ({ valeur: s, libelle: STATUTS_PROSPECT[s] }));
const options = (o: Record<string, string>) => Object.entries(o).map(([valeur, libelle]) => ({ valeur, libelle }));

export function FormulaireProspect({ action, initial, annuler, bouton }: { action: ActionFormulaire; initial: Record<string, string>; annuler: string; bouton: string }) {
  return (
    <CadreFormulaire action={action} initial={initial} annuler={annuler} bouton={bouton}>
      {(valeur, erreur) => (
        <>
          <Grille>
            <Champ libelle="Entreprise" name="entreprise" required maxLength={200} defaultValue={valeur("entreprise")} erreur={erreur("entreprise")} autoComplete="off" />
            <Champ libelle="Activité" name="activite" maxLength={150} defaultValue={valeur("activite")} erreur={erreur("activite")} placeholder="Boulangerie, cabinet d'avocats…" autoComplete="off" />
          </Grille>
          <Grille>
            <Champ libelle="Prénom du contact" name="prenom" maxLength={100} defaultValue={valeur("prenom")} erreur={erreur("prenom")} autoComplete="off" />
            <Champ libelle="Nom du contact" name="nom" maxLength={100} defaultValue={valeur("nom")} erreur={erreur("nom")} autoComplete="off" />
          </Grille>
          <Grille>
            <Champ libelle="Fonction" name="fonction" maxLength={100} defaultValue={valeur("fonction")} erreur={erreur("fonction")} autoComplete="off" />
            <Champ libelle="Ville" name="ville" maxLength={100} defaultValue={valeur("ville")} erreur={erreur("ville")} autoComplete="off" />
          </Grille>
          <Grille>
            <Champ libelle="E-mail professionnel" name="email" type="email" defaultValue={valeur("email")} erreur={erreur("email")} autoComplete="off" />
            <Champ libelle="Téléphone" name="telephone" type="tel" defaultValue={valeur("telephone")} erreur={erreur("telephone")} autoComplete="off" />
          </Grille>
          <Grille>
            <Champ libelle="Site actuel" name="site" defaultValue={valeur("site")} erreur={erreur("site")} placeholder="www.exemple.fr" autoComplete="off" />
            <Champ libelle="Technologie du site" name="technologie" maxLength={150} defaultValue={valeur("technologie")} erreur={erreur("technologie")} placeholder="WordPress, Wix, aucun site…" autoComplete="off" />
          </Grille>
          <fieldset className="space-y-5 rounded-xl border border-filet p-4">
            <legend className="px-1 text-sm font-semibold">Informations RGPD (obligatoires)</legend>
            <Grille>
              <Champ libelle="Provenance de l'information" name="provenance" required maxLength={255} defaultValue={valeur("provenance")} erreur={erreur("provenance")}
                placeholder="Site de l'entreprise, salon, recommandation…" autoComplete="off" />
              <Champ libelle="Date de collecte" name="collecte" type="date" required defaultValue={valeur("collecte")} erreur={erreur("collecte")} />
            </Grille>
            <Liste libelle="Base légale" name="base_legale" defaultValue={valeur("base_legale")} erreur={erreur("base_legale")} options={options(BASES_LEGALES)}
              aide="Un professionnel peut être prospecté par e-mail sans accord préalable si le message concerne son activité, à condition de pouvoir s'y opposer (phrase « STOP » ajoutée d'office)." />
          </fieldset>
          <Grille>
            <Liste libelle="Statut" name="statut" defaultValue={valeur("statut")} erreur={erreur("statut")} options={optionsStatut} />
            <Champ libelle="Premier contact le" name="premier_contact" type="date" defaultValue={valeur("premier_contact")} erreur={erreur("premier_contact")}
              aide="Rempli tout seul au premier e-mail envoyé d'ici. À indiquer si vous l'avez contacté autrement : les relances partent de cette date." />
          </Grille>
          <ZoneTexte libelle="Notes" name="notes" defaultValue={valeur("notes")} erreur={erreur("notes")} />
        </>
      )}
    </CadreFormulaire>
  );
}

function Retour({ etat }: { etat: EtatFormulaire }) {
  if (etat.erreur) return <Alerte>{etat.erreur}</Alerte>;
  if (etat.message) return <Alerte type="succes">{etat.message}</Alerte>;
  return null;
}

/** Changement rapide du statut. */
export function FormulaireStatut({ action, statut }: { action: ActionFormulaire; statut: string }) {
  const [etat, envoyer] = useActionState(action, ETAT_INITIAL);
  return (
    <form action={envoyer} key={etat.tentative ?? 0} className="space-y-2">
      <div className="flex flex-wrap items-end gap-2">
        <div className="min-w-56 flex-1">
          <Liste libelle="Statut" name="statut" defaultValue={statut} options={optionsStatut} />
        </div>
        <BoutonEnvoi enCours="…" variante="secondaire">Enregistrer</BoutonEnvoi>
      </div>
      {etat.erreur && <p className="text-[13px] font-medium text-signal">{etat.erreur}</p>}
    </form>
  );
}

function BoutonConfirmer({ children, danger }: { children: React.ReactNode; danger?: boolean }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" name="confirmation" value="oui" disabled={pending}
      className={`inline-flex h-11 items-center justify-center rounded-lg px-5 text-[15px] font-semibold text-white transition disabled:opacity-60 ${danger ? "bg-signal hover:bg-signal/90" : "bg-encre hover:bg-encre/90"}`}>
      {pending ? "…" : children}
    </button>
  );
}

/** Action importante en deux temps : bouton, puis encadré de confirmation (avec champs éventuels). */
export function ActionConfirmee({
  action,
  bouton,
  question,
  confirmer,
  danger,
  children,
  variante = "secondaire",
}: {
  action: ActionFormulaire;
  bouton: string;
  question: React.ReactNode;
  confirmer: string;
  danger?: boolean;
  children?: React.ReactNode;
  variante?: "secondaire" | "discret";
}) {
  const [etat, envoyer] = useActionState(action, ETAT_INITIAL);
  const [ouvert, setOuvert] = useState(false);
  if (etat.message) return <Alerte type="succes">{etat.message}</Alerte>;
  if (!ouvert && !etat.erreur)
    return (
      <button type="button" onClick={() => setOuvert(true)}
        className={`inline-flex items-center justify-center rounded-lg border border-filet bg-surface font-semibold transition hover:border-encre/40 ${
          variante === "discret" ? "h-9 px-3.5 text-sm text-encre-70 hover:text-encre" : "h-11 px-5 text-[15px] text-encre"
        }`}>
        {bouton}
      </button>
    );
  return (
    <form action={envoyer} key={etat.tentative ?? 0} className={`w-full space-y-3 rounded-xl border-2 p-4 ${danger ? "border-signal bg-signal/5" : "border-encre/30 bg-fond"}`}>
      <Retour etat={etat} />
      <div className="text-[15px] leading-relaxed">{question}</div>
      {children}
      <div className="flex flex-wrap gap-2">
        <BoutonConfirmer danger={danger}>{confirmer}</BoutonConfirmer>
        <button type="button" onClick={() => setOuvert(false)} className="h-11 rounded-lg px-4 text-[15px] font-medium text-encre-70 hover:text-encre">
          Annuler
        </button>
      </div>
    </form>
  );
}

export function ChampsOpposition({ avecDomaine }: { avecDomaine: string | null }) {
  return (
    <div className="space-y-3">
      <Liste libelle="Motif" name="raison" defaultValue="reponse_stop" options={options(RAISONS_OPPOSITION).filter((o) => o.valeur !== "manuel")} />
      {avecDomaine && (
        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" name="domaine" value="oui" className="mt-1" />
          <span>Bloquer aussi tout le domaine <strong>@{avecDomaine}</strong> (toute l&apos;entreprise)</span>
        </label>
      )}
      <Champ libelle="Note (facultatif)" name="note" maxLength={500} autoComplete="off" />
    </div>
  );
}

export function FormulaireAjoutOpposition({ action }: { action: ActionFormulaire }) {
  const [etat, envoyer] = useActionState(action, ETAT_INITIAL);
  return (
    <form action={envoyer} key={etat.tentative ?? 0} className="space-y-4" noValidate>
      <Retour etat={etat} />
      <Grille>
        <Champ libelle="Adresse e-mail ou domaine" name="valeur" required defaultValue={etat.valeurs?.valeur ?? ""} erreur={etat.champs?.valeur}
          placeholder="nom@exemple.fr ou exemple.fr" autoComplete="off" />
        <Liste libelle="Motif" name="raison" defaultValue={etat.valeurs?.raison ?? "demande"} erreur={etat.champs?.raison} options={options(RAISONS_OPPOSITION)} />
      </Grille>
      <Champ libelle="Note (facultatif)" name="note" maxLength={500} defaultValue={etat.valeurs?.note ?? ""} autoComplete="off" />
      <BoutonEnvoi enCours="Ajout…">Ajouter à la liste d&apos;opposition</BoutonEnvoi>
    </form>
  );
}

export function FormulaireReglagesProspection({ action, initial }: { action: ActionFormulaire; initial: string }) {
  const [etat, envoyer] = useActionState(action, ETAT_INITIAL);
  return (
    <form action={envoyer} key={etat.tentative ?? 0} className="space-y-4" noValidate>
      <Retour etat={etat} />
      <Champ libelle="Relances (jours après le premier contact)" name="relances" defaultValue={etat.valeurs?.relances ?? initial} erreur={etat.champs?.relances}
        aide="Exemple : 7, 15, 30 — trois relances au maximum, puis plus rien." autoComplete="off" />
      <BoutonEnvoi enCours="Enregistrement…">Enregistrer les relances</BoutonEnvoi>
    </form>
  );
}
