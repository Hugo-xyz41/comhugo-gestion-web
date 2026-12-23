import type { Metadata } from "next";
import Link from "next/link";
import { CircleSlash, Clock, RefreshCw, TriangleAlert } from "lucide-react";
import { Echeance, LegendeEcheances } from "@/components/echeances";
import { ICONES, Picto } from "@/components/icones";
import { BadgeArchive, BadgeReseau, BadgeTypeSite, COULEURS_SITE, LienBouton, TitrePage, Vide } from "@/components/page";
import { LogoSite } from "@/components/logo-site";
import { EmblemeMaintenance, estNiveauMaintenance } from "@/components/embleme-maintenance";
import { FaviconsAutomatiques } from "@/components/fiches/choix-logo";
import { faviconsAChercher } from "@/lib/metier/logos";
import { actionChercherFavicon, actionLogo } from "./actions";
import { exigerSession } from "@/lib/auth/requete";
import { db } from "@/lib/db";
import { TYPES_DEBUT, TYPES_SITE } from "@/lib/metier/libelles";
import { aujourdhuiParis } from "@/lib/metier/dates";
import { listerPrestations } from "@/lib/metier/prestations";
import { estTypeSite, listerSites } from "@/lib/metier/sites";
import { echeancesParSite, tonEcheance } from "@/lib/metier/tableau";
import { formaterDate } from "@/lib/metier/validation";
import { ancienneteMiseAJour, dernieresMisesAJour, estFiltreFraicheur, FILTRES_FRAICHEUR, fraicheur, type FiltreFraicheur } from "@/lib/metier/mises-a-jour";
import { TEINTES_MAJ } from "@/components/fraicheur-maj";
import { FormulaireRecherche } from "@/components/recherche-dynamique";

export const metadata: Metadata = { title: "Sites — COM'HUGO GESTION WEB" };

type Proprietes = { searchParams: Promise<Record<string, string | string[] | undefined>> };
const COMPTES_MAJ: Record<FiltreFraicheur, string> = { ok: "à jour (≤ 30 j)", bientot: "à revoir (31-90 j)", retard: "en retard (> 90 j)", jamais: "sans mise à jour notée" };
const premier = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

export default async function PageSites({ searchParams }: Proprietes) {
  await exigerSession();
  const parametres = await searchParams;
  const recherche = premier(parametres.q).slice(0, 100);
  const archives = premier(parametres.archives) === "1";
  const typeSaisi = premier(parametres.type);
  const type = estTypeSite(typeSaisi) ? typeSaisi : null;
  const tri = premier(parametres.tri);
  const parNom = tri === "nom";
  const parMaj = tri === "maj";
  const majSaisie = premier(parametres.maj);
  const filtreMaj = estFiltreFraicheur(majSaisie) ? majSaisie : null;
  const aujourdhui = aujourdhuiParis();
  const [tousTrouves, prestations, sansVignette, majs] = await Promise.all([listerSites(db(), { recherche, archives, type }), listerPrestations(db(), {}, aujourdhui), faviconsAChercher(db()), dernieresMisesAJour(db())]);
  const echeances = echeancesParSite(prestations);
  // Réseau multisite : un site rattaché suit l'échéance du site principal (sans être compté deux fois).
  const echeancesDe = (s: (typeof tousTrouves)[number]) => echeances.get(s.id) ?? (s.reseau ? echeances.get(s.reseau) : undefined) ?? [];
  const archive = (s: (typeof tousTrouves)[number]) => Boolean(s.archiveLe) || s.clientArchive;
  const etatMaj = (s: (typeof tousTrouves)[number]) => fraicheur(majs.get(s.id) ?? null, aujourdhui);
  // Aperçu des mises à jour (sites non archivés), avant le filtre « Dernière mise à jour ».
  const compteMaj = { ok: 0, bientot: 0, retard: 0, jamais: 0 } as Record<FiltreFraicheur, number>;
  for (const s of tousTrouves) if (!archive(s)) compteMaj[etatMaj(s).filtre] += 1;
  const trouves = filtreMaj ? tousTrouves.filter((s) => etatMaj(s).filtre === filtreMaj) : tousTrouves;
  // Par défaut, l'échéance la plus proche en premier ; les sites sans prestation en cours puis les archivés à la fin.
  const sites = parNom
    ? trouves
    : parMaj
    ? // Mise à jour la plus ancienne d'abord : jamais notées, puis les plus anciennes ; archivés à la fin.
      [...trouves].sort((a, b) => {
        const ma = majs.get(a.id) ?? "";
        const mb = majs.get(b.id) ?? "";
        return Number(archive(a)) - Number(archive(b)) || ma.localeCompare(mb) || a.nom.localeCompare(b.nom, "fr");
      })
    : [...trouves].sort((a, b) => {
        const ea = archive(a) ? null : echeancesDe(a)[0]?.echeance;
        const eb = archive(b) ? null : echeancesDe(b)[0]?.echeance;
        if (ea && eb) return ea.localeCompare(eb);
        if (ea || eb) return ea ? -1 : 1;
        return Number(archive(a)) - Number(archive(b)) || a.nom.localeCompare(b.nom, "fr");
      });
  const actives = sites.filter((s) => !archive(s)).flatMap((s) => echeances.get(s.id) ?? []);
  const depassees = actives.filter((l) => tonEcheance(l.etat) === "rouge").length;
  const proches = actives.filter((l) => tonEcheance(l.etat) === "orange").length;
  const sansSuivi = sites.filter((s) => !archive(s) && echeancesDe(s).length === 0).length;
  const filtre = Boolean(recherche || archives || type || parNom || parMaj || filtreMaj);
  /** Lien qui garde la recherche en cours et change seulement le filtre « Dernière mise à jour ». */
  const lienMaj = (valeur: FiltreFraicheur | null) => {
    const p = new URLSearchParams();
    if (recherche) p.set("q", recherche);
    if (type) p.set("type", type);
    if (tri === "nom" || tri === "maj") p.set("tri", tri);
    if (archives) p.set("archives", "1");
    if (valeur) p.set("maj", valeur);
    const texte = p.toString();
    return texte ? `/sites?${texte}` : "/sites";
  };

  return (
    <>
      <TitrePage titre="Sites" actions={<LienBouton href="/calendrier/fiches" variante="secondaire" icone={ICONES.fiches}>Vue en fiches</LienBouton>}>Un site s&apos;ajoute depuis la fiche de son client. Cliquez sur un site pour ouvrir sa fiche : maintenance, mises à jour, technique et SEO au même endroit.</TitrePage>

      {sansVignette.length > 0 && (
        <div className="mb-4"><FaviconsAutomatiques sites={sansVignette.map((x) => x.id)} chercher={actionChercherFavicon} enregistrer={actionLogo} /></div>
      )}

      <FormulaireRecherche className="mb-4 grid gap-3 rounded-2xl border border-filet bg-surface p-4 sm:grid-cols-2 sm:items-center xl:grid-cols-[1fr_11rem_15rem_15rem_auto_auto]">
        <input name="q" defaultValue={recherche} placeholder="Rechercher un site, une adresse, un client…" aria-label="Rechercher"
          className="h-11 rounded-lg border border-filet bg-surface px-3.5 text-[15px] outline-none focus:border-encre" />
        <select name="type" defaultValue={type ?? ""} aria-label="Type de site"
          className="h-11 rounded-lg border border-filet bg-surface px-3 text-[15px] outline-none focus:border-encre">
          <option value="">Tous les types</option>
          {Object.entries(TYPES_SITE).map(([valeur, libelle]) => (
            <option key={valeur} value={valeur}>{libelle}</option>
          ))}
        </select>
        <select name="maj" defaultValue={filtreMaj ?? ""} aria-label="Dernière mise à jour"
          className="h-11 rounded-lg border border-filet bg-surface px-3 text-[15px] outline-none focus:border-encre">
          <option value="">Toutes les mises à jour</option>
          {Object.entries(FILTRES_FRAICHEUR).map(([valeur, libelle]) => (
            <option key={valeur} value={valeur}>{libelle}</option>
          ))}
        </select>
        <select name="tri" defaultValue={parNom || parMaj ? tri : ""} aria-label="Ordre"
          className="h-11 rounded-lg border border-filet bg-surface px-3 text-[15px] outline-none focus:border-encre">
          <option value="">Échéance la plus proche</option>
          <option value="maj">Mise à jour la plus ancienne</option>
          <option value="nom">Ordre alphabétique</option>
        </select>
        <label className="flex items-center gap-2 px-1 text-sm text-encre-70">
          <input type="checkbox" name="archives" value="1" defaultChecked={archives} className="size-4 accent-[#110020]" />
          Archivés
        </label>
        <button type="submit" className="h-11 inline-flex items-center justify-center gap-2 rounded-lg bg-encre px-5 text-[15px] font-semibold text-white hover:bg-encre/90">
          <Picto icone={ICONES.recherche} />Filtrer</button>
      </FormulaireRecherche>
      <div className="mb-4"><LegendeEcheances /></div>

      <div className="mb-5 flex flex-wrap gap-2 text-sm font-semibold">
        <span className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 ${depassees ? "bg-signal text-white" : "bg-surface text-encre-45 ring-1 ring-filet"}`}>
          <TriangleAlert aria-hidden="true" className="size-4" />
          {depassees} échéance{depassees > 1 ? "s" : ""} dépassée{depassees > 1 ? "s" : ""} ou en alerte
        </span>
        <span className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 ${proches ? "bg-amber-100 text-amber-950 ring-1 ring-amber-500" : "bg-surface text-encre-45 ring-1 ring-filet"}`}>
          <Clock aria-hidden="true" className="size-4" />
          {proches} dans moins de 60 jours
        </span>
        {sansSuivi > 0 && (
          <span className="inline-flex items-center gap-1.5 rounded-full bg-surface px-3.5 py-1.5 text-encre-70 ring-1 ring-filet">
            <CircleSlash aria-hidden="true" className="size-4" />
            {sansSuivi} sans prestation en cours
          </span>
        )}
      </div>

      <nav aria-label="Filtrer par dernière mise à jour" className="mb-5 flex flex-wrap items-center gap-2 text-sm font-semibold">
        <span className="inline-flex items-center gap-1.5 pr-1 text-encre-70"><RefreshCw aria-hidden="true" className="size-4" />Dernière mise à jour :</span>
        {(Object.keys(FILTRES_FRAICHEUR) as FiltreFraicheur[]).map((cle) => {
          const actif = filtreMaj === cle;
          const teinte = TEINTES_MAJ[cle === "jamais" ? "retard" : cle];
          return (
            <Link key={cle} href={lienMaj(actif ? null : cle)} aria-current={actif ? "true" : undefined}
              className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 ring-1 transition hover:shadow-md ${compteMaj[cle] ? teinte.pastille : "bg-surface text-encre-45 ring-filet"} ${actif ? "outline outline-2 outline-offset-2 outline-encre" : ""}`}>
              {cle !== "jamais" && <span aria-hidden="true">{teinte.emoji}</span>}
              {compteMaj[cle]} {COMPTES_MAJ[cle]}
            </Link>
          );
        })}
        {filtreMaj && <Link href={lienMaj(null)} className="px-1 font-normal text-encre-45 underline underline-offset-4 hover:text-encre">Toutes</Link>}
      </nav>

      <p className="mb-3 text-sm text-encre-45">
        {sites.length} site{sites.length > 1 ? "s" : ""}
        {filtre && (
          <>
            {" · "}
            <Link href="/sites" className="underline underline-offset-4 hover:text-encre">Tout afficher</Link>
          </>
        )}
      </p>

      {sites.length === 0 ? (
        <Vide>{filtre ? "Aucun site ne correspond à ces critères." : "Aucun site pour le moment."}</Vide>
      ) : (
        <ul className="space-y-2">
          {sites.map((s) => {
            const estArchive = archive(s);
            const couleur = COULEURS_SITE[s.type_site ?? "inconnu"];
            const lignes = estArchive ? [] : (echeances.get(s.id) ?? []);
            return (
              <li key={s.id} className={`grid gap-3 rounded-2xl border border-filet border-l-[6px] bg-surface px-4 py-3.5 shadow-[0_1px_3px_rgb(17_0_32/0.08)] transition hover:shadow-[0_4px_14px_rgb(17_0_32/0.12)] lg:grid-cols-[minmax(0,1fr)_auto] lg:items-center lg:gap-6 ${couleur.barre} ${estArchive ? "opacity-60" : ""}`}>
                <div className="flex min-w-0 items-center gap-3.5">
                  <Link href={`/sites/${s.id}`} tabIndex={-1} aria-hidden="true"><LogoSite site={s} taille={56} /></Link>
                  <div className="min-w-0">
                    <p className="flex flex-wrap items-center gap-2">
                      <Link href={`/sites/${s.id}`} className={`text-[17px] font-bold tracking-tight hover:underline ${estArchive ? "text-encre-45" : ""}`}>{s.nom}</Link>
                      <BadgeTypeSite type={s.type_site} />
                      <BadgeReseau reseauNom={s.reseauNom} nbRattaches={s.nbRattaches} />
                      {s.archiveLe && <BadgeArchive />}
                      {!s.archiveLe && s.clientArchive && <BadgeArchive texte="Client archivé" />}
                      <Link href={`/sites/${s.id}`} className="inline-flex items-center gap-1 rounded-full bg-encre px-2.5 py-0.5 text-xs font-semibold text-white hover:bg-encre/85">
                        Fiche du site<span aria-hidden="true">→</span>
                      </Link>
                    </p>
                    <p className="truncate text-sm text-encre-70">
                      <Link href={`/clients/${s.clientId}#sites`} className="font-medium text-encre hover:underline">{s.clientNom}</Link>
                      {s.contactNom && ` · ${s.contactNom}`}
                      {" · "}
                      <a href={s.url} target="_blank" rel="noopener noreferrer" className="underline decoration-filet underline-offset-4 hover:decoration-signal">
                        {s.url.replace(/^https?:\/\//, "").replace(/\/$/, "")}
                      </a>
                    </p>
                    <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-encre-45">
                      <PastilleMaj derniere={majs.get(s.id) ?? null} aujourdhui={aujourdhui} lien={`/sites/${s.id}#mises-a-jour`} discret={estArchive} />
                      {s.type_debut && (
                        <span>
                          {TYPES_DEBUT[s.type_debut]}
                          {s.date_debut && ` le ${formaterDate(s.date_debut)}`}
                        </span>
                      )}
                    </p>
                  </div>
                </div>
                {lignes.length === 0 && !estArchive && s.reseau ? (
                  <Link href={`/sites/${s.id}#maintenance`} className="rounded-lg bg-fond px-3 py-2 text-[13px] font-medium text-encre-70 hover:underline lg:justify-self-end">
                    Maintenance commune au réseau{echeancesDe(s)[0] ? ` · échéance le ${formaterDate(echeancesDe(s)[0].echeance)}` : " : aucune en cours"}
                  </Link>
                ) : lignes.length > 0 ? (
                  <ul className="flex flex-wrap gap-2 lg:justify-end" aria-label={`Échéances de ${s.nom}`}>
                    {lignes.map((l) => (
                      <li key={l.id} className="flex min-w-[12.5rem] items-center gap-2">
                        {estNiveauMaintenance(l.niveau) && <EmblemeMaintenance niveau={l.niveau} taille={52} />}
                        <Link href={`/sites/${s.id}#maintenance`} className="block flex-1 rounded-lg transition hover:-translate-y-0.5 hover:shadow-md"><Echeance ligne={l} /></Link>
                      </li>
                    ))}
                  </ul>
                ) : (
                  !estArchive && (
                    <p className="inline-flex items-center gap-1.5 rounded-lg border border-dashed border-encre/25 px-3 py-2 text-[13px] text-encre-45 lg:justify-self-end">
                      <CircleSlash aria-hidden="true" className="size-3.5" />Aucune prestation en cours
                    </p>
                  )
                )}
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}

/** Pastille « Mis à jour le 03/12/2026 · il y a 12 jours », verte, orange ou rouge selon l'ancienneté. */
function PastilleMaj({ derniere, aujourdhui, lien, discret }: { derniere: string | null; aujourdhui: string; lien: string; discret: boolean }) {
  const f = fraicheur(derniere, aujourdhui);
  const teinte = TEINTES_MAJ[f.niveau];
  return (
    <Link href={lien} title={`${f.libelle} — voir l'historique des mises à jour`}
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[13px] font-semibold ring-1 hover:underline ${discret ? "bg-surface text-encre-45 ring-filet" : teinte.pastille}`}>
      {!discret && <span aria-hidden="true">{teinte.emoji}</span>}
      {derniere ? `Mis à jour le ${formaterDate(derniere)} · ${ancienneteMiseAJour(derniere, aujourdhui)}` : "Aucune mise à jour notée"}
    </Link>
  );
}
