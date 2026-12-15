import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { FormulairePrestation } from "@/components/fiches/formulaire-prestation";
import { BadgeTypeSite, Carte, TitrePage } from "@/components/page";
import { exigerSession } from "@/lib/auth/requete";
import { db } from "@/lib/db";
import { listerFormules } from "@/lib/metier/formules";
import { tauxSaisie } from "@/lib/metier/montants";
import { lireReglages } from "@/lib/metier/reglages";
import { lireSite } from "@/lib/metier/sites";
import { actionCreerPrestation } from "../actions";
import { optionsFormules } from "../options";

export const metadata: Metadata = { title: "Nouvelle prestation — COM'HUGO GESTION WEB" };

export default async function PageNouvellePrestation({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await exigerSession();
  const { site: siteId, depuis } = await searchParams;
  const site = typeof siteId === "string" ? await lireSite(db(), siteId) : null;
  if (!site) notFound();
  if (site.archiveLe || site.clientArchive) redirect(`/clients/${site.clientId}#sites`);
  const formules = optionsFormules(await listerFormules(db()), site.type_site);
  const reglages = await lireReglages(db());
  const defauts = { delaiDevis: reglages.delaiDevisJours, tva: tauxSaisie(reglages.tvaDefaut) };
  return (
    <div className="mx-auto max-w-4xl">
      <TitrePage
        titre="Nouvelle prestation"
        fil={[
          { href: "/clients", libelle: "Clients" },
          { href: `/clients/${site.clientId}`, libelle: site.clientNom },
          { href: `/sites/${site.id}`, libelle: site.nom },
        ]}
      >
        <span className="flex flex-wrap items-center gap-2">
          Pour le site <strong className="font-semibold text-encre">{site.nom}</strong> <BadgeTypeSite type={site.type_site} />
        </span>
      </TitrePage>
      <Carte>
        <FormulairePrestation
          action={actionCreerPrestation.bind(null, site.id)}
          initial={{ tva: defauts.tva, etape: "en_cours" }}
          defauts={defauts}
          annuler={depuis === "site" ? `/sites/${site.id}#maintenance` : `/clients/${site.clientId}#sites`}
          retour={depuis === "site" ? "site" : undefined}
          bouton="Ajouter la prestation"
          formules={formules}
          creation
        />
      </Carte>
    </div>
  );
}
