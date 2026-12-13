import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { FormulaireModele } from "@/components/fiches/formulaire-emails";
import { Carte, TitrePage } from "@/components/page";
import { exigerSession } from "@/lib/auth/requete";
import { db } from "@/lib/db";
import { VARIABLES_MODELE } from "@/lib/emails/format";
import { lireModele } from "@/lib/metier/emails";
import { actionModele } from "../../actions";

export const metadata: Metadata = { title: "Modèle d'e-mail — COM'HUGO GESTION WEB" };

export default async function PageModele({ params }: { params: Promise<{ id: string }> }) {
  await exigerSession();
  const { id } = await params;
  const nouveau = id === "nouveau";
  const modele = nouveau ? null : await lireModele(db(), id);
  if (!nouveau && !modele) notFound();
  return (
    <div className="space-y-6">
      <TitrePage titre={modele ? modele.nom : "Nouveau modèle"} fil={[{ href: "/emails", libelle: "E-mails" }, { href: "/emails/modeles", libelle: "Modèles" }]}>
        Variables : {Object.keys(VARIABLES_MODELE).map((v) => `{{${v}}}`).join(" · ")}
      </TitrePage>
      <Carte>
        <FormulaireModele action={actionModele.bind(null, modele?.id ?? null)} annuler="/emails/modeles"
          initial={{ nom: modele?.nom ?? "", objet: modele?.objet ?? "", corps: modele?.corps ?? "" }} />
      </Carte>
    </div>
  );
}
