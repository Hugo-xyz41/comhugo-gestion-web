import type { Metadata } from "next";
import Link from "next/link";
import { ICONES, Picto } from "@/components/icones";
import { BadgeEtat, COULEURS_SITE, LegendeSites, RepereHeberge, TitrePage, Vide } from "@/components/page";
import { exigerSession } from "@/lib/auth/requete";
import { db } from "@/lib/db";
import { estVue, lireAncre, nomMois, plage, semainesDuMois, VUES, type Vue } from "@/lib/metier/calendrier";
import { aujourdhuiParis } from "@/lib/metier/dates";
import { listerEcheances, type Echeance } from "@/lib/metier/echeances";
import { formaterMontant } from "@/lib/metier/montants";
import { formaterDate } from "@/lib/metier/validation";

export const metadata: Metadata = { title: "Calendrier des renouvellements — COM'HUGO GESTION WEB" };

type Proprietes = { searchParams: Promise<Record<string, string | string[] | undefined>> };
const premier = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
const JOURS = ["lun.", "mar.", "mer.", "jeu.", "ven.", "sam.", "dim."];

export default async function PageCalendrier({ searchParams }: Proprietes) {
  await exigerSession();
  const parametres = await searchParams;
  const aujourdhui = aujourdhuiParis();
  const vue: Vue = estVue(premier(parametres.vue)) ? (premier(parametres.vue) as Vue) : "mois";
  const ancre = lireAncre(premier(parametres.mois), aujourdhui);
  const resiliees = premier(parametres.resiliees) === "1";
  const p = plage(vue, ancre);
  const echeances = await listerEcheances(db(), p.debut, p.fin, { resiliees }, aujourdhui);
  const parJour = grouper(echeances, (e) => e.echeance);
  const parMois = grouper(echeances, (e) => `${e.echeance.slice(0, 7)}-01`);

  const adresse = (changements: Record<string, string>) => {
    const q = new URLSearchParams({ vue, mois: ancre.slice(0, 7), ...(resiliees ? { resiliees: "1" } : {}), ...changements });
    if (q.get("resiliees") === "") q.delete("resiliees");
    return `/calendrier?${q}`;
  };

  return (
    <>
      <TitrePage titre="Calendrier des renouvellements">
        Chaque prestation apparaît à sa <strong className="font-semibold text-encre">date d&apos;échéance</strong> ; la date limite de
        signature du devis figure dans le détail.
      </TitrePage>

      <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-filet bg-surface p-3">
        <nav aria-label="Vue" className="flex flex-wrap rounded-lg bg-fond p-1">
          {(Object.keys(VUES) as Vue[]).map((v) => (
            <Link key={v} href={adresse({ vue: v })} aria-current={v === vue ? "page" : undefined}
              className={`rounded-md px-3.5 py-1.5 text-sm font-semibold transition ${v === vue ? "bg-encre text-white shadow-sm" : "text-encre-70 hover:text-encre"}`}>
              {VUES[v]}
            </Link>
          ))}
          <Link href="/calendrier/fiches" className="inline-flex items-center gap-1.5 rounded-md px-3.5 py-1.5 text-sm font-semibold text-encre-70 transition hover:text-encre">
            <Picto icone={ICONES.fiches} className="size-3.5" />
            Fiches
          </Link>
        </nav>
        <div className="flex items-center gap-2">
          <Link href={adresse({ mois: p.precedente })} aria-label="Période précédente"
            className="inline-flex size-9 items-center justify-center rounded-lg border border-filet text-encre-70 hover:border-encre/40 hover:text-encre">‹</Link>
          <h2 className="min-w-44 text-center text-lg font-semibold tracking-tight">{p.titre}</h2>
          <Link href={adresse({ mois: p.suivante })} aria-label="Période suivante"
            className="inline-flex size-9 items-center justify-center rounded-lg border border-filet text-encre-70 hover:border-encre/40 hover:text-encre">›</Link>
          <Link href={adresse({ mois: aujourdhui.slice(0, 7) })}
            className="ml-1 inline-flex h-9 items-center rounded-lg border border-filet px-3 text-sm font-medium text-encre-70 hover:border-encre/40 hover:text-encre">
            Aujourd&apos;hui
          </Link>
        </div>
        <Link href={adresse({ resiliees: resiliees ? "" : "1" })} className="flex items-center gap-2 px-1 text-sm text-encre-70 hover:text-encre">
          <span className={`inline-flex size-4 items-center justify-center rounded border text-[11px] ${resiliees ? "border-encre bg-encre text-white" : "border-encre/40"}`} aria-hidden="true">
            {resiliees ? "✓" : ""}
          </span>
          Afficher les résiliées
        </Link>
      </div>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <LegendeSites />
        <p className="text-[13px] text-encre-45">
          {echeances.length} échéance{echeances.length > 1 ? "s" : ""} · {formaterMontant(totalAFaire(echeances))} TTC à renouveler
        </p>
      </div>

      {vue === "mois" && (
        <div className="hidden overflow-hidden rounded-2xl border border-filet bg-surface sm:block">
          <div className="grid grid-cols-7 border-b border-filet bg-fond/60 text-center text-[12px] font-semibold uppercase tracking-wide text-encre-45">
            {JOURS.map((j) => (
              <div key={j} className="py-2">{j}</div>
            ))}
          </div>
          {semainesDuMois(p.debut).map((semaine, i) => (
            <div key={i} className="grid grid-cols-7 border-b border-filet last:border-b-0">
              {semaine.map((jour, k) => (
                <div key={k} className={`min-h-28 border-r border-filet p-1.5 last:border-r-0 ${jour ? "" : "bg-fond/40"} ${k >= 5 && jour ? "bg-fond/20" : ""}`}>
                  {jour && (
                    <>
                      <p className={`mb-1 flex size-6 items-center justify-center rounded-full text-[12px] font-semibold ${jour === aujourdhui ? "bg-signal text-white" : "text-encre-45"}`}>
                        {Number(jour.slice(8))}
                      </p>
                      <ul className="space-y-1">
                        {(parJour.get(jour) ?? []).map((e) => (
                          <li key={e.periodeId}><Pastille e={e} /></li>
                        ))}
                      </ul>
                    </>
                  )}
                </div>
              ))}
            </div>
          ))}
        </div>
      )}

      {vue === "trimestre" && (
        <div className="grid gap-4 lg:grid-cols-3">
          {p.mois.map((m) => (
            <MoisCompact key={m} premier={m} echeances={parMois.get(m) ?? []} parJour={parJour} aujourdhui={aujourdhui} lien={adresse({ vue: "mois", mois: m.slice(0, 7) })} />
          ))}
        </div>
      )}

      {vue === "annee" && (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {p.mois.map((m) => (
            <MoisAnnee key={m} premier={m} echeances={parMois.get(m) ?? []} actuel={m.slice(0, 7) === aujourdhui.slice(0, 7)} lien={adresse({ vue: "mois", mois: m.slice(0, 7) })} />
          ))}
        </div>
      )}

      <section className={vue === "mois" ? "mt-0 sm:mt-8" : "mt-8"}>
        <h2 className={`mb-3 text-lg font-semibold tracking-tight ${vue === "mois" ? "sm:block" : ""}`}>Liste chronologique</h2>
        {echeances.length === 0 ? (
          <Vide>Aucune échéance sur cette période.</Vide>
        ) : (
          <div className="space-y-6">
            {p.mois.filter((m) => parMois.has(m)).map((m) => (
              <div key={m}>
                <p className="mb-2 flex flex-wrap items-baseline justify-between gap-2 text-sm">
                  <span className="font-semibold capitalize">{nomMois(m)}</span>
                  <span className="text-encre-45">{formaterMontant(totalAFaire(parMois.get(m)!))} TTC à renouveler</span>
                </p>
                <ul className="space-y-2">
                  {parMois.get(m)!.map((e) => (
                    <LigneEcheance key={e.periodeId} e={e} />
                  ))}
                </ul>
              </div>
            ))}
          </div>
        )}
      </section>
    </>
  );
}

function grouper<T>(liste: T[], cle: (e: T) => string): Map<string, T[]> {
  const resultat = new Map<string, T[]>();
  for (const e of liste) resultat.set(cle(e), [...(resultat.get(cle(e)) ?? []), e]);
  return resultat;
}

/** Montant TTC des renouvellements non résiliés. */
const totalAFaire = (liste: Echeance[]) => liste.filter((e) => e.etat.code !== "resilie" && e.statut !== "resilie").reduce((t, e) => t + e.ttc, 0);

const couleur = (e: Echeance) => COULEURS_SITE[e.siteType ?? "inconnu"];
const detail = (e: Echeance) =>
  `${e.clientNom} — ${e.siteNom}\n${e.libelle}\nÉchéance : ${formaterDate(e.echeance)}\nDevis à signer avant le ${formaterDate(e.limiteDevis)}\n${e.etat.libelle}${e.etat.alerte && !e.etat.regle ? ` · ${e.etat.alerte}` : ""}`;

/** Étiquette d'une échéance : couleur du type de site, point vert si hébergement / domaine. */
function Pastille({ e }: { e: Echeance }) {
  const c = couleur(e);
  const alerte = e.etat.alerte && !e.etat.regle;
  return (
    <Link href={`/prestations/${e.prestationId}`} title={detail(e)}
      className={`flex items-center gap-1 rounded-md border-l-[3px] px-1.5 py-1 text-[12px] leading-tight transition hover:brightness-95 ${c.barre} ${c.fond || "bg-fond"} ${e.etat.regle ? "opacity-55" : ""} ${alerte ? "ring-1 ring-signal" : ""}`}>
      {e.heberge && <RepereHeberge compact />}
      {e.etat.code === "confirme" && <span aria-label="Renouvellement confirmé">✓</span>}
      <span className="min-w-0 truncate">
        <span className="font-semibold">{e.clientNom}</span> <span className="text-encre-70">· {e.libelle}</span>
      </span>
    </Link>
  );
}

function MoisCompact({ premier, echeances, parJour, aujourdhui, lien }: { premier: string; echeances: Echeance[]; parJour: Map<string, Echeance[]>; aujourdhui: string; lien: string }) {
  return (
    <section className="rounded-2xl border border-filet bg-surface p-4">
      <Link href={lien} className="mb-3 flex items-baseline justify-between">
        <h3 className="font-semibold capitalize hover:underline">{nomMois(premier)}</h3>
        <span className="text-[13px] text-encre-45">{echeances.length} échéance{echeances.length > 1 ? "s" : ""}</span>
      </Link>
      <div className="mb-3 grid grid-cols-7 gap-1 text-center text-[11px]">
        {JOURS.map((j) => (
          <span key={j} className="text-encre-45">{j.slice(0, 1).toUpperCase()}</span>
        ))}
        {semainesDuMois(premier).flat().map((jour, i) => {
          const du = jour ? (parJour.get(jour) ?? []) : [];
          return (
            <span key={i} title={du.map((e) => `${e.clientNom} · ${e.libelle}`).join("\n") || undefined}
              className={`relative flex aspect-square flex-col items-center justify-center rounded-md ${jour === aujourdhui ? "ring-2 ring-signal" : ""} ${du.length ? couleur(du[0]).pastille + " font-semibold" : jour ? "text-encre-45" : ""}`}>
              {jour ? Number(jour.slice(8)) : ""}
              {du.some((e) => e.heberge) && <span className="absolute bottom-0.5 size-1 rounded-full bg-heberge" aria-hidden="true" />}
              {du.length > 1 && <span className="absolute -right-0.5 -top-0.5 rounded-full bg-encre px-1 text-[9px] leading-tight text-white">{du.length}</span>}
            </span>
          );
        })}
      </div>
      {echeances.length > 0 && (
        <ul className="space-y-1 border-t border-filet pt-3">
          {echeances.map((e) => (
            <li key={e.periodeId} className="flex items-center gap-2">
              <span className="w-6 shrink-0 text-right text-[12px] font-semibold text-encre-45">{Number(e.echeance.slice(8))}</span>
              <div className="min-w-0 flex-1"><Pastille e={e} /></div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function MoisAnnee({ premier, echeances, actuel, lien }: { premier: string; echeances: Echeance[]; actuel: boolean; lien: string }) {
  const parType = (t: "vitrine" | "ecommerce" | "autre") => echeances.filter((e) => (e.siteType ?? "autre") === t).length;
  const total = echeances.length;
  const visibles = echeances.slice(0, 5);
  return (
    <section className={`flex flex-col rounded-2xl border bg-surface p-4 ${actuel ? "border-signal" : "border-filet"}`}>
      <Link href={lien} className="mb-2 flex items-baseline justify-between gap-2">
        <h3 className="font-semibold capitalize hover:underline">{nomMois(premier, false)}</h3>
        <span className={`text-2xl font-semibold ${total ? "" : "text-encre-45"}`}>{total}</span>
      </Link>
      {total > 0 && (
        <div className="mb-3 flex h-1.5 overflow-hidden rounded-full bg-fond" aria-hidden="true">
          {(["vitrine", "ecommerce", "autre"] as const).map((t) => (
            <span key={t} className={{ vitrine: "bg-vitrine", ecommerce: "bg-ecommerce", autre: "bg-encre/25" }[t]} style={{ width: `${(parType(t) / total) * 100}%` }} />
          ))}
        </div>
      )}
      <ul className="space-y-1">
        {visibles.map((e) => (
          <li key={e.periodeId} className="flex items-center gap-2">
            <span className="w-5 shrink-0 text-right text-[12px] font-semibold text-encre-45">{Number(e.echeance.slice(8))}</span>
            <div className="min-w-0 flex-1"><Pastille e={e} /></div>
          </li>
        ))}
      </ul>
      {total > visibles.length && (
        <Link href={lien} className="mt-2 text-[13px] font-medium text-encre-70 underline decoration-filet underline-offset-4 hover:text-encre">
          + {total - visibles.length} autre{total - visibles.length > 1 ? "s" : ""}
        </Link>
      )}
      {total === 0 && <p className="text-[13px] text-encre-45">Aucune échéance</p>}
      {total > 0 && <p className="mt-auto pt-3 text-[12px] text-encre-45">{formaterMontant(totalAFaire(echeances))} TTC</p>}
    </section>
  );
}

function LigneEcheance({ e }: { e: Echeance }) {
  const c = couleur(e);
  return (
    <li>
      <Link href={`/prestations/${e.prestationId}`}
        className={`grid gap-2 rounded-xl border border-filet border-l-4 bg-surface px-4 py-3 transition hover:border-encre/30 sm:grid-cols-[7rem_1fr_auto] sm:items-center sm:gap-4 ${c.barre} ${e.etat.regle ? "opacity-60" : c.fond}`}>
        <span className="text-sm font-semibold">{formaterDate(e.echeance)}</span>
        <span className="min-w-0 space-y-0.5">
          <span className="flex flex-wrap items-center gap-2">
            <span className="font-semibold">{e.clientNom}</span>
            <span className="text-encre-70">· {e.siteNom} · {e.libelle}</span>
            {e.heberge && <RepereHeberge compact />}
          </span>
          <span className="block text-[13px] text-encre-70">
            Devis à signer avant le {formaterDate(e.limiteDevis)}
            {e.etat.alerte && !e.etat.regle && <span className="ml-2 font-semibold text-signal">▲ {e.etat.alerte}</span>}
          </span>
        </span>
        <span className="flex flex-wrap items-center gap-2 sm:justify-end">
          <BadgeEtat etat={e.etat} />
          <span className="text-sm text-encre-70">{formaterMontant(e.ttc)} TTC</span>
        </span>
      </Link>
    </li>
  );
}
