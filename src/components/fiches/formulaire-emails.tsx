"use client";

import { useActionState, useState } from "react";
import { useFormStatus } from "react-dom";
import { Alerte, BoutonEnvoi, Champ, ETAT_INITIAL, Liste, ZoneTexte, type EtatFormulaire } from "@/components/formulaire";
import type { ActionFormulaire } from "./commun";
import { CadreFormulaire, Grille } from "./commun";

/** Formulaires des e-mails. L'envoi se fait toujours en deux temps : « Envoyer… » puis « Oui, envoyer maintenant ». */

const AIDE_MESSAGE = "Ligne vide = nouveau paragraphe · **mot** = gras · les liens https://… et les adresses e-mail deviennent cliquables. Votre signature est ajoutée automatiquement.";

export function FormulaireEmail({
  action,
  initial,
  annuler,
  clients,
  clientFixe,
  prospect,
  periode,
  adresses,
  html = false,
  bouton = "Enregistrer et voir l'aperçu",
}: {
  prospect?: string;
  /** Contrat d'où vient l'e-mail (fiche du site) : l'e-mail lui est rattaché (fil du renouvellement). */
  periode?: string;
  /** Brouillon fait avec un modèle HTML : le corps n'est pas modifiable ici. */
  html?: boolean;
  action: ActionFormulaire;
  initial: Record<string, string>;
  annuler: string;
  clients?: { valeur: string; libelle: string }[];
  clientFixe?: string;
  adresses: { email: string; nom: string }[];
  bouton?: string;
}) {
  return (
    <CadreFormulaire action={action} initial={initial} annuler={annuler} bouton={bouton}>
      {(valeur, erreur) => (
        <>
          {clients && clientFixe === undefined && (
            <Liste libelle="Client" name="client" defaultValue={valeur("client")} erreur={erreur("client")}
              options={[{ valeur: "", libelle: "— Aucun client (e-mail général) —" }, ...clients]}
              aide="Rattacher l'e-mail à un client le fait apparaître sur sa fiche." />
          )}
          {clientFixe !== undefined && <input type="hidden" name="client" value={clientFixe} />}
          {prospect && <input type="hidden" name="prospect" value={prospect} />}
          {periode && <input type="hidden" name="periode" value={periode} />}
          <div className="space-y-2">
            <Champ libelle="Destinataire" name="destinataire" type="email" required list="adresses-client" autoComplete="off"
              defaultValue={valeur("destinataire")} erreur={erreur("destinataire")} placeholder="adresse@client.fr" />
            <datalist id="adresses-client">
              {adresses.map((a) => (
                <option key={a.email} value={a.email}>{a.nom}</option>
              ))}
            </datalist>
            {adresses.length > 0 && (
              <p className="text-[13px] text-encre-45">
                {prospect ? "Contact :" : "Contacts du client :"} {adresses.map((a) => `${a.nom} (${a.email})`).join(" · ")}
              </p>
            )}
          </div>
          <Champ libelle="Objet" name="objet" required maxLength={250} defaultValue={valeur("objet")} erreur={erreur("objet")} autoComplete="off" />
          {html ? (
            <Alerte type="info">
              Message fait avec un modèle HTML : son contenu se modifie dans E-mails › Modèles (le nombre de jours avant l&apos;échéance se met à jour
              tout seul).
            </Alerte>
          ) : (
            <ZoneTexte libelle="Message" name="message" required rows={14} maxLength={20000} defaultValue={valeur("message")}
              erreur={erreur("message")} aide={AIDE_MESSAGE} />
          )}
          <Alerte type="info">Rien n&apos;est envoyé à cette étape : vous verrez l&apos;aperçu, puis vous confirmerez l&apos;envoi.</Alerte>
        </>
      )}
    </CadreFormulaire>
  );
}

function BoutonConfirmation({ children }: { children: React.ReactNode }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" name="confirmation" value="oui" disabled={pending}
      className="inline-flex h-11 items-center justify-center rounded-lg bg-signal px-5 text-[15px] font-semibold text-white transition hover:bg-signal/90 disabled:cursor-wait disabled:opacity-60">
      {pending ? "Envoi en cours…" : children}
    </button>
  );
}

function Retour({ etat }: { etat: EtatFormulaire }) {
  if (etat.erreur) return <Alerte>{etat.erreur}</Alerte>;
  if (etat.message) return <Alerte type="succes">{etat.message}</Alerte>;
  return null;
}

/** « Envoyer » → récapitulatif → « Oui, envoyer maintenant ». */
export function BoutonEnvoyer({ action, destinataire, redirection, libelle = "Envoyer…" }: {
  action: ActionFormulaire;
  destinataire: string;
  redirection: string | null;
  libelle?: string;
}) {
  const [etat, envoyer] = useActionState(action, ETAT_INITIAL);
  const [ouvert, setOuvert] = useState(false);
  if (etat.message) return <Alerte type="succes">{etat.message}</Alerte>;
  return (
    <div className="space-y-3">
      <Retour etat={etat} />
      {!ouvert ? (
        <button type="button" onClick={() => setOuvert(true)}
          className="inline-flex h-11 items-center justify-center rounded-lg bg-encre px-5 text-[15px] font-semibold text-white transition hover:bg-encre/90">
          {libelle}
        </button>
      ) : (
        <form action={envoyer} className="space-y-3 rounded-xl border-2 border-signal bg-signal/5 p-4">
          <p className="text-[15px] leading-relaxed">
            Envoyer cet e-mail à <strong>{destinataire}</strong> maintenant ?
            {redirection && (
              <span className="mt-1 block text-sm text-encre-70">
                Préproduction : il partira en réalité à votre adresse de test <strong>{redirection}</strong>, jamais au client.
              </span>
            )}
          </p>
          <div className="flex flex-wrap gap-2">
            <BoutonConfirmation>Oui, envoyer maintenant</BoutonConfirmation>
            <button type="button" onClick={() => setOuvert(false)} className="h-11 rounded-lg px-4 text-[15px] font-medium text-encre-70 hover:text-encre">
              Non, pas encore
            </button>
          </div>
        </form>
      )}
    </div>
  );
}

/** « Renvoyer » : même message, à la même adresse ou à une autre, après confirmation. */
export function FormulaireRenvoyer({ action, destinataire, redirection }: { action: ActionFormulaire; destinataire: string; redirection: string | null }) {
  const [etat, envoyer] = useActionState(action, ETAT_INITIAL);
  const [ouvert, setOuvert] = useState(false);
  const [adresse, setAdresse] = useState(destinataire);
  if (!ouvert && !etat.erreur)
    return (
      <button type="button" onClick={() => setOuvert(true)}
        className="inline-flex h-11 items-center justify-center rounded-lg border border-filet bg-surface px-5 text-[15px] font-semibold text-encre transition hover:border-encre/40">
        Renvoyer…
      </button>
    );
  return (
    <form action={envoyer} key={etat.tentative ?? 0} className="space-y-3 rounded-xl border-2 border-signal bg-signal/5 p-4">
      <Retour etat={etat} />
      <Champ libelle="Renvoyer à" name="destinataire" type="email" value={adresse} onChange={(e) => setAdresse(e.target.value)}
        erreur={etat.champs?.destinataire} aide="Modifiez l'adresse si le client vous en a donné une autre." autoComplete="off" />
      <p className="text-[15px]">
        Renvoyer une copie identique de cet e-mail à <strong>{adresse || "…"}</strong> ?
        {redirection && <span className="mt-1 block text-sm text-encre-70">Préproduction : il partira à <strong>{redirection}</strong>.</span>}
      </p>
      <div className="flex flex-wrap gap-2">
        <BoutonConfirmation>Oui, renvoyer maintenant</BoutonConfirmation>
        <button type="button" onClick={() => setOuvert(false)} className="h-11 rounded-lg px-4 text-[15px] font-medium text-encre-70 hover:text-encre">
          Annuler
        </button>
      </div>
    </form>
  );
}

/** E-mail « à vérifier » : Hugo indique s'il est parti (après un coup d'œil à sa copie cachée). */
export function BoutonsVerification({ action }: { action: ActionFormulaire }) {
  const [etat, envoyer] = useActionState(action, ETAT_INITIAL);
  return (
    <form action={envoyer} className="space-y-2">
      <Retour etat={etat} />
      <div className="flex flex-wrap gap-2">
        <BoutonChoix nom="parti" valeur="oui" principal>Je l&apos;ai reçu en copie : il est parti</BoutonChoix>
        <BoutonChoix nom="parti" valeur="non">Pas reçu : il n&apos;est pas parti</BoutonChoix>
      </div>
    </form>
  );
}

function BoutonChoix({ nom, valeur, principal, children }: { nom: string; valeur: string; principal?: boolean; children: React.ReactNode }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" name={nom} value={valeur} disabled={pending}
      className={`inline-flex h-10 items-center justify-center rounded-lg px-4 text-sm font-semibold transition disabled:opacity-60 ${
        principal ? "bg-encre text-white hover:bg-encre/90" : "border border-filet bg-surface text-encre-70 hover:border-encre/40 hover:text-encre"
      }`}>
      {children}
    </button>
  );
}

/** Bouton simple (annuler un brouillon, préparer l'e-mail d'un rappel…), avec message d'erreur. */
export function BoutonAction({ action, children, enCours, variante = "discret" }: {
  action: () => Promise<EtatFormulaire>;
  children: React.ReactNode;
  enCours: string;
  variante?: "principal" | "secondaire" | "discret";
}) {
  const [etat, envoyer] = useActionState(action, ETAT_INITIAL);
  return (
    <form action={envoyer} className="flex flex-col items-start gap-1.5">
      <BoutonEnvoi enCours={enCours} variante={variante}>{children}</BoutonEnvoi>
      {etat.erreur && <p className="max-w-sm text-[13px] font-medium text-signal">{etat.erreur}</p>}
    </form>
  );
}

/** Réglages SMTP. Le mot de passe n'est jamais réaffiché. */
export function FormulaireSmtp({ action, initial, motDePasseEnregistre }: { action: ActionFormulaire; initial: Record<string, string>; motDePasseEnregistre: boolean }) {
  const [etat, envoyer] = useActionState(action, ETAT_INITIAL);
  const valeur = (c: string) => etat.valeurs?.[c] ?? initial[c] ?? "";
  const erreur = (c: string) => etat.champs?.[c];
  return (
    <form action={envoyer} key={etat.tentative ?? 0} className="space-y-5" noValidate>
      <Retour etat={etat} />
      <Grille>
        <Champ libelle="Serveur SMTP" name="hote" required defaultValue={valeur("hote")} erreur={erreur("hote")} autoComplete="off" />
        <Grille>
          <Champ libelle="Port" name="port" required inputMode="numeric" defaultValue={valeur("port")} erreur={erreur("port")} autoComplete="off" />
          <Liste libelle="Chiffrement" name="chiffrement" defaultValue={valeur("chiffrement")} erreur={erreur("chiffrement")}
            options={[{ valeur: "ssl", libelle: "SSL/TLS (465)" }, { valeur: "starttls", libelle: "STARTTLS (587)" }]} />
        </Grille>
      </Grille>
      <Grille>
        <Champ libelle="Identifiant" name="utilisateur" required defaultValue={valeur("utilisateur")} erreur={erreur("utilisateur")} autoComplete="off" />
        <Champ libelle="Mot de passe de la boîte e-mail" name="mot_de_passe" type="password" autoComplete="new-password" erreur={erreur("mot_de_passe")}
          required={!motDePasseEnregistre}
          aide={motDePasseEnregistre ? "Enregistré (chiffré). Laissez vide pour le conserver." : "Il sera chiffré, jamais réaffiché ni écrit dans les journaux."} />
      </Grille>
      <Grille>
        <Champ libelle="Nom de l'expéditeur" name="nom_expediteur" required defaultValue={valeur("nom_expediteur")} erreur={erreur("nom_expediteur")} autoComplete="off" />
        <Champ libelle="Adresse de l'expéditeur" name="email_expediteur" type="email" required defaultValue={valeur("email_expediteur")} erreur={erreur("email_expediteur")} autoComplete="off" />
      </Grille>
      <Grille>
        <Champ libelle="Copie cachée de chaque envoi à" name="copie_cachee" type="email" defaultValue={valeur("copie_cachee")} erreur={erreur("copie_cachee")}
          autoComplete="off" aide="Vous recevez chaque e-mail envoyé ; le client ne le voit pas. Laissez vide pour ne pas recevoir de copie." />
        <Champ libelle="Réponses à (facultatif)" name="repondre_a" type="email" defaultValue={valeur("repondre_a")} erreur={erreur("repondre_a")}
          autoComplete="off" aide="Si les réponses doivent aller à une autre adresse que l'expéditeur." />
      </Grille>
      <BoutonEnvoi enCours="Enregistrement…">Enregistrer les réglages</BoutonEnvoi>
    </form>
  );
}

/** Essai des réglages : message envoyé à votre adresse de copie, jamais à un client. */
export function BoutonEssai({ action, adresse }: { action: ActionFormulaire; adresse: string }) {
  const [etat, envoyer] = useActionState(action, ETAT_INITIAL);
  return (
    <form action={envoyer} key={etat.tentative ?? 0} className="space-y-3">
      <Retour etat={etat} />
      <p className="text-sm text-encre-70">Un court message d&apos;essai sera envoyé à <strong className="text-encre">{adresse}</strong>.</p>
      <BoutonConfirmation>Envoyer un essai</BoutonConfirmation>
    </form>
  );
}

/** Code HTML de la signature ajoutée sous les e-mails écrits en texte. */
export function FormulaireSignature({ action, initial }: { action: ActionFormulaire; initial: string }) {
  const [etat, envoyer] = useActionState(action, ETAT_INITIAL);
  return (
    <form action={envoyer} key={etat.tentative ?? 0} className="space-y-5" noValidate>
      <Retour etat={etat} />
      <ZoneTexte libelle="Code HTML de la signature" name="signature" required rows={18} defaultValue={etat.valeurs?.signature ?? initial}
        erreur={etat.champs?.signature} spellCheck={false} style={{ fontFamily: "ui-monospace, Menlo, monospace", fontSize: 12, lineHeight: 1.5 }}
        aide="Collez le code de la signature (une page complète est acceptée : seul le contenu de <body> est gardé). Les scripts éventuels sont retirés." />
      <BoutonEnvoi enCours="Enregistrement…">Enregistrer la signature</BoutonEnvoi>
    </form>
  );
}

/** « Rétablir la signature d'origine », avec une confirmation. */
export function BoutonRetablirSignature({ action }: { action: ActionFormulaire }) {
  const [etat, envoyer] = useActionState(action, ETAT_INITIAL);
  const [confirmer, setConfirmer] = useState(false);
  return (
    <form action={envoyer} key={etat.tentative ?? 0} className="space-y-3">
      <Retour etat={etat} />
      {confirmer ? (
        <div className="flex flex-wrap items-center gap-3">
          <p className="text-sm text-encre-70">Votre signature modifiée sera remplacée par la signature d&apos;origine.</p>
          <BoutonConfirmationSimple>Oui, rétablir</BoutonConfirmationSimple>
          <button type="button" onClick={() => setConfirmer(false)} className="text-sm font-semibold underline underline-offset-4">Annuler</button>
        </div>
      ) : (
        <button type="button" onClick={() => setConfirmer(true)}
          className="inline-flex h-11 items-center justify-center rounded-lg border border-filet px-5 text-[15px] font-semibold text-encre transition hover:bg-encre/5">
          Rétablir la signature d&apos;origine…
        </button>
      )}
    </form>
  );
}

function BoutonConfirmationSimple({ children }: { children: React.ReactNode }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" name="confirmation" value="oui" disabled={pending}
      className="inline-flex h-11 items-center justify-center rounded-lg bg-signal px-5 text-[15px] font-semibold text-white transition hover:bg-signal/90 disabled:cursor-wait disabled:opacity-60">
      {pending ? "Enregistrement…" : children}
    </button>
  );
}

export function FormulaireModele({ action, initial, annuler, typesPrestation }: {
  action: ActionFormulaire;
  initial: Record<string, string>;
  annuler: string;
  typesPrestation: { valeur: string; libelle: string }[];
}) {
  const html = initial.format === "html";
  return (
    <CadreFormulaire action={action} initial={initial} annuler={annuler} bouton="Enregistrer le modèle">
      {(valeur, erreur) => (
        <>
          <input type="hidden" name="format" value={initial.format} />
          <Grille>
            <Champ libelle="Nom du modèle" name="nom" required maxLength={120} defaultValue={valeur("nom")} erreur={erreur("nom")} autoComplete="off" />
            <Liste libelle="Proposé pour les rappels de" name="type_prestation" defaultValue={valeur("type_prestation")} erreur={erreur("type_prestation")}
              options={[{ valeur: "", libelle: "— Aucun type (choix manuel) —" }, ...typesPrestation]}
              aide="Au moment de « Préparer l'e-mail », ce modèle sera proposé d'office pour ce type de prestation." />
          </Grille>
          <Champ libelle="Objet" name="objet" required maxLength={250} defaultValue={valeur("objet")} erreur={erreur("objet")} autoComplete="off" />
          {html ? (
            <ZoneTexte libelle="Code HTML de l'e-mail" name="corps" required rows={20} defaultValue={valeur("corps")} erreur={erreur("corps")}
              style={{ fontFamily: "ui-monospace, Menlo, monospace", fontSize: 12, lineHeight: 1.5 }} spellCheck={false}
              aide="Collez le code complet (de <!DOCTYPE …> à </html>). Les variables {{…}} sont remplacées ; les scripts éventuels sont retirés à l'enregistrement." />
          ) : (
            <ZoneTexte libelle="Message" name="corps" required rows={16} maxLength={20000} defaultValue={valeur("corps")} erreur={erreur("corps")} aide={AIDE_MESSAGE} />
          )}
        </>
      )}
    </CadreFormulaire>
  );
}

/** « Préparer l'e-mail » d'un rappel, avec le choix du modèle (le modèle proposé est présélectionné). */
export function FormulairePreparerRappel({ action, modeles, propose }: {
  action: ActionFormulaire;
  modeles: { valeur: string; libelle: string }[];
  propose: string;
}) {
  const [etat, envoyer] = useActionState(action, ETAT_INITIAL);
  return (
    <form action={envoyer} className="flex flex-col gap-1.5">
      <div className="flex flex-wrap items-center gap-2">
        <select name="modele" defaultValue={propose} aria-label="Modèle d'e-mail"
          className="h-10 min-w-0 flex-1 rounded-lg border border-filet bg-white px-3 text-sm">
          {modeles.map((m) => <option key={m.valeur} value={m.valeur}>{m.libelle}</option>)}
        </select>
        <BoutonEnvoi enCours="Préparation…" variante="secondaire">Préparer l&apos;e-mail</BoutonEnvoi>
      </div>
      {etat.erreur && <p className="max-w-sm text-[13px] font-medium text-signal">{etat.erreur}</p>}
    </form>
  );
}
