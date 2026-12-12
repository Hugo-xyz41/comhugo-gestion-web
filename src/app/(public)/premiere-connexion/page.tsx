import type { Metadata } from "next";
import Link from "next/link";
import { renderSVG } from "uqr";
import { EnTete } from "@/components/en-tete";
import { lireLienInstallation, secretEnAttente } from "@/lib/auth/installation";
import { db } from "@/lib/db";
import { secretLisible, uriOtpauth } from "@/lib/securite/totp";
import { EtapeActivation, FormulaireIdentifiants } from "./formulaires";

export const metadata: Metadata = { title: "Création du compte — COM'HUGO GESTION WEB" };

type Proprietes = { searchParams: Promise<{ jeton?: string | string[] }> };

export default async function PagePremiereConnexion({ searchParams }: Proprietes) {
  const { jeton: brut } = await searchParams;
  const jeton = typeof brut === "string" ? brut : "";
  const lien = await lireLienInstallation(db(), jeton);

  if (!lien) {
    return (
      <>
        <EnTete titre="Lien non valable">
          Ce lien a déjà été utilisé, a expiré (il est valable 30 minutes) ou a été remplacé par un lien plus récent.
          Demandez un nouveau lien si nécessaire.
        </EnTete>
        <Link href="/connexion" className="inline-flex h-11 items-center rounded-lg bg-encre px-5 text-[15px] font-semibold text-white">
          Aller à la connexion
        </Link>
      </>
    );
  }

  const titre = lien.type === "creation" ? "Création de votre compte" : "Réinitialisation de votre compte";
  const enAttente = lien.identifiantsSaisis ? await secretEnAttente(db(), jeton) : null;

  if (!enAttente) {
    return (
      <>
        <EnTete etape="Étape 1 sur 3 · Identifiants" titre={titre}>
          {lien.type === "creation"
            ? "Choisissez l'adresse e-mail et le mot de passe qui vous serviront à vous connecter."
            : "Choisissez un nouveau mot de passe. Votre double authentification sera elle aussi renouvelée."}
        </EnTete>
        <FormulaireIdentifiants jeton={jeton} emailPropose={lien.emailEnAttente ?? lien.emailActuel ?? ""} />
      </>
    );
  }

  const emetteur = process.env.APP_ENV === "production" ? "COM'HUGO Gestion" : "COM'HUGO Gestion (préprod)";
  const qr = renderSVG(uriOtpauth(enAttente.secret, enAttente.email, emetteur));
  return (
    <EtapeActivation
      jeton={jeton}
      titre={titre}
      reinitialisation={lien.type === "reset"}
      qrSvg={qr}
      cleManuelle={secretLisible(enAttente.secret)}
      email={enAttente.email}
    />
  );
}
