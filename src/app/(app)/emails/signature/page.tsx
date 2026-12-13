import type { Metadata } from "next";
import { BoutonRetablirSignature, FormulaireSignature } from "@/components/fiches/formulaire-emails";
import { Carte, TitrePage } from "@/components/page";
import { exigerSession } from "@/lib/auth/requete";
import { db } from "@/lib/db";
import { composerMessage } from "@/lib/emails/format";
import { lireSignature } from "@/lib/metier/emails";
import { formaterHorodatage } from "@/lib/metier/validation";
import { actionRetablirSignature, actionSignature } from "../actions";

export const metadata: Metadata = { title: "Signature e-mail — COM'HUGO GESTION WEB" };

const EXEMPLE =
  "Bonjour Marie,\n\nLe contrat de maintenance de votre site arrive à échéance le 15 janvier 2027.\nJe vous en propose le renouvellement pour une nouvelle année : répondez simplement à ce message pour me confirmer votre choix.\n\nJe reste disponible pour en parler.\n\nBien cordialement,\nHugo";

export default async function PageSignature() {
  await exigerSession();
  const signature = await lireSignature(db());
  const apercu = composerMessage({ objet: "Aperçu", corps: EXEMPLE, signature: signature.html }).html;
  return (
    <div className="space-y-6">
      <TitrePage titre="Signature e-mail" fil={[{ href: "/emails", libelle: "E-mails" }]}>
        Ajoutée sous chaque e-mail écrit en texte (rappels, devis, prospection, e-mails libres). Ces e-mails restent sans mise en page,
        comme un message écrit à la main ; les modèles HTML gardent leur propre signature.
        <span className="mt-1 block text-[13px] text-encre-45">
          {signature.modifieLe ? `Dernière modification : ${formaterHorodatage(signature.modifieLe)}` : "Signature d'origine (jamais modifiée)."}
        </span>
      </TitrePage>
      <Carte titre="Aperçu d'un e-mail (texte d'exemple)">
        <iframe title="Aperçu d'un e-mail avec la signature" sandbox="" srcDoc={apercu} className="h-[560px] w-full rounded-lg border border-filet bg-white" />
      </Carte>
      <Carte titre="Modifier la signature">
        <FormulaireSignature action={actionSignature} initial={signature.html} />
      </Carte>
      {signature.personnalisee && (
        <Carte titre="Revenir à la signature d'origine">
          <BoutonRetablirSignature action={actionRetablirSignature} />
        </Carte>
      )}
    </div>
  );
}
