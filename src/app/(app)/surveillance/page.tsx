import type { Metadata } from "next";
import Link from "next/link";
import { BoutonRapport } from "@/components/fiches/formulaire-rapport";
import { Activity, History, ShieldAlert, Timer, WifiOff } from "lucide-react";
import { Bandeau, TitrePage, Vide } from "@/components/page";
import { exigerSession } from "@/lib/auth/requete";
import { db } from "@/lib/db";
import { lireReglages } from "@/lib/metier/reglages";
import { dureeLisible, HEURE_ANALYSE, listerIncidents, listerSurveillance, NIVEAUX_SECURITE, type LigneSurveillance } from "@/lib/metier/surveillance";
import { formaterHorodatage } from "@/lib/metier/validation";
import { ETATS_DISPONIBILITE, SEUIL_LENT_MS, type Constat } from "@/lib/surveillance/analyse";
import { interventionPour, PREMIERS_GESTES } from "@/lib/surveillance/guide";
import { actionAnalyserSite, actionMarquerVerifie, actionVerifierDisponibilite } from "./actions";

export const metadata: Metadata = { title: "Surveillance des sites — COM'HUGO GESTION WEB" };
export const dynamic = "force-dynamic";

const TEINTES = {
  rouge: "bg-red-50 text-red-800 ring-red-200",
  orange: "bg-amber-50 text-amber-900 ring-amber-200",
  vert: "bg-emerald-50 text-emerald-800 ring-emerald-200",
  gris: "bg-fond text-encre-70 ring-filet",
} as const;

function Pastille({ teinte, children }: { teinte: keyof typeof TEINTES; children: React.ReactNode }) {
  return <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ring-inset ${TEINTES[teinte]}`}>{children}</span>;
}

function Disponibilite({ l }: { l: LigneSurveillance }) {
  if (l.essai) return <Pastille teinte="gris">Adresse d&apos;essai, non surveillée</Pastille>;
  if (!l.etat) return <Pastille teinte="gris">Pas encore vérifié</Pastille>;
  if (l.panneDepuis) return <Pastille teinte="rouge">Hors ligne depuis {dureeLisible(Date.now() - l.panneDepuis.getTime())}</Pastille>;
  if (l.etat === "hors_ligne") return <Pastille teinte="orange">Échec à la dernière vérification</Pastille>;
  return <Pastille teinte={l.etat === "lent" ? "orange" : "vert"}>{ETATS_DISPONIBILITE[l.etat]}</Pastille>;
}

function Securite({ l }: { l: LigneSurveillance }) {
  if (l.essai) return null;
  if (!l.securite) return <Pastille teinte="gris">Analyse cette nuit</Pastille>;
  return <Pastille teinte={l.securite === "suspect" ? "rouge" : l.securite === "a_verifier" ? "orange" : "vert"}>{NIVEAUX_SECURITE[l.securite]}</Pastille>;
}

/** Met les commandes à copier (grep, find) en police à chasse fixe. */
function Texte({ children }: { children: string }) {
  const morceaux = children.split(/(grep -r\S*\s+"[^"]*"\s+~\/DOSSIER_DU_SITE|find ~\/DOSSIER_DU_SITE.+$)/);
  return (
    <>
      {morceaux.map((m, i) =>
        /^(grep|find) /.test(m) ? <code key={i} className="break-all rounded bg-encre/5 px-1.5 py-0.5 text-[12.5px]">{m}</code> : <span key={i}>{m}</span>,
      )}
    </>
  );
}

function MarcheASuivre({ constat, theme }: { constat: Constat; theme: string | null }) {
  const i = interventionPour(constat, theme);
  return (
    <details className="mt-2 group">
      <summary className="cursor-pointer text-[13px] font-semibold underline decoration-current/30 underline-offset-4">Marche à suivre et fichiers concernés</summary>
      <ol className="mt-2 list-decimal space-y-1 pl-5 text-[13px] leading-relaxed">
        {i.etapes.map((e) => <li key={e}><Texte>{e}</Texte></li>)}
      </ol>
      {i.fichiers.length > 0 && (
        <div className="mt-3 text-[13px]">
          <span className="font-semibold">À examiner en priorité :</span>
          <ul className="mt-1 flex flex-wrap gap-1.5">
            {i.fichiers.map((f) => <li key={f}><code className="rounded bg-white/70 px-1.5 py-0.5 text-[12.5px] ring-1 ring-current/15">{f}</code></li>)}
          </ul>
        </div>
      )}
    </details>
  );
}

const pourcent = (v: number | null) => (v === null ? "—" : `${v.toLocaleString("fr-FR")} %`);

export default async function PageSurveillance() {
  await exigerSession();
  const [liste, incidents, reglages] = await Promise.all([listerSurveillance(db()), listerIncidents(db(), { limite: 30 }), lireReglages(db())]);
  const suivis = liste.filter((l) => !l.essai);
  const horsLigne = suivis.filter((l) => l.panneDepuis).length;
  const suspects = suivis.filter((l) => l.securite === "suspect").length;
  const aVerifier = suivis.filter((l) => l.securite === "a_verifier").length;
  const lents = suivis.filter((l) => !l.panneDepuis && l.etat === "lent").length;
  const enLigne = suivis.filter((l) => l.etat && !l.panneDepuis && l.etat !== "hors_ligne").length;
  const tuiles = [
    { titre: "Sites surveillés", valeur: suivis.length, Icone: Activity, alerte: false },
    { titre: "En ligne", valeur: enLigne, Icone: Activity, alerte: false, vert: suivis.length > 0 && enLigne === suivis.length },
    { titre: "Hors ligne", valeur: horsLigne, Icone: WifiOff, alerte: horsLigne > 0 },
    { titre: "Lents", valeur: lents, Icone: Timer, alerte: false, orange: lents > 0 },
    { titre: "Piratage possible", valeur: suspects, Icone: ShieldAlert, alerte: suspects > 0 },
    { titre: "À vérifier", valeur: aVerifier, Icone: ShieldAlert, alerte: false, orange: aVerifier > 0 },
  ];
  /** Liseré du haut de chaque carte : rouge (panne, piratage), orange (à vérifier, lent), vert, gris. */
  const lisere = (l: LigneSurveillance) =>
    l.essai || !l.etat ? "border-t-filet" : l.panneDepuis || l.securite === "suspect" ? "border-t-signal" : l.etat !== "en_ligne" || l.securite === "a_verifier" ? "border-t-amber-500" : "border-t-heberge";
  return (
    <div className="space-y-8">
      <TitrePage
        titre="Surveillance des sites"
        actions={<BoutonRapport action={actionVerifierDisponibilite.bind(null, null)} enCours="Vérification…" variante="principal">Vérifier tous les sites maintenant</BoutonRapport>}
      >
        Toutes les 30 minutes, l&apos;application vérifie que chaque site actif répond normalement ; un site qui ne répond pas est revu toutes les 15 minutes, et l&apos;alerte part après environ 45 minutes sans réponse. Chaque nuit (à partir de {HEURE_ANALYSE} h), elle analyse sa page
        d&apos;accueil, vue par un visiteur et par Google, à la recherche de signes connus de piratage.{" "}
        {reglages.alertesSurveillance ? "Vous êtes prévenu par e-mail (une seule fois par incident), puis quand le site revient." : "Alertes par e-mail désactivées (Règles)."}{" "}
        Vos clients ne reçoivent jamais rien.
        <span className="mt-1 block text-[13px] text-encre-45">
          L&apos;absence de signe n&apos;est pas une garantie : l&apos;analyse ne voit que la page d&apos;accueil publique, pas les fichiers du serveur.
        </span>
      </TitrePage>

      <Bandeau ton="sombre" className="-mt-8 sm:-mt-10">
        <ul className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
          {tuiles.map((t) => (
            <li key={t.titre}
              className={`rounded-2xl p-4 ring-1 ${t.alerte ? "bg-signal ring-signal" : t.vert ? "bg-heberge ring-heberge" : t.orange ? "bg-amber-500 text-encre ring-amber-500" : "bg-white/[0.07] ring-white/15"}`}>
              <p className={`flex items-center gap-2 text-[13px] font-semibold ${t.orange ? "text-encre" : "text-white/80"}`}><t.Icone aria-hidden="true" className="size-4" />{t.titre}</p>
              <p className="mt-1 text-4xl font-bold">{t.valeur}</p>
            </li>
          ))}
        </ul>
      </Bandeau>

      {liste.length === 0 ? (
        <Vide>Aucun site actif. Ajoutez des sites à vos clients pour les surveiller.</Vide>
      ) : (
        <ul className="grid items-start gap-5 xl:grid-cols-2 2xl:grid-cols-3">
          {liste.map((l) => (
            <li key={l.siteId} className={`rounded-3xl border border-t-4 border-filet bg-surface p-5 shadow-[0_2px_8px_rgb(17_0_32/0.06)] sm:p-6 ${lisere(l)}`}>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Link href={`/sites/${l.siteId}`} className="text-[17px] font-bold hover:underline">{l.siteNom}</Link>
                    <Link href={`/clients/${l.clientId}`} className="text-sm text-encre-45 hover:text-encre">{l.clientNom}</Link>
                  </div>
                  <a href={l.url} target="_blank" rel="noopener noreferrer" className="block truncate text-sm text-encre-45 hover:text-encre">{l.url}</a>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Disponibilite l={l} />
                  <Securite l={l} />
                </div>
              </div>

              {!l.essai && (
                <dl className="mt-4 grid grid-cols-2 gap-3 text-sm [&>div]:rounded-2xl [&>div]:bg-fond/70 [&>div]:px-3 [&>div]:py-2.5 [&_dd]:font-semibold [&_dt]:text-[12.5px]">
                  <div>
                    <dt className="text-encre-45">Dernière vérification</dt>
                    <dd>{l.verifieLe ? formaterHorodatage(l.verifieLe) : "—"}</dd>
                  </div>
                  <div>
                    <dt className="text-encre-45">Temps de réponse</dt>
                    <dd className={l.dureeMs !== null && l.dureeMs > SEUIL_LENT_MS ? "font-semibold text-amber-800" : ""}>
                      {l.dureeMs === null ? "—" : `${(l.dureeMs / 1000).toLocaleString("fr-FR", { maximumFractionDigits: 1 })} s`}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-encre-45">Disponibilité 24 h / 30 j</dt>
                    <dd>{pourcent(l.dispo24h)} / {pourcent(l.dispo30j)}</dd>
                  </div>
                  <div>
                    <dt className="text-encre-45">Dernière analyse sécurité</dt>
                    <dd>{l.analyseLe ? formaterHorodatage(l.analyseLe) : "—"}{l.analyseLe && !l.comparaisonGoogle ? " (sans comparaison Google)" : ""}</dd>
                  </div>
                </dl>
              )}

              {l.erreur && !l.essai && <p className="mt-3 text-sm text-encre-70">Constat : {l.erreur}.</p>}

              {l.constats.length > 0 && (
                <ul className="mt-4 space-y-2">
                  {l.constats.map((c) => (
                    <li key={c.signature} className={`rounded-lg px-4 py-3 text-sm ${c.niveau === "suspect" ? "bg-red-50 text-red-900" : "bg-amber-50 text-amber-950"}`}>
                      <span className="font-semibold">{c.titre}.</span> {c.detail}
                      <MarcheASuivre constat={c} theme={l.theme} />
                    </li>
                  ))}
                  {l.securite === "suspect" && (
                    <li className="rounded-lg border border-filet px-4 py-3 text-sm">
                      <details>
                        <summary className="cursor-pointer font-semibold">Premiers gestes en cas de piratage</summary>
                        <ol className="mt-2 list-decimal space-y-1 pl-5 text-[13px] leading-relaxed text-encre-70">
                          {PREMIERS_GESTES.map((g) => <li key={g}><Texte>{g}</Texte></li>)}
                        </ol>
                      </details>
                    </li>
                  )}
                  <li className="text-[12.5px] text-encre-45">
                    DOSSIER_DU_SITE : le dossier du site dans cPanel (public_html, ou celui du nom de domaine).
                    {l.theme ? ` Thème WordPress repéré : ${l.theme}.` : ""}
                  </li>
                </ul>
              )}

              {!l.essai && (
                <div className="mt-4 flex flex-wrap items-start gap-3">
                  <BoutonRapport action={actionVerifierDisponibilite.bind(null, l.siteId)} enCours="Vérification…" variante="discret">Vérifier maintenant</BoutonRapport>
                  <BoutonRapport action={actionAnalyserSite.bind(null, l.siteId)} enCours="Analyse…" variante="discret">Analyser la sécurité maintenant</BoutonRapport>
                  {l.constats.length > 0 && (
                    <BoutonRapport action={actionMarquerVerifie.bind(null, l.siteId)} enCours="Enregistrement…" variante="discret">
                      J&apos;ai vérifié : faux signal
                    </BoutonRapport>
                  )}
                </div>
              )}
            </li>
          ))}
        </ul>
      )}

      <Bandeau ton="teinte">
        <h2 className="mb-5 flex items-center gap-3 text-xl font-bold tracking-tight">
          <span className="inline-flex size-10 items-center justify-center rounded-xl bg-encre text-white" aria-hidden="true"><History className="size-5" /></span>
          Historique des incidents
          <span className="rounded-full bg-surface px-2.5 py-0.5 text-sm font-bold ring-1 ring-filet">{incidents.length}</span>
        </h2>
        {incidents.length === 0 ? (
          <p className="rounded-2xl bg-surface px-5 py-4 text-sm text-encre-70">Aucun incident enregistré.</p>
        ) : (
          <ul className="divide-y divide-filet overflow-hidden rounded-3xl border border-filet bg-surface px-5 text-sm sm:px-6">
            {incidents.map((i) => (
              <li key={i.id} className="flex flex-wrap items-baseline justify-between gap-2 py-3">
                <div className="min-w-0">
                  <Pastille teinte={i.fin ? "gris" : "rouge"}>{i.type === "panne" ? "Panne" : "Sécurité"}{i.fin ? "" : " — en cours"}</Pastille>{" "}
                  <Link href={`/sites/${i.siteId}`} className="font-semibold hover:underline">{i.siteNom}</Link>{" "}
                  <span className="text-encre-70">{i.resume}</span>
                  {i.noteAlerte && <span className="block text-[13px] text-encre-45">{i.noteAlerte}</span>}
                </div>
                <div className="text-right text-[13px] text-encre-45">
                  {formaterHorodatage(i.debut)}
                  {i.fin && ` → ${formaterHorodatage(i.fin)} (${dureeLisible(i.fin.getTime() - i.debut.getTime())}${i.verifieParHugo ? ", vérifié par vous" : ""})`}
                  {i.alerte && <span className="block">Alerte envoyée</span>}
                </div>
              </li>
            ))}
          </ul>
        )}
      </Bandeau>
    </div>
  );
}
