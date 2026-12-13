import type { Metadata } from "next";
import Link from "next/link";
import { Archive, CircleSlash, Clock, Euro, FileText, Layers, TriangleAlert, Wrench } from "lucide-react";
import { DefilementColonnes } from "@/components/defilement-mois";
import { ICONES, Picto } from "@/components/icones";
import { LogoSite } from "@/components/logo-site";
import { LegendeSites, RepereHeberge, TitrePage } from "@/components/page";
import { exigerSession } from "@/lib/auth/requete";
import { db } from "@/lib/db";
import { VUES, type Vue } from "@/lib/metier/calendrier";
import { aujourdhuiParis } from "@/lib/metier/dates";
import { formaterMontant } from "@/lib/metier/montants";
import { lireTableau, tonEcheance, type ColonneTableau, type FicheTableau } from "@/lib/metier/tableau";

export const metadata: Metadata = { title: "Vue en fiches — COM'HUGO GESTION WEB" };

type Proprietes = { searchParams: Promise<Record<string, string | string[] | undefined>> };

const COURT = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const court = (iso: string) => COURT.format(new Date(`${iso}T00:00:00Z`));

const TONS = {
  rouge: "bg-signal text-white",
  orange: "bg-amber-100 text-amber-900 ring-1 ring-amber-400",
  vert: "bg-heberge-fond text-heberge ring-1 ring-heberge/40",
  neutre: "bg-fond text-encre",
};

const BARRES = { vitrine: "bg-vitrine", ecommerce: "bg-ecommerce", autre: "bg-encre/50" } as const;

function Fiche({ f }: { f: FicheTableau }) {
  const s = f.site;
  const p = f.principale;
  return (
    <li className="rounded-xl border border-filet bg-surface shadow-[0_1px_2px_rgb(17_0_32/0.08)] transition hover:-translate-y-0.5 hover:border-encre/30 hover:shadow-md">
      <Link href={`/sites/${s.id}`} className="block space-y-2.5 p-3.5">
        <div className="flex justify-center rounded-lg bg-white py-1">
          <LogoSite site={s} taille={s.logo ? 112 : 64} className={s.logo ? "border-0" : ""} />
        </div>
        <div className="flex gap-1.5" aria-hidden="true">
          {s.type_site && <span className={`h-2 w-10 rounded-full ${BARRES[s.type_site]}`} />}
          {s.heberge && <span className="h-2 w-10 rounded-full bg-heberge" />}
          {f.alertesUrgentes > 0 && <span className="h-2 w-10 rounded-full bg-signal" />}
        </div>
        <div>
          <p className="font-semibold leading-snug">{s.nom}</p>
          <p className="truncate text-[13px] text-encre-45">{s.clientNom}</p>
        </div>
        {p && (
          <p className={`inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-[13px] font-medium ${TONS[tonEcheance(p.etat)]}`}
            title={`${p.libelle} — ${p.etat.libelle}${p.etat.alerte ? ` — ${p.etat.alerte}` : ""}`}>
            <Clock aria-hidden="true" className="size-3.5" />
            {court(p.debut)} – {court(p.echeance)}
          </p>
        )}
        {p && (p.etat.code === "devis_envoye" || p.etat.code === "a_preparer") && (
          <p className="flex items-center gap-1.5 text-[13px] font-medium text-encre-70">
            <FileText aria-hidden="true" className="size-3.5" />
            {p.etat.libelle}
          </p>
        )}
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[13px] text-encre-70">
          {f.prestations.length > 0 && (
            <span className="inline-flex items-center gap-1" title={f.prestations.map((l) => `${l.libelle} : ${court(l.echeance)}`).join("\n")}>
              <Layers aria-hidden="true" className="size-3.5" />
              {f.prestations.length}
              <span className="sr-only"> prestation(s)</span>
            </span>
          )}
          {f.alertes > 0 && (
            <span className={`inline-flex items-center gap-1 ${f.alertesUrgentes ? "font-semibold text-signal" : ""}`} title="Alertes techniques">
              {f.alertesUrgentes ? <TriangleAlert aria-hidden="true" className="size-3.5" /> : <Wrench aria-hidden="true" className="size-3.5" />}
              {f.alertes}
              <span className="sr-only"> alerte(s) technique(s)</span>
            </span>
          )}
          {s.heberge && <RepereHeberge compact />}
          {f.tarifHt > 0 && (
            <span className="ml-auto inline-flex items-center gap-1 rounded-md bg-amber-200 px-2 py-0.5 font-semibold text-encre">
              <Euro aria-hidden="true" className="size-3.5" />
              {formaterMontant(f.tarifHt).replace(/,00 €$/, " €")} HT
            </span>
          )}
        </div>
      </Link>
    </li>
  );
}

function Colonne({ c }: { c: ColonneTableau }) {
  const Icone = c.cle === "archives" ? Archive : c.cle === "hors-suivi" ? CircleSlash : null;
  return (
    <section data-colonne={c.cle} aria-label={c.titre}
      className={`flex max-h-[calc(100dvh-14rem)] w-72 shrink-0 flex-col rounded-2xl border-2 ${c.enCours ? "border-signal bg-signal/[0.06]" : "border-transparent bg-encre/[0.07]"}`}>
      <h2 className="flex items-center justify-between gap-2 px-4 pb-2 pt-3.5 text-[13px] font-bold uppercase tracking-wider">
        <span className="flex items-center gap-1.5">
          {Icone && <Icone aria-hidden="true" className="size-4" />}
          {c.titre}
          {c.enCours && <span className="rounded-full bg-signal px-2 py-0.5 text-[11px] normal-case tracking-normal text-white">ce mois-ci</span>}
        </span>
        <span className="rounded-full bg-surface px-2 py-0.5 text-xs font-semibold text-encre-70">{c.fiches.length}</span>
      </h2>
      {c.fiches.length === 0 ? (
        <p className="mx-3 mb-3 rounded-xl border border-dashed border-encre/20 px-3 py-6 text-center text-[13px] text-encre-45">Aucun site</p>
      ) : (
        <ul className="space-y-3 overflow-y-auto px-3 pb-3">
          {c.fiches.map((f) => <Fiche key={f.site.id} f={f} />)}
        </ul>
      )}
    </section>
  );
}

export default async function PageFiches({ searchParams }: Proprietes) {
  await exigerSession();
  const archives = (await searchParams).archives === "1";
  const colonnes = await lireTableau(db(), { archives });
  const moisCourant = `mois-${Number(aujourdhuiParis().slice(5, 7))}`;
  return (
    <>
      <TitrePage titre="Vue en fiches">
        Un site par fiche, rangé dans le mois de sa prochaine échéance (toutes années confondues). « Hors suivi » : aucune prestation en cours.
        Cliquez sur une fiche pour ouvrir le site.
      </TitrePage>

      <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-filet bg-surface p-3">
        <nav aria-label="Vue" className="flex flex-wrap rounded-lg bg-fond p-1">
          {(Object.keys(VUES) as Vue[]).map((v) => (
            <Link key={v} href={`/calendrier?vue=${v}`} className="inline-flex items-center gap-1.5 rounded-md px-3.5 py-1.5 text-sm font-semibold text-encre-70 transition hover:text-encre">
              <Picto icone={ICONES.calendrier} className="size-3.5" />
              {VUES[v]}
            </Link>
          ))}
          <span aria-current="page" className="inline-flex items-center gap-1.5 rounded-md bg-encre px-3.5 py-1.5 text-sm font-semibold text-white shadow-sm">
            <Picto icone={ICONES.fiches} className="size-3.5" />
            Fiches
          </span>
        </nav>
        <Link href={archives ? "/calendrier/fiches" : "/calendrier/fiches?archives=1"} className="flex items-center gap-2 px-1 text-sm text-encre-70 hover:text-encre">
          <span className={`inline-flex size-4 items-center justify-center rounded border text-[11px] ${archives ? "border-encre bg-encre text-white" : "border-encre/40"}`} aria-hidden="true">
            {archives ? "✓" : ""}
          </span>
          Afficher les sites archivés
        </Link>
      </div>
      <div className="mb-5"><LegendeSites /></div>

      {/* Les colonnes occupent toute la largeur de l'écran. */}
      <div className="relative left-1/2 w-screen -translate-x-1/2">
        <DefilementColonnes cible={moisCourant}>
          {colonnes.map((c) => <Colonne key={c.cle} c={c} />)}
        </DefilementColonnes>
      </div>
    </>
  );
}
