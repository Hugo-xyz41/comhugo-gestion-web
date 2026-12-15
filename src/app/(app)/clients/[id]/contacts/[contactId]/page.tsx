import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { FormulaireContact } from "@/components/fiches/formulaire-contact";
import { Carte, TitrePage } from "@/components/page";
import { exigerSession } from "@/lib/auth/requete";
import { db } from "@/lib/db";
import { lireClient } from "@/lib/metier/clients";
import { lireContact, nomComplet } from "@/lib/metier/contacts";
import { actionModifierContact } from "../../../actions";

export const metadata: Metadata = { title: "Modifier le contact — COM'HUGO GESTION WEB" };

export default async function PageModifierContact({ params }: { params: Promise<{ id: string; contactId: string }> }) {
  await exigerSession();
  const { id, contactId } = await params;
  const [client, contact] = await Promise.all([lireClient(db(), id), lireContact(db(), contactId)]);
  if (!client || !contact || contact.clientId !== id) notFound();
  if (client.archiveLe || contact.archiveLe) redirect(`/clients/${id}#contacts`);
  const initial = Object.fromEntries(
    (["prenom", "nom", "fonction", "email", "email_secondaire", "telephone", "adresse", "code_postal", "ville", "pays", "notes"] as const).map(
      (c) => [c, contact[c] ?? ""],
    ),
  );
  return (
    <div className="mx-auto max-w-4xl">
      <TitrePage titre={`Modifier ${nomComplet(contact)}`} fil={[{ href: "/clients", libelle: "Clients" }, { href: `/clients/${id}`, libelle: client.nom }]} />
      <Carte>
        <FormulaireContact action={actionModifierContact.bind(null, contactId)} initial={initial} annuler={`/clients/${id}#contacts`} bouton="Enregistrer" />
      </Carte>
    </div>
  );
}
