import type { Metadata } from "next";
import Link from "next/link";
import { Carte, TitrePage, Vide } from "@/components/page";
import { ListeAlertes, PastilleNiveau } from "@/components/technique";
import { exigerSession } from "@/lib/auth/requete";
import { db } from "@/lib/db";
import { dernierControle, listerInterventions } from "@/lib/metier/technique";
import { formaterHorodatage } from "@/lib/metier/validation";

export const metadata: Metadata = { title: "Interventions techniques — COM'HUGO GESTION WEB" };

export default async function PageTechnique() {
  await exigerSession();
  const [liste, controle] = await Promise.all([listerInterventions(db(), { avecFichesVides: true }), dernierControle(db())]);
  const interventions = liste.filter((i) => i.alertes.some((a) => a.code !== "fiche_vide"));
  const vides = liste.filter((i) => i.alertes.every((a) => a.code === "fiche_vide"));
  return (
    <div className="space-y-6">
      <TitrePage titre="Interventions techniques">
        Sites actifs dont la fiche technique signale un point à traiter, les plus urgents d&apos;abord. Calculé à partir de vos fiches et du contrôle
        automatique de chaque nuit ; aucun e-mail n&apos;est envoyé.
        <span className="mt-1 block text-[13px] text-encre-45">
          {controle ? `Dernier contrôle automatique : ${formaterHorodatage(controle.debut)}${controle.statut === "echec" ? " (échec)" : controle.statut === "en_cours" ? " (en cours)" : ""}` : "Le premier contrôle automatique aura lieu cette nuit (ou ce matin)."}
        </span>
      </TitrePage>
      {interventions.length === 0 ? (
        <Vide>Aucune intervention à prévoir.</Vide>
      ) : (
        <ul className="space-y-3">
          {interventions.map((i) => (
            <li key={i.siteId} className="rounded-2xl border border-filet bg-surface p-5">
              <div className="mb-3 flex flex-wrap items-center gap-3">
                <PastilleNiveau niveau={i.alertes[0].niveau} />
                <Link href={`/sites/${i.siteId}`} className="font-semibold hover:underline">{i.siteNom}</Link>
                <Link href={`/clients/${i.clientId}`} className="text-sm text-encre-45 hover:text-encre">{i.clientNom}</Link>
              </div>
              <ListeAlertes alertes={i.alertes.filter((a) => a.code !== "fiche_vide")} />
            </li>
          ))}
        </ul>
      )}
      {vides.length > 0 && (
        <Carte titre={`Fiches techniques à remplir (${vides.length})`}>
          <ul className="flex flex-wrap gap-2 text-sm">
            {vides.map((i) => (
              <li key={i.siteId}>
                <Link href={`/sites/${i.siteId}`} className="inline-flex rounded-full border border-filet px-3 py-1 hover:border-encre/40">{i.siteNom}</Link>
              </li>
            ))}
          </ul>
        </Carte>
      )}
    </div>
  );
}
