import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { FormulaireProfil } from "@/components/fiches/formulaire-technique";
import { Carte, TitrePage } from "@/components/page";
import { exigerSession } from "@/lib/auth/requete";
import { db } from "@/lib/db";
import { lireSite } from "@/lib/metier/sites";
import { lireProfil } from "@/lib/metier/technique";
import { actionProfil } from "../../actions";

export const metadata: Metadata = { title: "Fiche technique — COM'HUGO GESTION WEB" };

const ouiNon = (v: boolean | null) => (v === null ? "" : v ? "oui" : "non");

export default async function PageFicheTechnique({ params }: { params: Promise<{ id: string }> }) {
  await exigerSession();
  const { id } = await params;
  const site = await lireSite(db(), id);
  if (!site) notFound();
  const p = await lireProfil(db(), id);
  return (
    <div className="mx-auto max-w-4xl">
      <TitrePage titre={`Fiche technique — ${site.nom}`} fil={[{ href: "/sites", libelle: "Sites" }, { href: `/sites/${id}`, libelle: site.nom }]}>
        Toutes les informations sont facultatives. Aucun mot de passe : indiquez seulement où le trouver dans votre gestionnaire de mots de passe.
      </TitrePage>
      {site.reseau && (
        <p className="mb-4 px-2 text-sm text-encre-70">
          Site d&apos;un multisite : laissez vide tout ce qui est commun au réseau (WordPress, PHP, sauvegardes…), la fiche de {site.reseauNom} s&apos;applique. Ne remplissez ici que ce qui est différent pour ce site.
        </p>
      )}
      <Carte>
        <FormulaireProfil
          action={actionProfil.bind(null, id)}
          annuler={`/sites/${id}`}
          initial={{
            cms: p?.cms ?? "", wp_version: p?.wpVersion ?? "", theme: p?.theme ?? "", theme_version: p?.themeVersion ?? "",
            constructeur: p?.constructeur ?? "", php_version: p?.phpVersion ?? "", base_version: p?.baseVersion ?? "",
            serveur: p?.serveur ?? "", type_hebergement: p?.typeHebergement ?? "", domaine: p?.domaine ?? "",
            ssl_actif: ouiNon(p?.sslActif ?? null), ssl_expire_le: p?.sslExpireLe ?? "", parefeu: p?.parefeu ?? "",
            antispam: p?.antispam ?? "", extension_securite: p?.extensionSecurite ?? "", sauvegardes_auto: ouiNon(p?.sauvegardesAuto ?? null),
            frequence_sauvegardes: p?.frequenceSauvegardes ?? "", derniere_sauvegarde: p?.derniereSauvegardeVerifiee ?? "",
            protection_admin: p?.protectionAdmin ?? "", double_authentification: ouiNon(p?.doubleAuthentification ?? null),
            autres_securite: p?.autresSecurite ?? "", reference_acces: p?.referenceAcces ?? "", notes: p?.notes ?? "", verifiee: "",
          }}
        />
      </Carte>
    </div>
  );
}
