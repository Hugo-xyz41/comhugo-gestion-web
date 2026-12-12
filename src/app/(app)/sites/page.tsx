import type { Metadata } from "next";
import Link from "next/link";
import { BadgeArchive, TitrePage, Vide } from "@/components/page";
import { exigerSession } from "@/lib/auth/requete";
import { db } from "@/lib/db";
import { TYPES_DEBUT } from "@/lib/metier/libelles";
import { listerSites } from "@/lib/metier/sites";
import { formaterDate } from "@/lib/metier/validation";

export const metadata: Metadata = { title: "Sites — COM'HUGO GESTION WEB" };

type Proprietes = { searchParams: Promise<Record<string, string | string[] | undefined>> };
const premier = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

export default async function PageSites({ searchParams }: Proprietes) {
  await exigerSession();
  const parametres = await searchParams;
  const recherche = premier(parametres.q).slice(0, 100);
  const archives = premier(parametres.archives) === "1";
  const sites = await listerSites(db(), { recherche, archives });
  const filtre = Boolean(recherche || archives);

  return (
    <>
      <TitrePage titre="Sites">Un site s&apos;ajoute depuis la fiche de son client.</TitrePage>

      <form className="mb-6 grid gap-3 rounded-2xl border border-filet bg-surface p-4 sm:grid-cols-[1fr_auto_auto] sm:items-center" role="search">
        <input name="q" defaultValue={recherche} placeholder="Rechercher un site, une adresse, un client…" aria-label="Rechercher"
          className="h-11 rounded-lg border border-filet bg-surface px-3.5 text-[15px] outline-none focus:border-encre" />
        <label className="flex items-center gap-2 px-1 text-sm text-encre-70">
          <input type="checkbox" name="archives" value="1" defaultChecked={archives} className="size-4 accent-[#110020]" />
          Archivés
        </label>
        <button type="submit" className="h-11 rounded-lg bg-encre px-5 text-[15px] font-semibold text-white hover:bg-encre/90">Filtrer</button>
      </form>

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
        <ul className="divide-y divide-filet overflow-hidden rounded-2xl border border-filet bg-surface">
          {sites.map((s) => {
            const archive = Boolean(s.archiveLe) || s.clientArchive;
            return (
              <li key={s.id} className="grid gap-1 px-5 py-4 sm:grid-cols-[1fr_14rem] sm:items-center sm:gap-6">
                <div className="min-w-0">
                  <p className="flex flex-wrap items-center gap-2">
                    <span className={`font-semibold ${archive ? "text-encre-45" : ""}`}>{s.nom}</span>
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
