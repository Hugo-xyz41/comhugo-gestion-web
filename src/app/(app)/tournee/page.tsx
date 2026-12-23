import type { Metadata } from "next";
import Link from "next/link";
import { CalendarCheck, ExternalLink, Puzzle, ShieldAlert } from "lucide-react";
import { BoutonFaitTournee } from "@/components/bouton-tournee";
import { Bandeau, TitrePage, Vide } from "@/components/page";
import { ListeAlertes } from "@/components/technique";
import { exigerSession } from "@/lib/auth/requete";
import { db } from "@/lib/db";
import { ancienneteMiseAJour } from "@/lib/metier/mises-a-jour";
import { tourneeMaintenance, type SiteTournee } from "@/lib/metier/tournee";
import { formaterDate } from "@/lib/metier/validation";
import { actionMiseAJourAvecEmail, actionMiseAJourSansEmail } from "../sites/actions";

export const metadata: Metadata = { title: "Tournée de maintenance — COM'HUGO GESTION WEB" };

const FRAICHEUR = {
  ok: "bg-heberge-fond text-heberge ring-heberge/30",
  bientot: "bg-amber-100 text-amber-900 ring-amber-500/40",
  retard: "bg-signal text-white ring-signal",
} as const;

function CarteSite({ s }: { s: SiteTournee }) {
  const urgent = s.alertes.some((a) => a.niveau === "urgent") || s.extensions.some((e) => e.faille);
  return (
    <li className={`flex flex-col gap-4 rounded-3xl border border-l-8 border-filet bg-surface p-5 shadow-[0_2px_8px_rgb(17_0_32/0.06)] sm:flex-row sm:items-start ${s.faitCeMois ? "border-l-emerald-600 opacity-80" : urgent ? "border-l-signal" : s.niveau === "retard" ? "border-l-signal/60" : s.niveau === "bientot" ? "border-l-amber-500" : "border-l-heberge"}`}>
      <div className="min-w-0 flex-1 space-y-3">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <Link href={`/sites/${s.id}`} className="text-[17px] font-bold hover:underline">{s.nom}</Link>
          <Link href={`/clients/${s.clientId}`} className="text-sm text-encre-45 hover:text-encre">{s.clientNom}</Link>
          {s.formule && <span className="rounded-full bg-maintenance/10 px-2 py-0.5 text-xs font-semibold text-maintenance">{s.formule}</span>}
          <a href={s.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-[13px] text-encre-70 hover:underline">
            <ExternalLink aria-hidden="true" className="size-3.5" />Ouvrir le site
          </a>
        </div>
        {s.rattaches.length > 0 && (
          <p className="text-sm text-encre-70"><strong className="text-encre">Multisite :</strong> la mise à jour vaut aussi pour {s.rattaches.join(", ")}. Un seul e-mail part au client.</p>
        )}
        <p className={`inline-flex flex-wrap items-center gap-1.5 rounded-full px-3 py-1 text-[13px] font-semibold ring-1 ${FRAICHEUR[s.niveau]}`}>
          <CalendarCheck aria-hidden="true" className="size-4" />
          {s.derniereMaj ? <>Dernière mise à jour le {formaterDate(s.derniereMaj)} · {ancienneteMiseAJour(s.derniereMaj)}</> : "Aucune mise à jour notée"}
        </p>
        {s.extensions.length > 0 && (
          <div className="rounded-xl bg-fond px-4 py-3 text-sm">
            <p className="mb-1.5 flex items-center gap-1.5 font-semibold"><Puzzle aria-hidden="true" className="size-4" />Extensions à mettre à jour ({s.extensions.length})</p>
            <ul className="flex flex-wrap gap-1.5">
              {s.extensions.map((e) => (
                <li key={e.nom} className={`rounded-lg px-2 py-1 text-[12.5px] ${e.faille ? "bg-signal text-white" : "bg-surface ring-1 ring-filet"}`}>
                  {e.faille && <ShieldAlert aria-label="Faille connue" className="mr-1 inline size-3.5 align-[-2px]" />}
                  <strong>{e.nom}</strong> {e.version ?? "?"}{e.derniere ? ` → ${e.derniere}` : ""}
                </li>
              ))}
            </ul>
          </div>
        )}
        <ListeAlertes alertes={s.alertes} />
      </div>
      <div className="shrink-0">
        <BoutonFaitTournee siteNom={s.nom} apercu={s.email}
          envoyer={actionMiseAJourAvecEmail.bind(null, s.id)} noterSansEmail={actionMiseAJourSansEmail.bind(null, s.id)} />
      </div>
    </li>
  );
}

export default async function PageTournee() {
  await exigerSession();
  const t = await tourneeMaintenance(db());
  const aFaire = t.sites.filter((s) => !s.faitCeMois);
  const faits = t.sites.filter((s) => s.faitCeMois);
  const pourcentage = t.total ? Math.round((t.faits / t.total) * 100) : 0;
  const failles = t.sites.reduce((n, s) => n + s.extensions.filter((e) => e.faille).length, 0);
  const extensions = t.sites.reduce((n, s) => n + s.extensions.length, 0);
  return (
    <div className="space-y-8">
      <TitrePage titre={`Tournée de maintenance — ${t.mois}`}>
        Tous les sites sous contrat de maintenance, du plus en retard au plus récent. Mettez le site à jour, puis cliquez sur « Fait » : la mise à jour
        est notée et, après votre confirmation, le client reçoit l&apos;e-mail « Votre site web a été mis à jour » (vous en copie).
      </TitrePage>

      <Bandeau ton="sombre" className="-mt-8 sm:-mt-10">
        <div className="grid gap-4 lg:grid-cols-[2fr_1fr_1fr]">
          <div className="rounded-2xl bg-white/[0.07] p-4 ring-1 ring-white/15">
            <p className="text-[13px] font-semibold opacity-85">Ce mois-ci</p>
            <p className="mt-1 text-3xl font-bold">{t.faits} / {t.total} sites mis à jour</p>
            <div className="mt-3 h-3 overflow-hidden rounded-full bg-white/15" role="progressbar" aria-valuenow={pourcentage} aria-valuemin={0} aria-valuemax={100} aria-label="Avancement de la tournée">
              <div className="h-full rounded-full bg-emerald-500" style={{ width: `${pourcentage}%` }} />
            </div>
          </div>
          <div className={`rounded-2xl p-4 ring-1 ${failles ? "bg-signal ring-signal" : "bg-white/[0.07] ring-white/15"}`}>
            <p className="text-[13px] font-semibold opacity-85">Failles connues</p>
            <p className="mt-1 text-4xl font-bold">{failles}</p>
          </div>
          <div className="rounded-2xl bg-white/[0.07] p-4 ring-1 ring-white/15">
            <p className="text-[13px] font-semibold opacity-85">Extensions à mettre à jour</p>
            <p className="mt-1 text-4xl font-bold">{extensions}</p>
          </div>
        </div>
      </Bandeau>

      {t.total === 0 ? (
        <Vide>Aucun site avec un contrat de maintenance actif.</Vide>
      ) : (
        <>
          <section aria-label="À faire ce mois-ci" className="space-y-4">
            <h2 className="text-xl font-bold tracking-tight">À faire ({aFaire.length})</h2>
            {aFaire.length === 0 ? <Vide>Bravo, tous les sites sont à jour ce mois-ci !</Vide> : <ul className="space-y-4">{aFaire.map((s) => <CarteSite key={s.id} s={s} />)}</ul>}
          </section>
          {faits.length > 0 && (
            <details className="group rounded-3xl border border-filet bg-surface p-5">
              <summary className="cursor-pointer text-lg font-bold">Déjà faits ce mois-ci ({faits.length})</summary>
              <ul className="mt-4 space-y-4">{faits.map((s) => <CarteSite key={s.id} s={s} />)}</ul>
            </details>
          )}
        </>
      )}
    </div>
  );
}
