import type { Metadata } from "next";
import Link from "next/link";
import { ICONES, Picto } from "@/components/icones";
import { BadgeArchive, BadgeTypeSite, COULEURS_SITE, LegendeSites, LienBouton, RepereHeberge, TitrePage, Vide } from "@/components/page";
import { LogoSite } from "@/components/logo-site";
import { exigerSession } from "@/lib/auth/requete";
import { db } from "@/lib/db";
import { TYPES_DEBUT, TYPES_SITE } from "@/lib/metier/libelles";
import { estTypeSite, listerSites } from "@/lib/metier/sites";
import { formaterDate } from "@/lib/metier/validation";

export const metadata: Metadata = { title: "Sites — COM'HUGO GESTION WEB" };

type Proprietes = { searchParams: Promise<Record<string, string | string[] | undefined>> };
const premier = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

export default async function PageSites({ searchParams }: Proprietes) {
  await exigerSession();
  const parametres = await searchParams;
  const recherche = premier(parametres.q).slice(0, 100);
  const archives = premier(parametres.archives) === "1";
  const typeSaisi = premier(parametres.type);
  const type = estTypeSite(typeSaisi) ? typeSaisi : null;
  const sites = await listerSites(db(), { recherche, archives, type });
  const filtre = Boolean(recherche || archives || type);

  return (
    <>
      <TitrePage titre="Sites" actions={<LienBouton href="/calendrier/fiches" variante="secondaire" icone={ICONES.fiches}>Vue en fiches</LienBouton>}>Un site s&apos;ajoute depuis la fiche de son client. Cliquez sur un site pour ouvrir sa fiche technique.</TitrePage>

      <form className="mb-4 grid gap-3 rounded-2xl border border-filet bg-surface p-4 sm:grid-cols-[1fr_11rem_auto_auto] sm:items-center" role="search">
        <input name="q" defaultValue={recherche} placeholder="Rechercher un site, une adresse, un client…" aria-label="Rechercher"
          className="h-11 rounded-lg border border-filet bg-surface px-3.5 text-[15px] outline-none focus:border-encre" />
        <select name="type" defaultValue={type ?? ""} aria-label="Type de site"
          className="h-11 rounded-lg border border-filet bg-surface px-3 text-[15px] outline-none focus:border-encre">
          <option value="">Tous les types</option>
          {Object.entries(TYPES_SITE).map(([valeur, libelle]) => (
            <option key={valeur} value={valeur}>{libelle}</option>
          ))}
        </select>
        <label className="flex items-center gap-2 px-1 text-sm text-encre-70">
          <input type="checkbox" name="archives" value="1" defaultChecked={archives} className="size-4 accent-[#110020]" />
          Archivés
        </label>
        <button type="submit" className="h-11 inline-flex items-center justify-center gap-2 rounded-lg bg-encre px-5 text-[15px] font-semibold text-white hover:bg-encre/90">
          <Picto icone={ICONES.recherche} />Filtrer</button>
      </form>
      <div className="mb-6"><LegendeSites /></div>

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
            const archive = Boolean(s.archiveLe) || s.clientArchive;
            const couleur = COULEURS_SITE[s.type_site ?? "inconnu"];
            return (
              <li key={s.id} className={`grid gap-1 rounded-xl border border-filet border-l-4 bg-surface px-5 py-4 sm:grid-cols-[1fr_14rem] sm:items-center sm:gap-6 ${couleur.barre} ${archive ? "opacity-60" : couleur.fond}`}>
                <div className="flex min-w-0 items-center gap-4">
                <Link href={`/sites/${s.id}`} tabIndex={-1} aria-hidden="true"><LogoSite site={s} taille={52} /></Link>
                <div className="min-w-0">
                  <p className="flex flex-wrap items-center gap-2">
                    <Link href={`/sites/${s.id}`} className={`font-semibold hover:underline ${archive ? "text-encre-45" : ""}`}>{s.nom}</Link>
                    <BadgeTypeSite type={s.type_site} />
                    {s.heberge && <RepereHeberge />}
                    {s.archiveLe && <BadgeArchive />}
                    {!s.archiveLe && s.clientArchive && <BadgeArchive texte="Client archivé" />}
                  </p>
                  <a href={s.url} target="_blank" rel="noopener noreferrer" className="block break-all text-sm text-encre-70 underline decoration-filet underline-offset-4 hover:decoration-signal">
                    {s.url}
                  </a>
                  {s.type_debut && (
                    <p className="text-[13px] text-encre-45">
                      {TYPES_DEBUT[s.type_debut]}
                      {s.date_debut && ` le ${formaterDate(s.date_debut)}`}
                    </p>
                  )}
                </div>
                </div>
                <div className="text-sm sm:text-right">
                  <Link href={`/clients/${s.clientId}#sites`} className="font-medium hover:underline">{s.clientNom}</Link>
                  {s.contactNom && <p className="text-encre-45">{s.contactNom}</p>}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
