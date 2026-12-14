import type { Metadata } from "next";
import Link from "next/link";
import { BoutonRapport } from "@/components/fiches/formulaire-rapport";
import { Carte, LienBouton, TitrePage, Vide } from "@/components/page";
import { exigerSession } from "@/lib/auth/requete";
import { db } from "@/lib/db";
import { aujourdhuiParis } from "@/lib/metier/dates";
import { STATUTS_EMAIL } from "@/lib/metier/libelles";
import { listerRapports } from "@/lib/metier/rapport";
import { lireReglages } from "@/lib/metier/reglages";
import { formaterDate } from "@/lib/metier/validation";
import { actionActualiserRapport } from "./actions";

export const metadata: Metadata = { title: "Rapports quotidiens" };

export default async function PageRapports() {
  await exigerSession();
  const [rapports, reglages] = await Promise.all([listerRapports(db()), lireReglages(db())]);
  const aujourdhui = aujourdhuiParis();
  const duJour = rapports.find((r) => r.jour === aujourdhui);
  return (
    <>
      <TitrePage
        titre="Rapports quotidiens"
        actions={<BoutonRapport action={actionActualiserRapport} enCours="Calcul…">{duJour ? "Actualiser le rapport du jour" : "Calculer le rapport du jour"}</BoutonRapport>}
      >
        Chaque jour à partir de {reglages.heureRapport} h (heure de Paris), l&apos;application passe en revue vos prestations, rappels, e-mails, relances et
        alertes techniques. {reglages.emailRapport ? "Un résumé vous est envoyé par e-mail, à vous seul." : "Le résumé par e-mail est désactivé (Règles)."} Le rapport
        n&apos;envoie jamais rien à vos clients.
      </TitrePage>

      {duJour ? (
        <div className="mb-6 flex flex-wrap items-center justify-between gap-4 rounded-2xl border-2 border-encre bg-surface p-5">
          <div>
            <p className="text-sm text-encre-45">Aujourd&apos;hui</p>
            <p className="text-xl font-semibold">
              {duJour.urgents} urgent{duJour.urgents > 1 ? "s" : ""} · {duJour.aPrevoir} à prévoir
            </p>
          </div>
          <LienBouton href={`/rapports/${duJour.jour}`}>Voir le rapport du jour</LienBouton>
        </div>
      ) : (
        <div className="mb-6">
          <Vide>Le rapport du jour n&apos;est pas encore calculé : il le sera à {reglages.heureRapport} h, ou tout de suite avec le bouton ci-dessus.</Vide>
        </div>
      )}

      <Carte titre="Anciens rapports">
        {rapports.length === 0 ? (
          <Vide>Aucun rapport pour l&apos;instant.</Vide>
        ) : (
          <ul className="divide-y divide-filet">
            {rapports.map((r) => (
              <li key={r.jour}>
                <Link href={`/rapports/${r.jour}`} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1 py-3 hover:text-encre">
                  <span className="font-semibold underline-offset-4 hover:underline">{formaterDate(r.jour)}</span>
                  <span className="flex flex-wrap items-center gap-x-4 text-sm text-encre-70">
                    <span className={r.urgents ? "font-semibold text-signal" : ""}>{r.urgents} urgent{r.urgents > 1 ? "s" : ""}</span>
                    <span>{r.aPrevoir} à prévoir</span>
                    <span className="text-encre-45">
                      {r.emailStatut ? `Résumé : ${STATUTS_EMAIL[r.emailStatut].toLowerCase()}` : r.emailNote ? "Résumé non envoyé" : "Sans résumé"}
                    </span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Carte>
    </>
  );
}
