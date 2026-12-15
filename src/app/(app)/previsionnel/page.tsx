import type { Metadata } from "next";
import Link from "next/link";
import { CalendarRange, Euro, Flame, ShieldCheck, TriangleAlert, Wrench } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { Carte, TitrePage } from "@/components/page";
import { exigerSession } from "@/lib/auth/requete";
import { db } from "@/lib/db";
import { aujourdhuiParis } from "@/lib/metier/dates";
import { formaterMontant } from "@/lib/metier/montants";
import { ACQUIS, lirePrevisionnel, STATUTS_RENOUVELLEMENT, vuesPrevisionnel, type Mois, type StatutRenouvellement } from "@/lib/metier/previsionnel";
import { formaterDate } from "@/lib/metier/validation";

export const metadata: Metadata = { title: "Prévisionnel — COM'HUGO GESTION WEB" };

const NOM_MOIS = new Intl.DateTimeFormat("fr-FR", { month: "long", year: "numeric", timeZone: "UTC" });
const MOIS_COURT = new Intl.DateTimeFormat("fr-FR", { month: "short", timeZone: "UTC" });
const nomMois = (debut: string) => { const t = NOM_MOIS.format(new Date(`${debut}T00:00:00Z`)); return t.charAt(0).toUpperCase() + t.slice(1); };
const moisCourt = (debut: string) => MOIS_COURT.format(new Date(`${debut}T00:00:00Z`)).replace(".", "");
const euros = (centimes: number) => formaterMontant(centimes).replace(/,00(?=\s*€)/, "");

/** Couleurs : acquis en vert (renouvelé ou devis signé), à venir en violet Com'Hugo ; le pic est signalé en rouge. */
const ACQUIS_COULEUR = "#008a20";
const RESTE_COULEUR = "#110020";

const STYLES_STATUT: Record<StatutRenouvellement, string> = {
  renouvele: "bg-heberge-fond text-heberge",
  signe: "bg-heberge-fond text-heberge",
  a_renouveler: "bg-amber-100 text-amber-900",
  en_retard: "bg-signal text-white",
  prevu: "bg-fond text-encre-70",
};

function Tuile({ icone: I, titre, valeur, sous, accent }: { icone: LucideIcon; titre: string; valeur: React.ReactNode; sous?: React.ReactNode; accent: string }) {
  return (
    <div className="relative overflow-hidden rounded-2xl border border-filet bg-surface p-4 pt-5">
      <span aria-hidden="true" className={`absolute inset-x-0 top-0 h-1.5 ${accent}`} />
      <p className="flex items-center gap-2 text-[13px] font-semibold text-encre-70"><I aria-hidden="true" className="size-4" />{titre}</p>
      <p className="mt-1.5 text-2xl font-bold tracking-tight">{valeur}</p>
      {sous && <p className="text-sm text-encre-70">{sous}</p>}
    </div>
  );
}

/** Histogramme mois par mois (montant HT), barres empilées : acquis en bas, à renouveler au-dessus. Survol : détail du mois. */
function Graphique({ mois, pic }: { mois: Mois[]; pic: Mois | null }) {
  const L = 760, H = 300, gauche = 56, bas = 46, haut = 30, droite = 8;
  const max = Math.max(1, ...mois.map((m) => m.ht));
  // Graduations rondes (en euros).
  const pasBrut = max / 100 / 4;
  const puissance = 10 ** Math.floor(Math.log10(Math.max(1, pasBrut)));
  const pas = [1, 2, 2.5, 5, 10].map((k) => k * puissance).find((k) => k >= pasBrut)! * 100;
  const plafond = Math.max(pas, Math.ceil(max / pas) * pas);
  const y = (v: number) => haut + (H - haut - bas) * (1 - v / plafond);
  const largeur = (L - gauche - droite) / mois.length;
  const barre = Math.min(40, largeur * 0.62);
  return (
    <figure className="space-y-3">
      <div className="flex flex-wrap items-center gap-4 text-[13px] text-encre-70">
        <span className="flex items-center gap-1.5"><span className="size-3 rounded-sm" style={{ background: ACQUIS_COULEUR }} />Acquis (renouvelé ou devis signé)</span>
        <span className="flex items-center gap-1.5"><span className="size-3 rounded-sm" style={{ background: RESTE_COULEUR }} />À renouveler ou prévu</span>
        <span className="flex items-center gap-1.5"><span className="size-3 rounded-full bg-signal" />Mois le plus chargé</span>
      </div>
      <svg viewBox={`0 0 ${L} ${H}`} className="w-full" role="img" aria-label="Montant hors taxes des renouvellements, mois par mois (le détail est dans le tableau ci-dessous)">
        {Array.from({ length: Math.round(plafond / pas) + 1 }, (_, i) => i * pas).map((v) => (
          <g key={v}>
            <line x1={gauche} x2={L - droite} y1={y(v)} y2={y(v)} stroke="rgb(17 0 32 / 0.1)" strokeWidth={1} />
            <text x={gauche - 8} y={y(v) + 4} textAnchor="end" fontSize={11} fill="rgb(17 0 32 / 0.68)">{euros(v)}</text>
          </g>
        ))}
        {mois.map((m, i) => {
          const cx = gauche + largeur * i + largeur / 2;
          const x = cx - barre / 2;
          const yAcquis = y(m.htAcquis);
          const yTotal = y(m.ht);
          const estPic = pic?.cle === m.cle;
          const rayon = 4;
          return (
            <g key={m.cle} className="group">
              <title>{`${nomMois(m.debut)} : ${m.nombre} renouvellement${m.nombre > 1 ? "s" : ""}, ${euros(m.ht)} HT (dont ${euros(m.htAcquis)} acquis)`}</title>
              <rect x={gauche + largeur * i} y={haut} width={largeur} height={H - haut - bas} fill="transparent" className="group-hover:fill-[rgb(17_0_32/0.04)]" />
              {m.htAcquis > 0 && (
                <path d={m.ht > m.htAcquis
                  ? `M${x},${y(0)} V${yAcquis + 1} H${x + barre} V${y(0)} Z`
                  : `M${x},${y(0)} V${yAcquis + rayon} Q${x},${yAcquis} ${x + rayon},${yAcquis} H${x + barre - rayon} Q${x + barre},${yAcquis} ${x + barre},${yAcquis + rayon} V${y(0)} Z`}
                  fill={ACQUIS_COULEUR} />
              )}
              {m.ht > m.htAcquis && (
                <path d={`M${x},${yAcquis - (m.htAcquis > 0 ? 1 : 0)} V${yTotal + rayon} Q${x},${yTotal} ${x + rayon},${yTotal} H${x + barre - rayon} Q${x + barre},${yTotal} ${x + barre},${yTotal + rayon} V${yAcquis - (m.htAcquis > 0 ? 1 : 0)} Z`}
                  fill={RESTE_COULEUR} />
              )}
              {m.nombre > 0 && (
                <text x={cx} y={yTotal - 7} textAnchor="middle" fontSize={11} fontWeight={estPic ? 700 : 500} fill={estPic ? "#e5293a" : "rgb(17 0 32 / 0.86)"}>
                  {estPic ? `▲ ${m.nombre}` : m.nombre}
                </text>
              )}
              <text x={cx} y={H - bas + 18} textAnchor="middle" fontSize={12} fontWeight={estPic ? 700 : 500} fill={estPic ? "#e5293a" : "rgb(17 0 32 / 0.86)"}>{moisCourt(m.debut)}</text>
              <text x={cx} y={H - bas + 33} textAnchor="middle" fontSize={10} fill="rgb(17 0 32 / 0.6)">{m.debut.slice(0, 4)}</text>
            </g>
          );
        })}
        <line x1={gauche} x2={L - droite} y1={y(0)} y2={y(0)} stroke="rgb(17 0 32 / 0.45)" strokeWidth={1} />
      </svg>
      <figcaption className="text-[13px] text-encre-45">
        Hauteur : montant hors taxes des contrats qui arrivent à échéance ce mois-là. Chiffre au-dessus : nombre de renouvellements. Survolez un mois pour le détail.
      </figcaption>
    </figure>
  );
}

export default async function PagePrevisionnel({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await exigerSession();
  const parametres = await searchParams;
  const aujourdhui = aujourdhuiParis();
  const vues = vuesPrevisionnel(aujourdhui);
  const demande = typeof parametres.vue === "string" ? parametres.vue : "12";
  const vue = vues.find((v) => v.code === demande) ?? vues[0];
  const p = await lirePrevisionnel(db(), vue, aujourdhui);
  const t = p.total;
  const partAcquise = t.ht ? Math.round((t.htAcquis / t.ht) * 100) : 0;
  return (
    <div className="space-y-6">
      <TitrePage titre="Prévisionnel des renouvellements">
        Les contrats qui arrivent à échéance mois par mois, pour anticiper la période la plus chargée, et le chiffre d&apos;affaires attendu.
      </TitrePage>

      <nav aria-label="Période" className="flex flex-wrap gap-2">
        {vues.map((v) => (
          <Link key={v.code} href={v.code === "12" ? "/previsionnel" : `/previsionnel?vue=${v.code}`} aria-current={v.code === vue.code ? "page" : undefined}
            className={`inline-flex h-10 items-center rounded-xl px-4 text-sm font-semibold transition ${v.code === vue.code ? "bg-encre text-white" : "border border-filet bg-surface text-encre-70 hover:border-encre/40 hover:text-encre"}`}>
            {v.libelle}
          </Link>
        ))}
        <span className="self-center text-[13px] text-encre-45">du {formaterDate(vue.debut)} au {formaterDate(vue.fin)}</span>
      </nav>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Tuile icone={Euro} titre="Chiffre d'affaires attendu" accent="bg-signal" valeur={`${euros(t.ht)} HT`} sous={`${euros(t.ttc)} TTC · ${t.nombre} renouvellement${t.nombre > 1 ? "s" : ""}`} />
        <Tuile icone={Wrench} titre="Dont maintenances" accent="bg-maintenance" valeur={`${euros(t.htMaintenance)} HT`}
          sous={`${euros(t.ttcMaintenance)} TTC · hébergement et autres : ${euros(t.ht - t.htMaintenance)} HT`} />
        <Tuile icone={Flame} titre="Mois le plus chargé" accent="bg-amber-400"
          valeur={p.pic ? nomMois(p.pic.debut) : "—"}
          sous={p.pic ? `${p.pic.nombre} renouvellement${p.pic.nombre > 1 ? "s" : ""} · ${euros(p.pic.ht)} HT` : "Aucun renouvellement sur la période"} />
        <Tuile icone={ShieldCheck} titre="Déjà acquis" accent="bg-heberge" valeur={`${partAcquise} %`} sous={`${euros(t.htAcquis)} HT renouvelés ou signés`} />
      </div>

      {p.enRetard.length > 0 && (
        <div className="rounded-2xl border-l-4 border-signal bg-surface p-4">
          <p className="flex items-center gap-2 font-semibold text-signal"><TriangleAlert aria-hidden="true" className="size-4" />
            {p.enRetard.length} échéance{p.enRetard.length > 1 ? "s" : ""} passée{p.enRetard.length > 1 ? "s" : ""} sans renouvellement ({euros(p.enRetard.reduce((s, r) => s + r.ht, 0))} HT en jeu)
          </p>
          <ul className="mt-2 space-y-1 text-sm">
            {p.enRetard.map((r) => (
              <li key={`${r.prestationId}-${r.date}`}>
                <Link href={`/sites/${r.siteId}#maintenance`} className="font-semibold hover:underline">{r.siteNom}</Link>
                <span className="text-encre-70"> · {r.clientNom} · {r.libelle} · fin le {formaterDate(r.date)} · {euros(r.ht)} HT</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      <Carte titre="Renouvellements mois par mois" icone={CalendarRange}>
        {t.nombre === 0 ? <p className="text-sm text-encre-45">Aucun contrat n&apos;arrive à échéance sur cette période.</p> : <Graphique mois={p.mois} pic={p.pic} />}
      </Carte>

      <Carte titre="Détail par mois">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[44rem] text-left text-sm">
            <thead className="text-[13px] text-encre-45">
              <tr className="border-b border-filet">
                <th className="py-2 pr-4 font-medium">Mois</th>
                <th className="py-2 pr-4 font-medium">Contrats qui arrivent à échéance</th>
                <th className="py-2 pr-4 text-right font-medium">Montant HT</th>
                <th className="py-2 text-right font-medium">TTC</th>
              </tr>
            </thead>
            <tbody>
              {p.mois.map((m) => (
                <tr key={m.cle} className={`border-b border-filet/60 align-top ${p.pic?.cle === m.cle ? "bg-signal/5" : ""}`}>
                  <td className="py-2.5 pr-4 font-semibold">
                    {nomMois(m.debut)}
                    {p.pic?.cle === m.cle && <span className="ml-2 rounded bg-signal px-1.5 py-0.5 text-[11px] font-bold text-white">LE PLUS CHARGÉ</span>}
                  </td>
                  <td className="py-2.5 pr-4">
                    {m.renouvellements.length === 0 ? <span className="text-encre-45">—</span> : (
                      <ul className="space-y-1">
                        {m.renouvellements.map((r) => (
                          <li key={`${r.prestationId}-${r.date}`} className="flex flex-wrap items-center gap-x-2">
                            <Link href={`/sites/${r.siteId}#maintenance`} className="font-medium hover:underline">{r.siteNom}</Link>
                            <span className="text-encre-70">{r.clientNom} · {r.libelle} · {formaterDate(r.date)} · {euros(r.ht)} HT</span>
                            <span className={`rounded px-1.5 py-0.5 text-[11px] font-semibold ${STYLES_STATUT[r.statut]}`}>{STATUTS_RENOUVELLEMENT[r.statut]}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </td>
                  <td className="py-2.5 pr-4 text-right font-semibold tabular-nums">{m.nombre ? euros(m.ht) : "—"}</td>
                  <td className="py-2.5 text-right tabular-nums text-encre-70">{m.nombre ? euros(m.ttc) : "—"}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="font-bold">
                <td className="py-2.5 pr-4">Total</td>
                <td className="py-2.5 pr-4">{t.nombre} renouvellement{t.nombre > 1 ? "s" : ""} · dont acquis {euros(t.htAcquis)} HT</td>
                <td className="py-2.5 pr-4 text-right tabular-nums">{euros(t.ht)}</td>
                <td className="py-2.5 text-right tabular-nums">{euros(t.ttc)}</td>
              </tr>
            </tfoot>
          </table>
        </div>
        <p className="mt-4 text-[13px] text-encre-45">
          Calcul : chaque contrat actif compte dans le mois de sa date de fin, au prix de l&apos;année suivante si elle est déjà créée, sinon au même prix
          (« {STATUTS_RENOUVELLEMENT.prevu} » au-delà de la dernière année enregistrée). Les contrats résiliés, suspendus ou archivés ne comptent pas.
          {ACQUIS.length > 0 && " « Acquis » : renouvelé ou devis signé."}
        </p>
      </Carte>
    </div>
  );
}
