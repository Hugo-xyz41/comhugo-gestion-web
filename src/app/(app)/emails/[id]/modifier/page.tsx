import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { FormulaireEmail } from "@/components/fiches/formulaire-emails";
import { Carte, TitrePage } from "@/components/page";
import { exigerSession } from "@/lib/auth/requete";
import { db } from "@/lib/db";
import { adressesClient, lireEmail } from "@/lib/metier/emails";
import { actionModifierBrouillon } from "../../actions";

export const metadata: Metadata = { title: "Modifier un e-mail — COM'HUGO GESTION WEB" };

export default async function PageModifierEmail({ params }: { params: Promise<{ id: string }> }) {
  await exigerSession();
  const { id } = await params;
  const email = await lireEmail(db(), id);
  if (!email) notFound();
  if (email.statut !== "brouillon" && email.statut !== "erreur") redirect(`/emails/${id}`);
  const adresses = email.clientId ? await adressesClient(db(), email.clientId) : [];
  return (
    <div className="space-y-6">
      <TitrePage titre="Modifier l'e-mail" fil={[{ href: "/emails", libelle: "E-mails" }, { href: `/emails/${id}`, libelle: email.objet }]} />
      <Carte>
        <FormulaireEmail
          action={actionModifierBrouillon.bind(null, id)}
          annuler={`/emails/${id}`}
          adresses={adresses}
          html={email.format === "html"}
          initial={{ destinataire: email.destinataire, objet: email.objet, message: email.source }}
        />
      </Carte>
    </div>
  );
}
