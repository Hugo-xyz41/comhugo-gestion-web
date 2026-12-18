import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronRight, ClipboardCheck, FileText, Gauge, History, ListChecks, LoaderCircle, ScrollText, Wrench } from "lucide-react";
import { BoutonSeo } from "@/components/fiches/formulaire-seo";
import { LogoSite } from "@/components/logo-site";
import { Bandeau, Carte, TitrePage } from "@/components/page";
import { BadgeNiveau, Evolution, Note } from "@/components/seo";
import { exigerSession } from "@/lib/auth/requete";
import { db } from "@/lib/db";
import type { TypeSite } from "@/lib/metier/libelles";
import { auditsDuSite, lireAudit, STATUTS_AUDIT } from "@/lib/metier/seo";
import { formaterHorodatage } from "@/lib/metier/validation";
import { LIBELLES_CATEGORIE, LIBELLES_NIVEAU, type Categorie, type Constat, type Niveau } from "@/lib/seo/controles";
import { astuce, type Constructeur } from "@/lib/seo/astuces";
import { cheminCourt, type Element } from "@/lib/seo/suggestions";
import type { Pagespeed } from "@/lib/seo/pagespeed";
import { actionAuditer } from "../actions";

export const metadata: Metadata = { title: "Audit SEO — COM'HUGO GESTION WEB" };

const ORDRE: Niveau[] = ["critique", "a_ameliorer", "non_verifie", "correct"];
const sec = (ms: number | null) => (ms === null ? "—" : `${(ms / 1000).toFixed(1).replace(".", ",")} s`);

function ListePages({ pages }: { pages: string[] }) {
  if (!pages.length) return null;
  return (
    <details className="mt-2 text-[13px]">
      <summary className="cursor-pointer font-medium text-encre-70 hover:text-encre">{pages.length} adresse{pages.length > 1 ? "s" : ""} concernée{pages.length > 1 ? "s" : ""}</summary>
      <ul className="mt-1.5 space-y-0.5 break-all text-encre-70">
        {pages.map((p) => <li key={p}><a href={p} target="_blank" rel="noopener noreferrer" className="underline decoration-filet underline-offset-2 hover:decoration-signal">{p}</a></li>)}
      </ul>
    </details>
  );
}

/** Détail page par page, déplié au clic : ce qui a été trouvé et le correctif proposé. */
function DetailPages({ elements, ouvert }: { elements: Element[]; ouvert: boolean }) {
  const pages = new Set(elements.map((x) => x.page)).size;
  return (
    <details className="group mt-2.5" open={ouvert}>
      <summary className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-encre px-3 py-1.5 text-[13px] font-semibold text-white hover:bg-encre/90">
        <ChevronRight aria-hidden="true" className="size-4 transition-transform group-open:rotate-90" />
        Voir le détail et les correctifs ({pages} page{pages > 1 ? "s" : ""})
      </summary>
      <ol className="mt-2 divide-y divide-filet rounded-xl border border-filet">
        {elements.map((x, i) => (
          <li key={i} className="px-3.5 py-2.5 text-sm">
            <a href={x.page} target="_blank" rel="noopener noreferrer" className="break-all font-semibold underline decoration-filet underline-offset-2 hover:decoration-signal">{cheminCourt(x.page)}</a>
            <p className="mt-0.5 text-encre-70">{x.constat}</p>
            {x.correctif && <p className="mt-1 rounded-md bg-heberge-fond px-2.5 py-1.5 text-encre"><strong className="font-semibold">Correctif : </strong>{x.correctif}</p>}
          </li>
        ))}
      </ol>
      <p className="mt-1.5 text-[12px] text-encre-45">Propositions tirées du contenu de chaque page : à relire et adapter avant de les appliquer.</p>
    </details>
  );
}

/** Piste propre à Divi ou Elementor, sous la recommandation générale. */
function Astuce({ code, constructeur }: { code: string; constructeur: Constructeur | null }) {
  const texte = astuce(code, constructeur);
  if (!texte) return null;
  return (
    <p className="mt-1.5 flex gap-2 rounded-lg bg-fond px-3 py-2 text-sm">
      <Wrench aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-encre-45" />
      <span><strong className="font-semibold">Avec {constructeur} : </strong>{texte}</span>
    </p>
  );
}

function LigneConstat({ k, avant, constructeur }: { k: Constat; avant: Niveau | undefined; constructeur: Constructeur | null }) {
  const change = avant && avant !== k.niveau;
  return (
    <li id={`controle-${k.code}`} className="scroll-mt-24 border-b border-filet py-3.5 last:border-0">
      <div className="flex flex-wrap items-center gap-2">
        <BadgeNiveau niveau={k.niveau} />
        <span className="font-semibold">{k.titre}</span>
        {change && <span className="rounded-full bg-fond px-2 py-0.5 text-[11px] font-semibold text-encre-70">avant : {LIBELLES_NIVEAU[avant].toLowerCase()}</span>}
      </div>
      <p className="mt-1 text-sm text-encre-70">{k.detail}</p>
      {k.recommandation && <p className="mt-1 text-sm"><strong className="font-semibold">À faire : </strong>{k.recommandation}</p>}
      {k.niveau !== "correct" && k.niveau !== "non_verifie" && <Astuce code={k.code} constructeur={constructeur} />}
      {k.elements.length ? <DetailPages elements={k.elements} ouvert={false} /> : <ListePages pages={k.pages} />}
    </li>
  );
}

function MesuresGoogle({ m }: { m: Pagespeed }) {
  const terrain = m.terrain;
  const cat = (c: string | null | undefined) => (c === "rapide" ? "text-heberge" : c === "moyen" ? "text-amber-700" : c === "lent" ? "text-signal" : "text-encre-70");
  return (
    <div className="grid gap-5 md:grid-cols-2">
      <div>
        <p className="mb-2 text-[13px] font-semibold uppercase tracking-wider text-encre-45">Mesure de Google (laboratoire, mobile)</p>
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
          <dt className="text-encre-45">Note</dt><dd className="font-semibold">{m.note === null ? "—" : `${m.note}/100`}</dd>
          <dt className="text-encre-45">Premier affichage</dt><dd>{sec(m.labo.fcpMs)}</dd>
          <dt className="text-encre-45">Contenu principal (LCP)</dt><dd>{sec(m.labo.lcpMs)}</dd>
          <dt className="text-encre-45">Blocage (TBT)</dt><dd>{m.labo.tbtMs === null ? "—" : `${Math.round(m.labo.tbtMs)} ms`}</dd>
          <dt className="text-encre-45">Stabilité (CLS)</dt><dd>{m.labo.cls === null ? "—" : m.labo.cls.toFixed(2).replace(".", ",")}</dd>
          <dt className="text-encre-45">Poids total</dt><dd>{m.diagnostics.poidsOctets === null ? "—" : `${(m.diagnostics.poidsOctets / 1_000_000).toFixed(1).replace(".", ",")} Mo`}</dd>
        </dl>
      </div>
      <div>
        <p className="mb-2 text-[13px] font-semibold uppercase tracking-wider text-encre-45">Vrais visiteurs (Core Web Vitals, 28 jours)</p>
        {terrain ? (
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
            <dt className="text-encre-45">Source</dt><dd>{terrain.source === "page" ? "cette page" : "l'ensemble du site"}</dd>
            <dt className="text-encre-45">LCP</dt><dd className={`font-semibold ${cat(terrain.lcpMs?.categorie)}`}>{terrain.lcpMs ? `${sec(terrain.lcpMs.valeur)} · ${terrain.lcpMs.categorie ?? ""}` : "—"}</dd>
            <dt className="text-encre-45">INP</dt><dd className={`font-semibold ${cat(terrain.inpMs?.categorie)}`}>{terrain.inpMs ? `${Math.round(terrain.inpMs.valeur)} ms · ${terrain.inpMs.categorie ?? ""}` : "—"}</dd>
            <dt className="text-encre-45">CLS</dt><dd className={`font-semibold ${cat(terrain.cls?.categorie)}`}>{terrain.cls ? `${terrain.cls.valeur.toFixed(2).replace(".", ",")} · ${terrain.cls.categorie ?? ""}` : "—"}</dd>
          </dl>
        ) : (
          <p className="text-sm text-encre-70">Non vérifié : Google n&apos;a pas assez de visites réelles de ce site.</p>
        )}
      </div>
    </div>
  );
}

export default async function PageAudit({ params }: { params: Promise<{ id: string }> }) {
  await exigerSession();
  const { id } = await params;
  const a = await lireAudit(db(), id);
  if (!a) notFound();
  const historique = await auditsDuSite(db(), a.site.id);
  const fini = a.statut === "termine";
  const compte = (n: Niveau) => a.constats.filter((k) => k.niveau === n).length;
  const corrections = a.constats.filter((k) => k.niveau === "critique" || k.niveau === "a_ameliorer").sort((x, y) => ORDRE.indexOf(x.niveau) - ORDRE.indexOf(y.niveau));
  const p = a.precedent?.notes;

  return (
    <div className="space-y-8">
      <TitrePage
        titre={<span className="flex items-center gap-4"><LogoSite site={{ id: a.site.id, nom: a.site.nom, logo: a.site.logo, type_site: a.site.typeSite as TypeSite | null }} taille={56} />Audit SEO — {a.site.nom}</span>}
        fil={[{ href: "/seo", libelle: "Audits SEO" }, { href: `/sites/${a.site.id}#seo`, libelle: a.site.nom }]}
        actions={
          <>
            {fini && a.rapport && (
              <a href={`/seo/${a.id}/rapport`} className="inline-flex h-11 items-center gap-2 rounded-lg bg-signal px-5 text-[15px] font-semibold text-white hover:bg-signal/90">
                <ClipboardCheck aria-hidden="true" className="size-4" />Rapport complet à cocher
              </a>
            )}
            {fini && (
              <a href={`/seo/${a.id}/pdf`} className="inline-flex h-11 items-center gap-2 rounded-lg bg-encre px-5 text-[15px] font-semibold text-white hover:bg-encre/90">
                <FileText aria-hidden="true" className="size-4" />Télécharger le rapport PDF
              </a>
            )}
            {(fini || a.statut === "echec") && <BoutonSeo action={actionAuditer.bind(null, a.site.id)} enCours="Ajout…" variante="secondaire">Relancer l&apos;audit</BoutonSeo>}
          </>
        }
      >
        {a.adresse} · {STATUTS_AUDIT[a.statut]}
        {a.fin ? ` le ${formaterHorodatage(a.fin)}` : ` (demandé le ${formaterHorodatage(a.demandeLe)})`}
        {fini && ` · ${a.pages} adresse${a.pages > 1 ? "s" : ""} lue${a.pages > 1 ? "s" : ""}`} · {a.declenchement === "campagne" ? "campagne automatique" : "lancé à la main"}
        {a.constructeur && ` · site fait avec ${a.constructeur} (pistes adaptées)`}
        {fini && !a.constructeur && (
          <> · constructeur non reconnu : <Link href={`/sites/${a.site.id}/technique`} className="underline underline-offset-2">l&apos;indiquer dans la fiche technique</Link> (champ « Constructeur de pages »)</>
        )}
      </TitrePage>

      {(a.statut === "en_attente" || a.statut === "en_cours") && (
        <p className="flex items-center gap-2 rounded-xl bg-encre px-4 py-3 text-sm font-medium text-white">
          <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />
          {a.statut === "en_cours" ? "Audit en cours : deux à cinq minutes (lecture des pages, orthographe, cohérence)." : "Audit en attente de son tour."} Rechargez la page pour voir le résultat.
        </p>
      )}
      {fini && a.statut === "termine" && !a.rapport && (
        <p className="rounded-xl border border-filet bg-surface px-4 py-3 text-sm">
          Pas de rapport complet pour cet audit : il date d&apos;avant cette fonction, ou il a plus d&apos;un an (le rapport et ses cases cochées sont alors effacés).
          Relancez l&apos;audit pour en obtenir un nouveau.
        </p>
      )}
      {fini && a.rapport && (
        <p className="rounded-xl border border-filet bg-surface px-4 py-3 text-sm">
          <a href={`/seo/${a.id}/rapport`} className="font-semibold underline decoration-signal underline-offset-4">Ouvrir le rapport complet</a> : fautes d&apos;orthographe,
          coordonnées et liens incohérents, RGPD, mentions légales, propositions de titres et de données structurées, avec cases à cocher (enregistrées un an).{" "}
          <a href={`/seo/${a.id}/rapport?fichier=1`} className="text-encre-70 underline decoration-filet underline-offset-4 hover:text-encre">Télécharger en fichier HTML</a>
        </p>
      )}
      {a.erreur && <p className={`rounded-xl px-4 py-3 text-sm ${a.statut === "echec" ? "bg-signal text-white" : "border border-amber-500 bg-amber-50 text-amber-950"}`}>{a.erreur}</p>}

      {fini && (
        <>
          <Bandeau ton="teinte" className={a.statut === "termine" && !a.erreur ? "-mt-8 sm:-mt-10" : ""}>
          <section aria-label="Notes">
            <div className="grid grid-cols-2 items-end gap-4 md:grid-cols-4">
              {([["globale", "Note globale"], ["technique", "Technique"], ["editorial", "Éditorial"], ["performance", "Performance"]] as const).map(([cle, libelle], i) => (
                <div key={cle} className={`flex flex-col items-center gap-1 rounded-3xl border border-filet bg-surface p-4 shadow-[0_2px_8px_rgb(17_0_32/0.06)] sm:p-6 ${i === 0 ? "ring-2 ring-encre" : ""}`}>
                  <Note valeur={a.notes[cle]} libelle={libelle} taille={i === 0 ? 128 : 92} />
                  <Evolution avant={p?.[cle]} apres={a.notes[cle]} />
                </div>
              ))}
            </div>
            <div className="mt-6 flex flex-wrap justify-center gap-2">
              {ORDRE.map((n) => (
                <span key={n} className="flex items-center gap-1.5 text-sm"><BadgeNiveau niveau={n} /><strong>{compte(n)}</strong></span>
              ))}
            </div>
            {a.precedent && <p className="mt-4 text-center text-[13px] text-encre-70">Flèches : évolution depuis l&apos;audit du {formaterHorodatage(a.precedent.fin ?? a.precedent.demandeLe)}.</p>}
          </section>
          </Bandeau>

          <div className="grid items-start gap-8 2xl:grid-cols-[3fr_2fr]">

          <Carte titre={`Corrections à effectuer (${corrections.length})`} icone={ListChecks}>
            {corrections.length === 0 ? (
              <p className="text-sm text-heberge">Aucune correction : tous les points vérifiés sont corrects.</p>
            ) : (
              <ol className="space-y-3">
                {corrections.map((k, i) => (
                  <li key={k.code} className="flex gap-3">
                    <span className={`flex size-7 shrink-0 items-center justify-center rounded-full text-sm font-bold ${k.niveau === "critique" ? "bg-signal text-white" : "bg-amber-100 text-amber-950 ring-1 ring-amber-500"}`}>{i + 1}</span>
                    <div className="text-sm">
                      <p className="font-semibold">{k.titre} <span className="font-normal text-encre-45">· {LIBELLES_CATEGORIE[k.categorie]} · {LIBELLES_NIVEAU[k.niveau]}</span></p>
                      <p className="text-encre-70">{k.recommandation}</p>
                      <Astuce code={k.code} constructeur={a.constructeur} />
                      {k.elements.length > 0 && (
                        <a href={`#controle-${k.code}`} className="mt-1 inline-block text-[13px] font-semibold text-signal underline underline-offset-2">
                          Détail page par page ({new Set(k.elements.map((x) => x.page)).size}) ↓
                        </a>
                      )}
                    </div>
                  </li>
                ))}
              </ol>
            )}
          </Carte>

          <Carte titre="Mesures Google PageSpeed" icone={Gauge}>
            {a.pagespeed ? <MesuresGoogle m={a.pagespeed} /> : <p className="text-sm text-encre-70">Non vérifié : {a.erreur?.replace(/^Google PageSpeed : /, "") ?? "aucune clé Google PageSpeed n'était enregistrée lors de l'audit"}.</p>}
          </Carte>
          </div>

          <div className="grid items-start gap-8 2xl:grid-cols-3">
          {(["technique", "editorial", "performance"] as Categorie[]).map((cat) => (
            <Carte key={cat} titre={`${LIBELLES_CATEGORIE[cat]} — ${a.notes[cat] === null ? "non vérifié" : `${a.notes[cat]}/100`}`}>
              <ul>
                {a.constats.filter((k) => k.categorie === cat).sort((x, y) => ORDRE.indexOf(x.niveau) - ORDRE.indexOf(y.niveau)).map((k) => (
                  <LigneConstat key={k.code} k={k} avant={a.niveauxPrecedents[k.code]} constructeur={a.constructeur} />
                ))}
              </ul>
            </Carte>
          ))}
          </div>

          <Carte titre={`Adresses lues (${a.pagesLues.length})`} icone={ScrollText}>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[52rem] text-left text-[13px]">
                <thead className="border-b border-filet text-encre-45">
                  <tr><th className="py-2 pr-3 font-semibold">Adresse</th><th className="pr-3 font-semibold">Code</th><th className="pr-3 font-semibold">Réponse</th><th className="pr-3 font-semibold">Titre</th><th className="pr-3 font-semibold">Mots</th><th className="pr-3 font-semibold">H1</th><th className="pr-3 font-semibold">Images sans ALT</th><th className="font-semibold">Index</th></tr>
                </thead>
                <tbody className="divide-y divide-filet">
                  {a.pagesLues.map((pg) => (
                    <tr key={pg.url} className="align-top">
                      <td className="max-w-80 break-all py-1.5 pr-3">{pg.url}{pg.redirection && <span className="block text-encre-45">→ {pg.redirection}</span>}</td>
                      <td className={`pr-3 font-semibold ${pg.statut === null || pg.statut >= 400 ? "text-signal" : pg.statut >= 300 ? "text-amber-700" : ""}`}>{pg.statut ?? "—"}</td>
                      <td className="pr-3">{pg.dureeMs === null ? "—" : `${pg.dureeMs} ms`}</td>
                      <td className="max-w-64 pr-3">{pg.titre ?? "—"}</td>
                      <td className="pr-3">{pg.mots ?? "—"}</td>
                      <td className="pr-3">{pg.h1 ?? "—"}</td>
                      <td className="pr-3">{pg.images === null ? "—" : `${pg.imagesSansAlt}/${pg.images}`}</td>
                      <td>{pg.indexable === null ? "—" : pg.indexable ? "oui" : "non"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Carte>
        </>
      )}

      {historique.length > 1 && (
        <Carte titre="Historique des audits du site" icone={History}>
          <ul className="divide-y divide-filet text-sm">
            {historique.map((h) => (
              <li key={h.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                {h.id === a.id ? <span className="font-semibold">{formaterHorodatage(h.fin ?? h.demandeLe)} (cet audit)</span> : <Link href={`/seo/${h.id}`} className="hover:underline">{formaterHorodatage(h.fin ?? h.demandeLe)}</Link>}
                <span className="text-encre-70">{h.statut === "termine" ? `${h.notes.globale ?? "–"}/100 · technique ${h.notes.technique ?? "–"} · éditorial ${h.notes.editorial ?? "–"} · performance ${h.notes.performance ?? "–"}` : STATUTS_AUDIT[h.statut]}</span>
              </li>
            ))}
          </ul>
        </Carte>
      )}
    </div>
  );
}
