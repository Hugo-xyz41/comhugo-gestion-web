"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { CodesSecours } from "@/components/codes-secours";
import { EnTete } from "@/components/en-tete";
import { Alerte, BoutonEnvoi, Champ, ETAT_INITIAL } from "@/components/formulaire";
import { actionInstallationActivation, actionInstallationIdentifiants, actionInstallationRetour } from "../actions";

export function FormulaireIdentifiants({ jeton, emailPropose }: { jeton: string; emailPropose: string }) {
  const [etat, action] = useActionState(actionInstallationIdentifiants, ETAT_INITIAL);
  return (
    <form action={action} className="space-y-5">
      <input type="hidden" name="jeton" value={jeton} />
      {etat.erreur && <Alerte>{etat.erreur}</Alerte>}
      <Champ libelle="Adresse e-mail" name="email" type="email" autoComplete="username" defaultValue={emailPropose} required />
      <Champ
        libelle="Mot de passe"
        name="mot_de_passe"
        type="password"
        autoComplete="new-password"
        minLength={12}
        maxLength={128}
        aide="12 caractères minimum. Idéalement, laissez votre gestionnaire de mots de passe en créer un."
        required
      />
      <Champ libelle="Confirmation du mot de passe" name="confirmation" type="password" autoComplete="new-password" required />
      <div className="pt-1">
        <BoutonEnvoi enCours="Enregistrement…">Continuer</BoutonEnvoi>
      </div>
    </form>
  );
}

type ProprietesActivation = {
  jeton: string;
  titre: string;
  reinitialisation: boolean;
  qrSvg: string;
  cleManuelle: string;
  email: string;
};

export function EtapeActivation({ jeton, titre, reinitialisation, qrSvg, cleManuelle, email }: ProprietesActivation) {
  const [etat, action] = useActionState(actionInstallationActivation, ETAT_INITIAL);
  const [range, setRange] = useState(false);

  if (etat.codes) {
    return (
      <>
        <EnTete etape="Étape 3 sur 3 · Codes de secours" titre={reinitialisation ? "Compte réinitialisé" : "Compte créé"}>
          Voici vos 10 codes de secours. Chacun permet <strong>une</strong> connexion si vous n&apos;avez plus accès à
          votre téléphone. <strong>Ils ne seront plus jamais affichés</strong> : rangez-les dans votre gestionnaire de mots
          de passe.
        </EnTete>
        <div className="space-y-6">
          <CodesSecours codes={etat.codes} />
          {reinitialisation && <Alerte type="info">Toutes les sessions ouvertes auparavant ont été fermées.</Alerte>}
          <label className="flex items-start gap-3 text-sm text-encre">
            <input
              type="checkbox"
              checked={range}
              onChange={(e) => setRange(e.target.checked)}
              className="mt-0.5 size-4 accent-[#110020]"
            />
            J&apos;ai rangé mes codes de secours en lieu sûr.
          </label>
          {range && (
            <Link href="/connexion" className="inline-flex h-11 items-center rounded-lg bg-encre px-5 text-[15px] font-semibold text-white">
              Me connecter
            </Link>
          )}
        </div>
      </>
    );
  }

  return (
    <>
      <EnTete etape="Étape 2 sur 3 · Double authentification" titre={titre}>
        Ouvrez votre application d&apos;authentification (Google Authenticator, 1Password, Bitwarden…), ajoutez un compte en
        scannant ce QR code, puis saisissez le code à 6 chiffres qu&apos;elle affiche.
      </EnTete>
      <div className="space-y-6">
        <div className="mx-auto w-52 rounded-xl border border-filet bg-white p-3 [&>svg]:h-auto [&>svg]:w-full" aria-label="QR code à scanner" role="img" dangerouslySetInnerHTML={{ __html: qrSvg }} />
        <div className="rounded-lg bg-fond px-4 py-3 text-[13px] leading-relaxed text-encre-70">
          Impossible de scanner ? Ajoutez le compte <span className="font-medium text-encre">{email}</span> à la main avec
          cette clé :
          <span className="mt-1 block select-all font-mono text-sm tracking-wider text-encre">{cleManuelle}</span>
        </div>
        <form action={action} className="space-y-5">
          <input type="hidden" name="jeton" value={jeton} />
          {etat.erreur && <Alerte>{etat.erreur}</Alerte>}
          <Champ
            libelle="Code à 6 chiffres"
            name="code"
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="[0-9 ]{6,7}"
            maxLength={7}
            placeholder="123456"
            className="font-mono text-lg tracking-[0.3em]"
            required
          />
          <BoutonEnvoi enCours="Vérification…">Activer</BoutonEnvoi>
        </form>
        <form action={actionInstallationRetour} className="border-t border-filet pt-5">
          <input type="hidden" name="jeton" value={jeton} />
          <button type="submit" className="text-sm font-medium text-encre-70 underline decoration-filet underline-offset-4 hover:text-encre">
            Modifier l&apos;e-mail ou le mot de passe
          </button>
        </form>
      </div>
    </>
  );
}
