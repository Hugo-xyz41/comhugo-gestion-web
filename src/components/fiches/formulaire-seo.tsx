"use client";

import { useActionState, useState } from "react";
import { Alerte, BoutonEnvoi, Champ, ETAT_INITIAL, Liste, ZoneTexte, type EtatFormulaire } from "@/components/formulaire";

/** Formulaires des audits SEO (étape 6). */

type Action = (etat: EtatFormulaire, donnees: FormData) => Promise<EtatFormulaire>;

function Retour({ etat }: { etat: EtatFormulaire }) {
  if (etat.erreur) return <Alerte>{etat.erreur}</Alerte>;
  if (etat.message) return <Alerte type="succes">{etat.message}</Alerte>;
  return null;
}

/** Bouton qui lance une action (audit d'un site, campagne…) et affiche son résultat. */
export function BoutonSeo({ action, children, enCours, variante = "principal" }: {
  action: Action; children: React.ReactNode; enCours: string; variante?: "principal" | "secondaire" | "discret";
}) {
  const [etat, envoyer] = useActionState(action, ETAT_INITIAL);
  return (
    <form action={envoyer} className="flex flex-col items-start gap-2">
      <BoutonEnvoi enCours={enCours} variante={variante}>{children}</BoutonEnvoi>
      <Retour etat={etat} />
    </form>
  );
}

/** Clé Google PageSpeed : saisie (jamais réaffichée), remplacement, retrait en deux temps. */
export function FormulaireClePagespeed({ action, retirer, configuree, libelle = "Clé d'API Google", aide = "Collez la clé créée dans Google Cloud. Elle est chiffrée et ne sera plus jamais affichée." }: {
  action: Action; retirer: Action; configuree: boolean; libelle?: string; aide?: string;
}) {
  const [etat, envoyer] = useActionState(action, ETAT_INITIAL);
  const [etatRetrait, envoyerRetrait] = useActionState(retirer, ETAT_INITIAL);
  const [confirmer, setConfirmer] = useState(false);
  return (
    <div className="space-y-4">
      <form action={envoyer} key={etat.tentative ?? 0} className="space-y-4" noValidate>
        <Retour etat={etat} />
        <Champ libelle={configuree ? "Remplacer la clé" : libelle} name="cle" type="password" autoComplete="off" spellCheck={false}
          erreur={etat.champs?.cle} aide={aide} />
        <BoutonEnvoi enCours="Enregistrement…">Enregistrer la clé</BoutonEnvoi>
      </form>
      {configuree && (
        <form action={envoyerRetrait} className="flex flex-wrap items-center gap-2">
          <Retour etat={etatRetrait} />
          {confirmer ? (
            <>
              <BoutonEnvoi enCours="Retrait…" variante="discret">Oui, retirer la clé</BoutonEnvoi>
              <button type="button" onClick={() => setConfirmer(false)} className="h-9 px-3 text-sm text-encre-70 hover:text-encre">Annuler</button>
            </>
          ) : (
            <button type="button" onClick={() => setConfirmer(true)} className="text-sm text-encre-70 underline underline-offset-4 hover:text-signal">Retirer la clé</button>
          )}
        </form>
      )}
    </div>
  );
}

export function FormulaireReglagesSeo({ action, initial, options }: { action: Action; initial: string; options: { valeur: string; libelle: string }[] }) {
  const [etat, envoyer] = useActionState(action, ETAT_INITIAL);
  return (
    <form action={envoyer} key={etat.tentative ?? 0} className="space-y-4" noValidate>
      <Retour etat={etat} />
      <Liste libelle="Campagne automatique d'audits (tous les sites, la nuit)" name="campagne" defaultValue={etat.valeurs?.campagne ?? initial}
        erreur={etat.champs?.campagne} options={options} />
      <BoutonEnvoi enCours="Enregistrement…">Enregistrer le réglage</BoutonEnvoi>
    </form>
  );
}

/** Fichier de clé du compte de service Google (Search Console) : collé une fois, chiffré, jamais réaffiché. */
export function FormulaireSearchConsole({ action, retirer, configuree }: { action: Action; retirer: Action; configuree: boolean }) {
  const [etat, envoyer] = useActionState(action, ETAT_INITIAL);
  const [etatRetrait, envoyerRetrait] = useActionState(retirer, ETAT_INITIAL);
  const [confirmer, setConfirmer] = useState(false);
  return (
    <div className="space-y-4">
      <form action={envoyer} key={etat.tentative ?? 0} className="space-y-4" noValidate>
        <Retour etat={etat} />
        <ZoneTexte libelle={configuree ? "Remplacer le fichier de clé" : "Fichier de clé JSON du compte de service"} name="cle" rows={5} autoComplete="off" spellCheck={false}
          erreur={etat.champs?.cle} placeholder='{ "type": "service_account", "project_id": "…", … }'
          aide="Ouvrez le fichier .json téléchargé depuis Google Cloud avec TextEdit, copiez tout et collez-le ici. Il est vérifié auprès de Google, chiffré, et ne sera plus jamais affiché. Supprimez ensuite le fichier de votre Mac." />
        <BoutonEnvoi enCours="Vérification auprès de Google…">Relier la Search Console</BoutonEnvoi>
      </form>
      {configuree && (
        <form action={envoyerRetrait} className="flex flex-wrap items-center gap-2">
          <Retour etat={etatRetrait} />
          {confirmer ? (
            <>
              <BoutonEnvoi enCours="Retrait…" variante="discret">Oui, retirer la liaison</BoutonEnvoi>
              <button type="button" onClick={() => setConfirmer(false)} className="h-9 px-3 text-sm text-encre-70 hover:text-encre">Annuler</button>
            </>
          ) : (
            <button type="button" onClick={() => setConfirmer(true)} className="text-sm text-encre-70 underline underline-offset-4 hover:text-signal">Retirer la liaison</button>
          )}
        </form>
      )}
    </div>
  );
}
