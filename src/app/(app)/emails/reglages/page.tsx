import type { Metadata } from "next";
import { BoutonEssai, FormulaireSmtp } from "@/components/fiches/formulaire-emails";
import { Alerte } from "@/components/formulaire";
import { Carte, TitrePage } from "@/components/page";
import { exigerSession } from "@/lib/auth/requete";
import { db } from "@/lib/db";
import { lireReglagesSmtp, SMTP_PROPOSE } from "@/lib/metier/emails";
import { formaterHorodatage } from "@/lib/metier/validation";
import { actionEssai, actionReglagesSmtp } from "../actions";

export const metadata: Metadata = { title: "Réglages d'envoi — COM'HUGO GESTION WEB" };

export default async function PageReglagesEmails() {
  await exigerSession();
  const smtp = await lireReglagesSmtp(db());
  const env = process.env.APP_ENV;
  const initial = smtp
    ? {
        hote: smtp.hote,
        port: String(smtp.port),
        chiffrement: smtp.chiffre ? "ssl" : "starttls",
        utilisateur: smtp.utilisateur,
        nom_expediteur: smtp.nomExpediteur,
        email_expediteur: smtp.emailExpediteur,
        repondre_a: smtp.repondreA ?? "",
        copie_cachee: smtp.copieCachee ?? "",
        signature: smtp.signature ?? "",
      }
    : SMTP_PROPOSE;
  return (
    <div className="space-y-6">
      <TitrePage titre="Réglages d'envoi" fil={[{ href: "/emails", libelle: "E-mails" }]}>
        Boîte e-mail utilisée pour envoyer les messages. Le mot de passe est chiffré dans la base et n&apos;est jamais réaffiché.
        {smtp && <span className="mt-1 block text-[13px] text-encre-45">Dernière modification : {formaterHorodatage(smtp.modifieLe)}</span>}
      </TitrePage>
      {env === "preproduction" && (
        <Alerte type="info">
          Préproduction : tous les e-mails partent uniquement à l&apos;adresse de test{" "}
          <strong>{process.env.EMAIL_REDIRECTION || "(non configurée : aucun envoi possible)"}</strong>, jamais aux clients.
        </Alerte>
      )}
      <Carte titre="Messagerie">
        <FormulaireSmtp action={actionReglagesSmtp} initial={initial} motDePasseEnregistre={Boolean(smtp?.motDePasseEnregistre)} />
      </Carte>
      {smtp?.motDePasseEnregistre && (
        <Carte titre="Vérifier les réglages">
          <BoutonEssai action={actionEssai} adresse={env === "preproduction" ? process.env.EMAIL_REDIRECTION || "—" : (smtp.copieCachee ?? smtp.emailExpediteur)} />
        </Carte>
      )}
    </div>
  );
}
