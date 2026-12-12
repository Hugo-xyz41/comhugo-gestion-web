"use client";

import { useActionState } from "react";
import { useFormStatus } from "react-dom";
import { Alerte, BoutonEnvoi, Champ, ETAT_INITIAL, Liste, type EtatFormulaire } from "@/components/formulaire";
import { ARRETS, RATTRAPAGES } from "@/lib/metier/libelles";
import type { ActionFormulaire } from "./commun";
import { Grille } from "./commun";

const options = (o: Record<string, string>) => Object.entries(o).map(([valeur, libelle]) => ({ valeur, libelle }));

function Retour({ etat }: { etat: EtatFormulaire }) {
  if (etat.erreur) return <Alerte>{etat.erreur}</Alerte>;
  if (etat.message) return <Alerte type="succes">{etat.message}</Alerte>;
  return null;
}

/** Réglages des rappels (page « Règles »). */
export function FormulaireReglagesRappels({ action, initial }: { action: ActionFormulaire; initial: Record<string, string> }) {
  const [etat, envoyer] = useActionState(action, ETAT_INITIAL);
  const valeur = (c: string) => etat.valeurs?.[c] ?? initial[c] ?? "";
  return (
    <form action={envoyer} key={etat.tentative ?? 0} className="space-y-5" noValidate>
      <Retour etat={etat} />
      <Grille>
        <Champ libelle="Délais des rappels (jours avant la date limite de signature)" name="delais" defaultValue={valeur("delais")}
          erreur={etat.champs?.delais} autoComplete="off" aide="Exemple : 60, 45, 30, 15, 7, 1" />
        <Liste libelle="Heure du calcul du matin (Paris)" name="heure" defaultValue={valeur("heure")} erreur={etat.champs?.heure}
          options={Array.from({ length: 24 }, (_, h) => ({ valeur: String(h), libelle: `${h} h` }))}
          aide="Le serveur fait le calcul une fois par jour, à partir de cette heure." />
      </Grille>
      <Grille>
        <Liste libelle="Rappels déjà passés à la création d'une prestation" name="rattrapage" defaultValue={valeur("rattrapage")}
          erreur={etat.champs?.rattrapage} options={options(RATTRAPAGES)} />
        <Liste libelle="Les rappels s'arrêtent" name="arret" defaultValue={valeur("arret")} erreur={etat.champs?.arret} options={options(ARRETS)}
          aide="Ils s'arrêtent aussi si la prestation est confirmée, résiliée, suspendue ou archivée." />
      </Grille>
      <BoutonEnvoi enCours="Enregistrement…">Enregistrer les règles des rappels</BoutonEnvoi>
    </form>
  );
}

/** Valeurs par défaut des devis et tarifs (page « Règles »). */
export function FormulaireReglagesDevis({ action, initial }: { action: ActionFormulaire; initial: Record<string, string> }) {
  const [etat, envoyer] = useActionState(action, ETAT_INITIAL);
  const valeur = (c: string) => etat.valeurs?.[c] ?? initial[c] ?? "";
  return (
    <form action={envoyer} key={etat.tentative ?? 0} className="space-y-5" noValidate>
      <Retour etat={etat} />
      <Grille>
        <Champ libelle="Date limite de signature proposée (jours avant l'échéance)" name="delai_devis" inputMode="numeric"
          defaultValue={valeur("delai_devis")} erreur={etat.champs?.delai_devis} autoComplete="off" />
        <Champ libelle="TVA proposée (%)" name="tva" inputMode="decimal" defaultValue={valeur("tva")} erreur={etat.champs?.tva} autoComplete="off" />
      </Grille>
      <BoutonEnvoi enCours="Enregistrement…">Enregistrer les valeurs par défaut</BoutonEnvoi>
    </form>
  );
}

function BoutonDecision({ valeur, children, principal }: { valeur: string; children: React.ReactNode; principal?: boolean }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" name="decision" value={valeur} disabled={pending}
      className={`inline-flex h-9 items-center justify-center rounded-lg px-3.5 text-sm font-semibold transition disabled:cursor-wait disabled:opacity-60 ${
        principal ? "bg-encre text-white hover:bg-encre/90" : "border border-filet bg-surface text-encre-70 hover:border-encre/40 hover:text-encre"
      }`}>
      {children}
    </button>
  );
}

/** Traitement d'un rappel : « Traité » (client contacté…) ou « Ignorer », avec une note facultative. */
export function FormulaireTraiterRappel({ action }: { action: ActionFormulaire }) {
  const [etat, envoyer] = useActionState(action, ETAT_INITIAL);
  return (
    <form action={envoyer} key={etat.tentative ?? 0} className="flex flex-wrap items-center gap-2">
      <input name="note" defaultValue={etat.valeurs?.note ?? ""} maxLength={500} placeholder="Note (facultatif)" aria-label="Note"
        className="h-9 min-w-40 flex-1 rounded-lg border border-filet bg-surface px-3 text-sm outline-none focus:border-encre" />
      <BoutonDecision valeur="traite" principal>Traité</BoutonDecision>
      <BoutonDecision valeur="ignore">Ignorer</BoutonDecision>
      {etat.erreur && <p className="w-full text-[13px] font-medium text-signal">{etat.erreur}</p>}
    </form>
  );
}

/** Bouton « Lancer le calcul maintenant ». */
export function BoutonCalcul({ action }: { action: () => Promise<EtatFormulaire> }) {
  const [etat, envoyer] = useActionState(action, ETAT_INITIAL);
  return (
    <form action={envoyer} className="flex flex-col items-end gap-2">
      <BoutonEnvoi enCours="Calcul…" variante="secondaire">Lancer le calcul maintenant</BoutonEnvoi>
      {(etat.message || etat.erreur) && (
        <p className={`text-[13px] font-medium ${etat.erreur ? "text-signal" : "text-encre-70"}`}>{etat.erreur ?? etat.message}</p>
      )}
    </form>
  );
}
