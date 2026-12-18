"use client";

import { Globe, Pencil, Server, X } from "lucide-react";
import { useActionState, useEffect, useState } from "react";
import { Alerte, BoutonEnvoi, Champ, ETAT_INITIAL, Liste, type EtatFormulaire } from "@/components/formulaire";
import { AUTRE, choixFournisseur, estO2switch, FOURNISSEURS, TITULAIRES, type Hebergement } from "@/lib/metier/libelles";

/**
 * Carte « Hébergement et nom de domaine » de la fiche d'un site : où est le nom de domaine, où est l'hébergement,
 * qui est titulaire de chaque contrat, et pour o2switch le serveur et la lune. « Modifier » ouvre le formulaire sur place.
 */

const OPTIONS_FOURNISSEUR = [{ valeur: "", libelle: "— Non renseigné —" }, ...FOURNISSEURS.map((f) => ({ valeur: f, libelle: f })), { valeur: AUTRE, libelle: "Autre…" }];
const OPTIONS_TITULAIRE = [{ valeur: "", libelle: "— Non renseigné —" }, ...Object.entries(TITULAIRES).map(([valeur, libelle]) => ({ valeur, libelle }))];

function Titulaire({ t }: { t: Hebergement["registrarTitulaire"] }) {
  if (!t) return <span className="text-encre-45">titulaire non renseigné</span>;
  return (
    <span className={`rounded-full px-2 py-0.5 text-[12px] font-bold ${t === "hugo" ? "bg-violet-100 text-violet-800" : "bg-sky-100 text-sky-800"}`}>
      {t === "hugo" ? "à mon nom" : "au nom du client"}
    </span>
  );
}

function Bloc({ Icone, titre, nom, t, children }: { Icone: typeof Globe; titre: string; nom: string | null; t: Hebergement["registrarTitulaire"]; children?: React.ReactNode }) {
  return (
    <div className="flex gap-3 rounded-2xl border border-filet bg-fond/60 px-4 py-3">
      <Icone aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-encre-45" />
      <div className="min-w-0 space-y-1">
        <p className="text-[12px] font-semibold uppercase tracking-wider text-encre-45">{titre}</p>
        <p className="flex flex-wrap items-center gap-2 text-[16px] font-bold">{nom ?? <span className="font-normal text-encre-45">Non renseigné</span>}<Titulaire t={t} /></p>
        {children}
      </div>
    </div>
  );
}

export function CarteHebergement({ valeurs, serveurs, lunes, action, modifiable }: {
  valeurs: Hebergement;
  serveurs: string[];
  lunes: string[];
  action: (etat: EtatFormulaire, donnees: FormData) => Promise<EtatFormulaire>;
  modifiable: boolean;
}) {
  const vide = !valeurs.registrar && !valeurs.hebergeur && !valeurs.registrarTitulaire && !valeurs.hebergeurTitulaire;
  const [ouvert, setOuvert] = useState(false);
  const [etat, envoyer] = useActionState(action, ETAT_INITIAL);
  useEffect(() => { if (etat.message) setOuvert(false); }, [etat]);
  const v = (nom: string, defaut: string) => etat.valeurs?.[nom] ?? defaut;
  const [registrar, setRegistrar] = useState(choixFournisseur(valeurs.registrar));
  const [hebergeur, setHebergeur] = useState(choixFournisseur(valeurs.hebergeur));
  const o2 = hebergeur === "o2switch";

  return (
    <div className="space-y-4">
      {etat.message && !ouvert && <Alerte type="succes">{etat.message}</Alerte>}
      {!ouvert && (
        <>
          <div className="grid gap-3 md:grid-cols-2">
            <Bloc Icone={Globe} titre="Nom de domaine" nom={valeurs.registrar} t={valeurs.registrarTitulaire} />
            <Bloc Icone={Server} titre="Hébergement" nom={valeurs.hebergeur} t={valeurs.hebergeurTitulaire}>
              {estO2switch(valeurs.hebergeur) && (
                <p className="text-sm text-encre-70">
                  Serveur <strong className="text-encre">{valeurs.serveur ?? "?"}</strong> · lune <strong className="text-encre">{valeurs.lune ?? "?"}</strong>
                </p>
              )}
            </Bloc>
          </div>
          {modifiable && (
            <button type="button" onClick={() => setOuvert(true)}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-filet bg-surface px-3.5 text-sm font-semibold text-encre-70 hover:border-encre/40 hover:text-encre">
              <Pencil aria-hidden="true" className="size-3.5" />{vide ? "Renseigner" : "Modifier"}
            </button>
          )}
        </>
      )}
      {ouvert && (
        <form action={envoyer} className="space-y-5" noValidate>
          {etat.erreur && <Alerte>{etat.erreur}</Alerte>}
          <fieldset className="grid gap-4 rounded-2xl border border-filet px-4 pb-4 pt-2 md:grid-cols-3">
            <legend className="px-1 text-sm font-bold"><Globe aria-hidden="true" className="mr-1 inline size-4" />Nom de domaine</legend>
            <Liste libelle="Chez qui ?" name="registrar" options={OPTIONS_FOURNISSEUR} value={registrar} onChange={(e) => setRegistrar(e.target.value)} erreur={etat.champs?.registrar} />
            {registrar === AUTRE && <Champ libelle="Nom du fournisseur" name="registrar_autre" maxLength={150} defaultValue={v("registrar_autre", choixFournisseur(valeurs.registrar) === AUTRE ? (valeurs.registrar ?? "") : "")} erreur={etat.champs?.registrar_autre} />}
            <Liste libelle="Titulaire du contrat" name="registrar_titulaire" options={OPTIONS_TITULAIRE} defaultValue={v("registrar_titulaire", valeurs.registrarTitulaire ?? "")} erreur={etat.champs?.registrar_titulaire} />
          </fieldset>
          <fieldset className="grid gap-4 rounded-2xl border border-filet px-4 pb-4 pt-2 md:grid-cols-3">
            <legend className="px-1 text-sm font-bold"><Server aria-hidden="true" className="mr-1 inline size-4" />Hébergement</legend>
            <Liste libelle="Hébergeur" name="hebergeur" options={OPTIONS_FOURNISSEUR} value={hebergeur} onChange={(e) => setHebergeur(e.target.value)} erreur={etat.champs?.hebergeur} />
            {hebergeur === AUTRE && <Champ libelle="Nom de l'hébergeur" name="hebergeur_autre" maxLength={150} defaultValue={v("hebergeur_autre", choixFournisseur(valeurs.hebergeur) === AUTRE ? (valeurs.hebergeur ?? "") : "")} erreur={etat.champs?.hebergeur_autre} />}
            <Liste libelle="Titulaire du contrat" name="hebergeur_titulaire" options={OPTIONS_TITULAIRE} defaultValue={v("hebergeur_titulaire", valeurs.hebergeurTitulaire ?? "")} erreur={etat.champs?.hebergeur_titulaire} />
            {o2 && (
              <>
                <Champ libelle="Serveur o2switch" name="serveur" maxLength={100} list="serveurs-o2switch" defaultValue={v("serveur", valeurs.serveur ?? "")} erreur={etat.champs?.serveur}
                  aide="Exemple : travers.o2switch.net (les serveurs déjà saisis sont proposés)." />
                <Champ libelle="Lune" name="lune" maxLength={100} list="lunes-o2switch" defaultValue={v("lune", valeurs.lune ?? "")} erreur={etat.champs?.lune}
                  aide="Identifiant de la lune (compte cPanel)." />
                <datalist id="serveurs-o2switch">{serveurs.map((s) => <option key={s} value={s} />)}</datalist>
                <datalist id="lunes-o2switch">{lunes.map((s) => <option key={s} value={s} />)}</datalist>
              </>
            )}
          </fieldset>
          <div className="flex flex-wrap gap-2">
            <BoutonEnvoi enCours="Enregistrement…">Enregistrer</BoutonEnvoi>
            <button type="button" onClick={() => setOuvert(false)}
              className="inline-flex h-11 items-center gap-1.5 rounded-lg border border-filet px-4 text-sm font-semibold text-encre-70 hover:text-encre">
              <X aria-hidden="true" className="size-4" />Annuler
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
