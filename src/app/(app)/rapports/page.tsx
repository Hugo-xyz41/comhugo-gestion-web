import type { Metadata } from "next";
import Link from "next/link";
import { BoutonRapport } from "@/components/fiches/formulaire-rapport";
import { ArrowRight, CalendarDays } from "lucide-react";
import { Bandeau, TitrePage, Vide } from "@/components/page";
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
    <div className="space-y-8">
      <TitrePage
        titre="Rapports quotidiens"
        actions={<BoutonRapport action={actionActualiserRapport} enCours="Calcul…">{duJour ? "Actualiser le rapport du jour" : "Calculer le rapport du jour"}</BoutonRapport>}
      >
        Chaque jour à partir de {reglages.heureRapport} h (heure de Paris), l&apos;application passe en revue vos prestations, rappels, e-mails, relances et
        alertes techniques. {reglages.emailRapport ? "Un résumé vous est envoyé par e-mail, à vous seul." : "Le résumé par e-mail est désactivé (Règles)."} Le rapport
        n&apos;envoie jamais rien à vos clients.
      </TitrePage>

      <Bandeau ton="sombre" className="-mt-8 sm:-mt-10">
        {duJour ? (
          <div className="flex flex-wrap items-center justify-between gap-6">
            <div>
              <p className="text-sm font-bold uppercase tracking-[0.18em] text-white/70">Aujourd&apos;hui · {formaterDate(duJour.jour)}</p>
              <div className="mt-3 flex flex-wrap gap-3">
                <span className={`rounded-2xl px-5 py-3 ring-1 ${duJour.urgents ? "bg-signal ring-signal" : "bg-white/[0.07] ring-white/15"}`}>
                  <span className="block text-4xl font-bold">{duJour.urgents}</span>
                  <span className="text-sm font-semibold text-white/85">urgent{duJour.urgents > 1 ? "s" : ""}</span>
                </span>
                <span className="rounded-2xl bg-white/[0.07] px-5 py-3 ring-1 ring-white/15">
                  <span className="block text-4xl font-bold">{duJour.aPrevoir}</span>
                  <span className="text-sm font-semibold text-white/85">à prévoir</span>
                </span>
              </div>
            </div>
            <Link href={`/rapports/${duJour.jour}`}
              className="inline-flex h-12 items-center gap-2 rounded-xl bg-white px-6 font-bold text-encre transition hover:bg-fond">
              Voir le rapport du jour <ArrowRight aria-hidden="true" className="size-4" />
            </Link>
          </div>
        ) : (
          <p className="text-lg font-semibold">
            Le rapport du jour n&apos;est pas encore calculé : il le sera à {reglages.heureRapport} h, ou tout de suite avec le bouton ci-dessus.
          </p>
        )}
      </Bandeau>

      <section aria-label="Anciens rapports">
        <h2 className="mb-4 flex items-center gap-3 text-xl font-bold tracking-tight">
          <span className="inline-flex size-10 items-center justify-center rounded-xl bg-encre text-white" aria-hidden="true"><CalendarDays className="size-5" /></span>
          Anciens rapports
        </h2>
        {rapports.length === 0 ? (
          <Vide>Aucun rapport pour l&apos;instant.</Vide>
        ) : (
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-5">
            {rapports.map((r) => (
              <li key={r.jour}>
                <Link href={`/rapports/${r.jour}`}
                  className={`flex h-full flex-col gap-2 rounded-3xl border border-l-4 border-filet bg-surface p-4 shadow-[0_2px_8px_rgb(17_0_32/0.06)] transition hover:-translate-y-0.5 hover:shadow-[0_10px_24px_rgb(17_0_32/0.12)] ${r.urgents ? "border-l-signal" : "border-l-heberge"}`}>
                  <span className="font-bold">{formaterDate(r.jour)}</span>
                  <span className="flex flex-wrap gap-2 text-sm">
                    <span className={`rounded-full px-2.5 py-0.5 font-semibold ${r.urgents ? "bg-signal text-white" : "bg-fond text-encre-70"}`}>{r.urgents} urgent{r.urgents > 1 ? "s" : ""}</span>
                    <span className="rounded-full bg-fond px-2.5 py-0.5 font-semibold text-encre-70">{r.aPrevoir} à prévoir</span>
                  </span>
                  <span className="mt-auto text-[12.5px] text-encre-70">
                    {r.emailStatut ? `Résumé : ${STATUTS_EMAIL[r.emailStatut].toLowerCase()}` : r.emailNote ? "Résumé non envoyé" : "Sans résumé"}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
