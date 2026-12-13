import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { FormulaireModele } from "@/components/fiches/formulaire-emails";
import { Carte, TitrePage } from "@/components/page";
import { exigerSession } from "@/lib/auth/requete";
import { db } from "@/lib/db";
import { delaiEcheance, remplirVariablesHtml, VARIABLES_MODELE } from "@/lib/emails/format";
import { lireModele } from "@/lib/metier/emails";
import { TYPES_PRESTATION } from "@/lib/metier/libelles";
import { actionModele } from "../../actions";

export const metadata: Metadata = { title: "Modèle d'e-mail — COM'HUGO GESTION WEB" };

/** Valeurs d'exemple pour l'aperçu d'un modèle HTML. */
const EXEMPLE = {
  prenom: "Marie", nom_contact: "Marie Martin", client: "Boulangerie Martin", site: "Site vitrine", adresse_site: "https://exemple.fr",
  prestation: "maintenance", formule: "Corrective", echeance: "15 janvier 2027", delai_echeance: delaiEcheance(30), date_limite: "16 décembre 2026",
  jours_restants: "30", montant_ht: "180,00 €", montant_ttc: "216,00 €",
};

export default async function PageModele({ params, searchParams }: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await exigerSession();
  const { id } = await params;
  const nouveau = id === "nouveau";
  const modele = nouveau ? null : await lireModele(db(), id);
  if (!nouveau && !modele) notFound();
  const format = modele?.format ?? ((await searchParams).format === "html" ? "html" : "texte");
  return (
    <div className="space-y-6">
      <TitrePage titre={modele ? modele.nom : format === "html" ? "Nouveau modèle HTML" : "Nouveau modèle texte"}
        fil={[{ href: "/emails", libelle: "E-mails" }, { href: "/emails/modeles", libelle: "Modèles" }]}>
        Variables : {Object.keys(VARIABLES_MODELE).map((v) => `{{${v}}}`).join(" · ")}
      </TitrePage>
      <Carte>
        <FormulaireModele action={actionModele.bind(null, modele?.id ?? null)} annuler="/emails/modeles"
          typesPrestation={Object.entries(TYPES_PRESTATION).map(([valeur, libelle]) => ({ valeur, libelle }))}
          initial={{ nom: modele?.nom ?? "", format, type_prestation: modele?.typePrestation ?? "", objet: modele?.objet ?? "", corps: modele?.corps ?? "" }} />
      </Carte>
      {modele?.format === "html" && (
        <Carte titre="Aperçu (avec des valeurs d'exemple : « dans 30 jours »)">
          <iframe title="Aperçu du modèle" sandbox="" srcDoc={remplirVariablesHtml(modele.corps, EXEMPLE)}
            className="h-[900px] w-full rounded-lg border border-filet bg-white" />
        </Carte>
      )}
    </div>
  );
}
