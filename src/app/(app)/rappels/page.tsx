import type { Metadata } from "next";
import Link from "next/link";
import { BoutonCalcul, FormulaireTraiterRappel } from "@/components/fiches/formulaire-rappels";
import { BadgeTypeSite, Carte, TitrePage, Vide } from "@/components/page";
import { exigerSession } from "@/lib/auth/requete";
import { db } from "@/lib/db";
import { aujourdhuiParis, joursEntre } from "@/lib/metier/dates";
import { ETAPES_PERIODE } from "@/lib/metier/libelles";
import { formaterMontant } from "@/lib/metier/montants";
import { dernieresExecutions, listerRappels, STATUTS_RAPPEL } from "@/lib/metier/rappels";
import { lireReglages } from "@/lib/metier/reglages";
import { delaiTexte } from "@/lib/metier/renouvellements";
import { formaterDate, formaterHorodatage } from "@/lib/metier/validation";
import { actionLancerCalcul, actionTraiterRappel } from "./actions";
import { actionPreparerRappel } from "../emails/actions";
import { FormulairePreparerRappel } from "@/components/fiches/formulaire-emails";
import { listerModeles, modelePropose } from "@/lib/metier/emails";

export const metadata: Metadata = { title: "Rappels — COM'HUGO GESTION WEB" };

const lienFiltre = (actif: boolean) =>
  `rounded-md px-3 py-1.5 text-sm font-medium transition ${actif ? "bg-encre text-white" : "text-encre-70 hover:bg-fond hover:text-encre"}`;

export default async function PageRappels({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await exigerSession();
  const historique = (await searchParams).vue === "historique";
  const [rappels, executions, reglages, modeles] = await Promise.all([
    listerRappels(db(), { historique }),
    dernieresExecutions(db(), 1),
    lireReglages(db()),
    listerModeles(db()),
  ]);
  const pourRappels = modeles.filter((m) => !m.code.startsWith("prospection_"));
  const choixModeles = pourRappels.map((m) => ({ valeur: m.id, libelle: `${m.nom}${m.format === "html" ? " · HTML" : ""}` }));
  const aujourdhui = aujourdhuiParis();
  const derniere = executions[0];
  return (
    <>
      <TitrePage titre="Rappels de renouvellement" actions={<BoutonCalcul action={actionLancerCalcul} />}>
        Calculés chaque matin à partir de {reglages.heureCalcul} h, à J-{reglages.delaisRappels.join(", J-")} avant la{" "}
        <strong className="font-semibold text-encre">date limite de signature du devis</strong>. « Préparer l&apos;e-mail » crée un brouillon à partir du modèle :
        rien ne part avant que vous ne l&apos;envoyiez. Sinon, indiquez simplement si le rappel est traité. Règles détaillées et réglables dans{" "}
        <Link href="/regles" className="font-medium text-encre underline decoration-signal underline-offset-4">Règles</Link>.
        {derniere && (
          <span className="mt-1 block text-[13px] text-encre-45">
            Dernier calcul : {formaterHorodatage(derniere.debut)} ·{" "}
            {derniere.statut === "reussi" ? "réussi" : derniere.statut === "echec" ? <span className="font-semibold text-signal">en échec</span> : "en cours"}
          </span>
        )}
      </TitrePage>

      <nav aria-label="Vue" className="mb-5 flex gap-1">
        <Link href="/rappels" className={lienFiltre(!historique)} aria-current={!historique ? "page" : undefined}>À traiter</Link>
        <Link href="/rappels?vue=historique" className={lienFiltre(historique)} aria-current={historique ? "page" : undefined}>Historique</Link>
      </nav>

      {rappels.length === 0 ? (
        <Vide>{historique ? "Aucun rappel pour l'instant." : "Aucun rappel à traiter. Tout est à jour."}</Vide>
      ) : (
        <ul className="space-y-3">
          {rappels.map((r) => {
            const jours = joursEntre(aujourdhui, r.limiteDevis);
            const urgent = r.statut === "a_traiter" && jours <= 7;
            return (
              <li key={r.id}>
                <Carte>
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div className="min-w-0 space-y-1.5">
                      <p className="flex flex-wrap items-center gap-2">
                        <span className={`rounded-md px-2 py-0.5 text-sm font-bold ${urgent ? "bg-signal text-white" : "bg-encre text-white"}`}>
                          J-{r.delai}
                        </span>
                        <Link href={`/prestations/${r.prestationId}`} className="font-semibold hover:underline">{r.prestation}</Link>
                        <BadgeTypeSite type={r.siteType} />
                      </p>
                      <p className="text-sm text-encre-70">
                        <Link href={`/clients/${r.clientId}`} className="font-medium text-encre hover:underline">{r.clientNom}</Link> · {r.siteNom}
                      </p>
                      <p className="text-sm text-encre-70">
                        Signature avant le <strong className={urgent ? "text-signal" : "text-encre"}>{formaterDate(r.limiteDevis)}</strong> ({delaiTexte(jours)})
                        · échéance le {formaterDate(r.echeance)} · {formaterMontant(r.ttc)} TTC · {ETAPES_PERIODE[r.etape]}
                      </p>
                      {historique && (
                        <p className="text-[13px] text-encre-45">
                          Rappel du {formaterDate(r.date)} · <span className="font-medium text-encre-70">{STATUTS_RAPPEL[r.statut]}</span>
                          {r.traiteLe && ` le ${formaterHorodatage(r.traiteLe)}`}
                          {r.note && ` · « ${r.note} »`}
                        </p>
                      )}
                    </div>
                    {r.statut === "a_traiter" && (
                      <div className="w-full space-y-2 sm:w-auto sm:min-w-96">
                        <FormulairePreparerRappel action={actionPreparerRappel.bind(null, r.id)} modeles={choixModeles}
                          propose={modelePropose(pourRappels, r.type)?.id ?? ""} />
                        <FormulaireTraiterRappel action={actionTraiterRappel.bind(null, r.id)} />
                      </div>
                    )}
                  </div>
                </Carte>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
