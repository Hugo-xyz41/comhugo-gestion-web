import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { BoutonRetirerExtension, FormulaireExtension } from "@/components/fiches/formulaire-technique";
import { Carte, TitrePage } from "@/components/page";
import { exigerSession } from "@/lib/auth/requete";
import { db } from "@/lib/db";
import { lireSite } from "@/lib/metier/sites";
import { lireExtension } from "@/lib/metier/technique";
import { actionExtension, actionSupprimerExtension } from "../../../actions";

export const metadata: Metadata = { title: "Extension — COM'HUGO GESTION WEB" };

export default async function PageExtension({ params }: { params: Promise<{ id: string; extensionId: string }> }) {
  await exigerSession();
  const { id, extensionId } = await params;
  const site = await lireSite(db(), id);
  if (!site) notFound();
  const nouvelle = extensionId === "nouvelle";
  const e = nouvelle ? null : await lireExtension(db(), extensionId);
  if (!nouvelle && (!e || e.siteId !== id)) notFound();
  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <TitrePage titre={e ? e.nom : "Ajouter une extension"} fil={[{ href: "/sites", libelle: "Sites" }, { href: `/sites/${id}#extensions`, libelle: site.nom }]} />
      <Carte>
        <FormulaireExtension
          action={actionExtension.bind(null, id, e?.id ?? null)}
          annuler={`/sites/${id}#extensions`}
          bouton={e ? "Enregistrer" : "Ajouter l'extension"}
          initial={{
            nom: e?.nom ?? "", version: e?.version ?? "", active: e ? (e.active ? "oui" : "non") : "oui",
            verifiee_le: e?.verifieeLe ?? "", commentaires: e?.commentaires ?? "", identifiant: e?.identifiant ?? "",
          }}
        />
      </Carte>
      {e && (
        <Carte>
          <BoutonRetirerExtension action={actionSupprimerExtension.bind(null, id, e.id)} nom={e.nom} />
        </Carte>
      )}
    </div>
  );
}
