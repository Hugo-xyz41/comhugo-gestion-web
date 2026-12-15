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

/** Réglage des alertes de surveillance des sites (e-mail à Hugo seul). */
export function FormulaireReglagesSurveillance({ action, initial }: { action: ActionFormulaire; initial: string }) {
  const [etat, envoyer] = useActionState(action, ETAT_INITIAL);
  return (
    <form action={envoyer} key={etat.tentative ?? 0} className="space-y-5" noValidate>
      <Retour etat={etat} />
      <Liste libelle="Alerte par e-mail" name="alertes" defaultValue={etat.valeurs?.alertes ?? initial} erreur={etat.champs?.alertes}
        options={[{ valeur: "oui", libelle: "Oui, me prévenir dès qu'un site tombe ou semble piraté" }, { valeur: "non", libelle: "Non, je consulte la page Surveillance et le rapport" }]}
        aide="L'alerte part à l'adresse du rapport quotidien, une seule fois par incident, puis un message quand le site revient." />
      <BoutonEnvoi enCours="Enregistrement…">Enregistrer le réglage de surveillance</BoutonEnvoi>
    </form>
  );
}

/** Envoi automatique des e-mails de fin de contrat (au client, Hugo en copie). */
export function FormulaireFinContrat({ action, initial }: { action: ActionFormulaire; initial: Record<string, string> }) {
  const [etat, envoyer] = useActionState(action, ETAT_INITIAL);
  const valeur = (c: string) => etat.valeurs?.[c] ?? initial[c] ?? "";
  return (
    <form action={envoyer} key={etat.tentative ?? 0} className="space-y-5" noValidate>
      <Retour etat={etat} />
      <Grille>
        <Liste libelle="Envoi automatique" name="actif" defaultValue={valeur("actif")} erreur={etat.champs?.actif}
          options={[{ valeur: "oui", libelle: "Activé : les e-mails partent tout seuls aux paliers" }, { valeur: "non", libelle: "Désactivé : rien ne part tout seul" }]}
          aide="En l'activant, vous autorisez l'application à écrire à vos clients sans clic de votre part, pour ces e-mails uniquement." />
        <Champ libelle="Paliers (jours avant la fin du contrat)" name="paliers" defaultValue={valeur("paliers")} erreur={etat.champs?.paliers}
          aide="Par exemple : J-90, J-60, J-45, J-30, J-15, J-7 (au moins 7 jours d'écart)." />
        <Liste libelle="E-mail « maintenance expirée » (J+30)" name="expiree" defaultValue={valeur("expiree")} erreur={etat.champs?.expiree}
          options={[{ valeur: "oui", libelle: "Oui : 30 jours après la fin, si la maintenance n'est pas renouvelée" }, { valeur: "non", libelle: "Non" }]}
          aide="Part seulement si l'envoi automatique est activé, pour les contrats de maintenance non renouvelés." />
      </Grille>
      <BoutonEnvoi enCours="Enregistrement…">Enregistrer l&apos;envoi automatique</BoutonEnvoi>
    </form>
  );
}
