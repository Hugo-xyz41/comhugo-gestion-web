"use client";

import { CalendarPlus, CalendarX2, Euro, Flag, Handshake, PenLine, Wrench } from "lucide-react";
import { useActionState, useState } from "react";
import type { EffetEtape } from "@/lib/metier/etapes";
import { Alerte, BoutonEnvoi, Champ, ETAT_INITIAL, Liste, ZoneTexte } from "@/components/formulaire";
import { ETAPES_PERIODE, STATUTS_PRESTATION, TYPES_PRESTATION } from "@/lib/metier/libelles";
import { LegendeEmblemes } from "@/components/embleme-maintenance";
import { CaseCouleur, CalculTtc } from "./cases";
import { CadreFormulaire, Grille, type ActionFormulaire } from "./commun";

type Option = { valeur: string; libelle: string };
const options = (o: Record<string, string>, vide?: string): Option[] => [
  ...(vide !== undefined ? [{ valeur: "", libelle: vide }] : []),
  ...Object.entries(o).map(([valeur, libelle]) => ({ valeur, libelle })),
];

type Lecteurs = { valeur: (champ: string) => string; erreur: (champ: string) => string | undefined };
/** Valeurs par défaut issues de la page « Règles ». */
export type Defauts = { delaiDevis: number; tva: string };
const DEFAUTS: Defauts = { delaiDevis: 30, tva: "20" };

/**
 * Champs d'une période (une « année de maintenance ») : prix, début et fin en haut, dans des cases de couleur ;
 * puis date limite du devis et étape. À ne pas confondre avec le début du contrat (première souscription, fixe).
 */
export function ChampsPeriode({
  valeur,
  erreur,
  etape = false,
  aideTarif,
  defauts = DEFAUTS,
}: Lecteurs & { etape?: boolean; aideTarif?: string; defauts?: Defauts }) {
  return (
    <>
      <div className="grid gap-4 lg:grid-cols-3">
        <CaseCouleur icone={Euro} titre="Prix de l'année" teinte="prix">
          <CalculTtc ht={valeur("ht")} tva={valeur("tva") || defauts.tva}>
            <Champ libelle="Tarif annuel HT (€)" name="ht" inputMode="decimal" defaultValue={valeur("ht")} erreur={erreur("ht")}
              placeholder="360,00" autoComplete="off" className="text-lg font-semibold"
              aide={aideTarif ?? "Prix de ce client (remise possible)."} />
            <Champ libelle="TVA (%)" name="tva" inputMode="decimal" defaultValue={valeur("tva") || defauts.tva} erreur={erreur("tva")} required
              aide={`${defauts.tva} % par défaut ; 0 si non applicable.`} />
          </CalculTtc>
        </CaseCouleur>
        <CaseCouleur icone={CalendarPlus} titre="Début de l'année en cours" teinte="debut">
          <Champ libelle="Date de début de la période" name="debut" type="date" min="1990-01-01" max="2100-12-31" defaultValue={valeur("debut")}
            erreur={erreur("debut")} required className="text-lg font-semibold"
            aide="Premier jour de l'année de maintenance payée. Change à chaque renouvellement." />
        </CaseCouleur>
        <CaseCouleur icone={CalendarX2} titre="Fin de l'année en cours" teinte="fin">
          <Champ libelle="Échéance (date de fin)" name="echeance" type="date" min="1990-01-01" max="2100-12-31" defaultValue={valeur("echeance")}
            erreur={erreur("echeance")} className="text-lg font-semibold"
            aide="Date réelle d'expiration (hébergement, licences…). Vide : un an après le début." />
        </CaseCouleur>
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <CaseCouleur icone={PenLine} titre="Devis de renouvellement" teinte="devis">
          <Champ libelle="Date limite de signature du devis" name="limite_devis" type="date" min="1990-01-01" max="2100-12-31"
            defaultValue={valeur("limite_devis")} erreur={erreur("limite_devis")}
            aide={`Vide : ${defauts.delaiDevis} jours avant l'échéance. Les rappels partent de cette date.`} />
        </CaseCouleur>
        {etape && (
          <CaseCouleur icone={Flag} titre="Où en est le renouvellement ?" teinte="neutre">
            <Liste libelle="Étape" name="etape" defaultValue={valeur("etape") || "en_cours"} erreur={erreur("etape")} options={options(ETAPES_PERIODE)}
              aide="Laissez « Contrat en cours » pour une nouvelle année. Chaque étape est expliquée sur la fiche de la prestation." />
          </CaseCouleur>
        )}
      </div>
      <ZoneTexte libelle="Notes de la période" name="notes_periode" defaultValue={valeur("notes_periode")} erreur={erreur("notes_periode")}
        maxLength={5000} rows={2} />
    </>
  );
}

export function FormulairePrestation(props: {
  action: ActionFormulaire;
  initial: Record<string, string>;
  annuler: string;
  bouton: string;
  retour?: "site";
  formules: Option[];
  /** Création : la première période est saisie en même temps. */
  creation: boolean;
  defauts?: Defauts;
}) {
  const { formules, creation, defauts, ...cadre } = props;
  return (
    <CadreFormulaire {...cadre}>
      {(valeur, erreur) => (
        <>
          <Grille>
            <Liste libelle="Type de prestation" name="type" defaultValue={valeur("type")} erreur={erreur("type")}
              options={options(TYPES_PRESTATION, "Choisir…")} required />
            <Champ libelle="Intitulé" name="intitule" defaultValue={valeur("intitule")} erreur={erreur("intitule")} maxLength={200}
              aide="Obligatoire pour « Autre prestation ». Exemple : boulangerie-martin.fr, option sauvegarde…" />
          </Grille>
          <div className="grid gap-4 lg:grid-cols-2">
            <CaseCouleur icone={Handshake} titre="Client depuis le…" teinte="contrat">
              <Champ libelle="Début du contrat (première souscription)" name="debut_contrat" type="date" min="1990-01-01" max="2100-12-31"
                defaultValue={valeur("debut_contrat")} erreur={erreur("debut_contrat")} className="text-lg font-semibold"
                aide={creation
                  ? "Date où le client a souscrit pour la première fois ; elle ne change jamais. Vide : début de la première année ci-dessous."
                  : "Date où le client a souscrit pour la première fois ; elle ne change jamais, même après les renouvellements."} />
            </CaseCouleur>
            <CaseCouleur icone={Wrench} titre="Formule" teinte="neutre">
              <Liste libelle="Formule de maintenance" name="formule" defaultValue={valeur("formule")} erreur={erreur("formule")}
                options={[{ valeur: "", libelle: "Aucune" }, ...formules]} aide="Seulement pour les prestations avec maintenance." />
              <LegendeEmblemes />
              {!creation && (
                <Liste libelle="Statut" name="statut" defaultValue={valeur("statut")} erreur={erreur("statut")} options={options(STATUTS_PRESTATION)} required
                  aide="Une prestation résiliée ou suspendue disparaît du calendrier." />
              )}
            </CaseCouleur>
          </div>
          {creation && (
            <fieldset className="space-y-4 rounded-2xl border border-filet p-4 sm:p-5">
              <legend className="px-2 text-[15px] font-semibold">Première année de maintenance</legend>
              <p className="-mt-1 text-sm text-encre-70">
                Une « période » est une année de maintenance payée : du début à l&apos;échéance. À chaque renouvellement, une nouvelle période
                commence ; le début du contrat, lui, reste la date de la toute première souscription.
              </p>
              <ChampsPeriode valeur={valeur} erreur={erreur} etape defauts={defauts}
                aideTarif="Prix de CE client (remise possible). Vide : tarif catalogue de la formule." />
            </fieldset>
          )}
          <ZoneTexte libelle="Détail de l'offre souscrite" name="description" defaultValue={valeur("description")} erreur={erreur("description")}
            maxLength={10000} aide="Ce qui a réellement été vendu à ce client (peut différer de la formule)." />
          <ZoneTexte libelle="Commentaires internes" name="notes" defaultValue={valeur("notes")} erreur={erreur("notes")} maxLength={5000} rows={3} />
        </>
      )}
    </CadreFormulaire>
  );
}

export function FormulairePeriode(props: {
  action: ActionFormulaire;
  initial: Record<string, string>;
  annuler: string;
  bouton: string;
  retour?: "site";
  defauts?: Defauts;
}) {
  const { defauts, ...cadre } = props;
  return <CadreFormulaire {...cadre}>{(valeur, erreur) => <ChampsPeriode valeur={valeur} erreur={erreur} defauts={defauts} />}</CadreFormulaire>;
}

export function FormulaireDevis(props: {
  action: ActionFormulaire;
  initial: Record<string, string>;
  annuler: string;
  bouton: string;
  retour?: "site";
  pieceActuelle: string | null;
}) {
  const { pieceActuelle, ...cadre } = props;
  return (
    <CadreFormulaire {...cadre}>
      {(valeur, erreur) => (
        <>
          <Grille>
            <Champ libelle="Numéro du devis" name="numero" defaultValue={valeur("numero")} erreur={erreur("numero")} maxLength={50} required
              autoComplete="off" />
            <Champ libelle="Montant HT (€)" name="ht" inputMode="decimal" defaultValue={valeur("ht")} erreur={erreur("ht")} autoComplete="off" />
          </Grille>
          <Grille>
            <Champ libelle="Envoyé le" name="envoye_le" type="date" min="1990-01-01" max="2100-12-31" defaultValue={valeur("envoye_le")}
              erreur={erreur("envoye_le")} aide="L'étape passe à « Devis envoyé »." />
            <Champ libelle="Signé le" name="signe_le" type="date" min="1990-01-01" max="2100-12-31" defaultValue={valeur("signe_le")}
              erreur={erreur("signe_le")} aide="L'étape passe à « Devis signé »." />
          </Grille>
          <Champ libelle={pieceActuelle ? "Remplacer le devis signé (PDF)" : "Devis signé (PDF)"} name="piece" type="file" accept="application/pdf,.pdf"
            erreur={erreur("piece")} className="py-2"
            aide={pieceActuelle ? `Fichier actuel : ${pieceActuelle}. L'ancien fichier est conservé.` : "Facultatif. PDF de 10 Mo au maximum."} />
          <ZoneTexte libelle="Notes" name="notes" defaultValue={valeur("notes")} erreur={erreur("notes")} maxLength={5000} rows={2} />
        </>
      )}
    </CadreFormulaire>
  );
}

export function FormulaireFormule(props: { action: ActionFormulaire; initial: Record<string, string>; annuler: string; bouton: string }) {
  return (
    <CadreFormulaire {...props}>
      {(valeur, erreur) => (
        <>
          <ZoneTexte libelle="Description" name="description" defaultValue={valeur("description")} erreur={erreur("description")} maxLength={5000} rows={3} />
          <Grille>
            <Champ libelle="Tarif annuel HT (€)" name="prix" inputMode="decimal" defaultValue={valeur("prix")} erreur={erreur("prix")}
              autoComplete="off" aide="Tarif catalogue, proposé par défaut. Chaque prestation garde son propre prix (remises par client)." />
            <div />
          </Grille>
          <ZoneTexte libelle="Prestations incluses" name="inclus" defaultValue={valeur("inclus")} erreur={erreur("inclus")} maxLength={10000} rows={8}
            aide="Une prestation par ligne, par exemple." />
          <ZoneTexte libelle="Non inclus et conditions" name="conditions" defaultValue={valeur("conditions")} erreur={erreur("conditions")} maxLength={10000} rows={5} />
          <ZoneTexte libelle="Résumé pour l'e-mail de rappel" name="resume" defaultValue={valeur("resume")} erreur={erreur("resume")} maxLength={2000} rows={6}
            aide="Quelques lignes courtes (émojis possibles), affichées sous le nom de la formule dans l'e-mail qui propose le renouvellement." />
        </>
      )}
    </CadreFormulaire>
  );
}

/** Changement rapide de l'étape du renouvellement. */
/**
 * Choix de l'étape du renouvellement : chaque étape est expliquée (à quoi elle sert, ce qu'elle change, si elle se met
 * toute seule). Les textes viennent du serveur (effetsEtapes), selon la règle d'arrêt choisie dans Règles.
 */
export function FormulaireEtape({ action, etape, effets, sombre = false }: { action: ActionFormulaire; etape: string; effets: EffetEtape[]; sombre?: boolean }) {
  const [etat, envoyer] = useActionState(action, ETAT_INITIAL);
  const [choix, setChoix] = useState(etat.valeurs?.etape ?? etape);
  const enregistree = effets.find((e) => e.etape === etape);
  return (
    <form action={envoyer} key={etat.tentative ?? 0} className="space-y-3">
      <fieldset>
        <legend className="text-[15px] font-semibold">Étape du renouvellement</legend>
        <p className={`mb-2.5 text-[13px] ${sombre ? "text-encre-70" : "text-encre-45"}`}>
          Où en est le renouvellement de cette année ? Cochez l&apos;étape, puis « Enregistrer l&apos;étape ».
          Les étapes en vert arrêtent les rappels et les e-mails automatiques.
        </p>
        <div className="grid gap-2 md:grid-cols-2 xl:grid-cols-3">
          {effets.map((e, i) => {
            const coche = choix === e.etape;
            const actuelle = etape === e.etape;
            return (
              <label key={e.etape}
                className={`relative flex cursor-pointer flex-col gap-1 rounded-xl border-2 p-3 text-[13px] leading-snug transition ${coche ? "border-encre bg-fond shadow-[0_2px_8px_rgb(17_0_32/0.12)]" : "border-filet hover:border-encre/40"}`}>
                <span className="flex items-start gap-2">
                  <input type="radio" name="etape" value={e.etape} checked={coche} onChange={() => setChoix(e.etape)} className="mt-0.5 size-4 shrink-0 accent-encre" />
                  <span className="text-[14px] font-semibold text-encre">{i + 1}. {e.libelle}</span>
                  {actuelle && <span className="ml-auto shrink-0 rounded-full bg-encre px-2 py-0.5 text-[11px] font-semibold text-white">Actuelle</span>}
                </span>
                <span className="text-encre-70">{e.quand}</span>
                <span className={`rounded-md px-2 py-1 font-medium ${e.relances ? "bg-amber-50 text-amber-900" : "bg-emerald-50 text-emerald-900"}`}>
                  {e.relances ? "↻ " : "■ "}{e.effet}
                </span>
                {e.automatique && <span className="text-encre-45">⚙ {e.automatique}</span>}
                {e.attention && <span className="text-encre-70">⚠ {e.attention}</span>}
              </label>
            );
          })}
        </div>
      </fieldset>
      <div className="flex flex-wrap items-center gap-3">
        <BoutonEnvoi enCours="Enregistrement…" variante="principal">
          Enregistrer l&apos;étape
        </BoutonEnvoi>
        {choix !== etape
          ? <span className="text-[13px] font-medium text-amber-800">Pas encore enregistré : étape actuelle « {enregistree?.libelle ?? etape} ».</span>
          : etat.tentative && !etat.erreur && <span role="status" className="text-[13px] font-medium text-emerald-700">Étape enregistrée.</span>}
      </div>
      {etat.erreur && <Alerte>{etat.erreur}</Alerte>}
    </form>
  );
}
