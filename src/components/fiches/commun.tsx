"use client";

import Link from "next/link";
import { useActionState } from "react";
import { Alerte, BoutonEnvoi, ETAT_INITIAL, type EtatFormulaire } from "@/components/formulaire";
import { Picto } from "@/components/icones";
import { X } from "lucide-react";

export type ActionFormulaire = (etat: EtatFormulaire, donnees: FormData) => Promise<EtatFormulaire>;

/**
 * Cadre commun des formulaires de fiche : message d'erreur général, valeurs réaffichées après une erreur,
 * boutons Enregistrer / Annuler.
 */
export function CadreFormulaire({
  action,
  initial,
  annuler,
  bouton,
  retour,
  children,
}: {
  action: ActionFormulaire;
  initial: Record<string, string>;
  annuler: string;
  bouton: string;
  /** « site » : après l'enregistrement, revenir à la fiche du site plutôt qu'à la prestation. */
  retour?: "site";
  children: (valeur: (champ: string) => string, erreur: (champ: string) => string | undefined) => React.ReactNode;
}) {
  const [etat, envoyer] = useActionState(action, ETAT_INITIAL);
  const valeur = (champ: string) => etat.valeurs?.[champ] ?? initial[champ] ?? "";
  const erreur = (champ: string) => etat.champs?.[champ];
  return (
    <form action={envoyer} key={etat.tentative ?? 0} className="space-y-6" noValidate>
      {etat.erreur && <Alerte>{etat.erreur}</Alerte>}
      {etat.message && <Alerte type="succes">{etat.message}</Alerte>}
      {retour && <input type="hidden" name="retour" value={retour} />}
      {children(valeur, erreur)}
      <div className="flex flex-col-reverse gap-3 border-t border-filet pt-6 sm:flex-row sm:items-center">
        <BoutonEnvoi enCours="Enregistrement…">{bouton}</BoutonEnvoi>
        <Link href={annuler} className="inline-flex h-11 items-center justify-center gap-2 rounded-lg px-4 text-[15px] font-medium text-encre-70 hover:text-encre">
          <Picto icone={X} />
          Annuler
        </Link>
      </div>
    </form>
  );
}

/** Bouton Archiver / Restaurer, avec message si l'opération est refusée. */
export function BoutonArchivage({ action, archive }: { action: () => Promise<EtatFormulaire>; archive: boolean }) {
  const [etat, envoyer] = useActionState(action, ETAT_INITIAL);
  return (
    <form action={envoyer} className="flex flex-col items-end gap-2">
      <BoutonEnvoi enCours={archive ? "Restauration…" : "Archivage…"} variante="discret">
        {archive ? "Restaurer" : "Archiver"}
      </BoutonEnvoi>
      {etat.erreur && <p className="max-w-xs text-right text-[13px] font-medium text-signal">{etat.erreur}</p>}
    </form>
  );
}

export function Grille({ children }: { children: React.ReactNode }) {
  return <div className="grid gap-5 sm:grid-cols-2">{children}</div>;
}
