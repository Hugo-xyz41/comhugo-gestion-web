import type { Metadata } from "next";
import Link from "next/link";
import { Alerte } from "@/components/formulaire";
import { LienBouton, TitrePage } from "@/components/page";
import { SuiviEnvoisAuto } from "@/components/suivi-envois-auto";
import { exigerSession } from "@/lib/auth/requete";
import { db } from "@/lib/db";
import { lireReglages } from "@/lib/metier/reglages";
import { suiviEnvoisAuto } from "@/lib/metier/relances-auto";
import { actionSuiviEnvoisAuto } from "../actions";

export const metadata: Metadata = { title: "E-mails automatiques — COM'HUGO GESTION WEB" };

export default async function PageEnvoisAuto() {
  await exigerSession();
  const [reglages, sites] = await Promise.all([lireReglages(db()), suiviEnvoisAuto(db())]);
  return (
    <>
      <TitrePage titre="E-mails automatiques de fin de contrat"
        fil={[{ href: "/emails", libelle: "E-mails" }]}
        actions={<LienBouton href="/regles#fin-contrat" variante="secondaire">Régler l&apos;envoi automatique</LienBouton>}>
        Tous les e-mails de fin de contrat partis tout seuls ({reglages.paliersFinContrat.map((p) => `J-${p}`).join(", ")}), site par site.
        Tapez le nom d&apos;un site ou d&apos;un client : les résultats s&apos;affichent au fur et à mesure, avec les envois déjà faits et ceux à venir.
      </TitrePage>
      {!reglages.finContratAuto && (
        <div className="mb-5">
          <Alerte type="info">
            L&apos;envoi automatique est actuellement <strong>désactivé</strong> : aucun nouvel e-mail ne part tout seul. Les envois « prévus » ne partiront
            que si vous l&apos;activez dans <Link href="/regles#fin-contrat" className="font-semibold underline decoration-signal underline-offset-4">Règles</Link>.
          </Alerte>
        </div>
      )}
      <SuiviEnvoisAuto initial={sites} chercher={actionSuiviEnvoisAuto} />
    </>
  );
}
