import type { Metadata } from "next";
import { FileDown, FileSpreadsheet } from "lucide-react";
import Link from "next/link";
import { ICONES, Picto } from "@/components/icones";
import { BadgeArchive, BadgeStatut, LienBouton, TitrePage, Vide } from "@/components/page";
import { exigerSession } from "@/lib/auth/requete";
import { db } from "@/lib/db";
import { estStatutClient, LIMITE_LISTE, listerClients, STATUTS_CLIENT } from "@/lib/metier/clients";
import { formaterHorodatage } from "@/lib/metier/validation";

export const metadata: Metadata = { title: "Clients — COM'HUGO GESTION WEB" };

type Proprietes = { searchParams: Promise<Record<string, string | string[] | undefined>> };
const premier = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

export default async function PageClients({ searchParams }: Proprietes) {
  await exigerSession();
  const parametres = await searchParams;
  const recherche = premier(parametres.q).slice(0, 100);
  const statutSaisi = premier(parametres.statut);
  const statut = estStatutClient(statutSaisi) ? statutSaisi : null;
  const archives = premier(parametres.archives) === "1";
  const clients = await listerClients(db(), { recherche, statut, archives });
  const filtre = Boolean(recherche || statut || archives);
  const exporter = (format: "csv" | "xlsx") => {
    const p = new URLSearchParams({ format });
    if (recherche) p.set("q", recherche);
    if (statut) p.set("statut", statut);
    if (archives) p.set("archives", "1");
    return `/clients/export?${p}`;
  };

  return (
    <>
      <TitrePage
        titre="Clients"
        actions={
          <>
            {clients.length > 0 && (
              <>
                <a href={exporter("xlsx")} download className="inline-flex h-11 items-center gap-2 rounded-lg border border-filet bg-surface px-4 text-[15px] font-semibold hover:border-encre/40"
                  title="Clients et contacts de la liste ci-dessous (filtres appliqués), au format Excel">
                  <Picto icone={FileSpreadsheet} />
                  Exporter (Excel)
                </a>
                <a href={exporter("csv")} download className="inline-flex h-11 items-center gap-2 rounded-lg border border-filet bg-surface px-4 text-[15px] font-semibold hover:border-encre/40"
                  title="Mêmes données au format CSV (séparateur point-virgule). Pour Excel, préférez le format Excel, qui garde le 0 des numéros de téléphone.">
                  <Picto icone={FileDown} />
                  CSV
                </a>
              </>
            )}
            <LienBouton href="/clients/nouveau">Nouveau client</LienBouton>
          </>
        }
      />

      <form className="mb-6 grid gap-3 rounded-2xl border border-filet bg-surface p-4 sm:grid-cols-[1fr_12rem_auto_auto] sm:items-center" role="search">
        <input
          name="q"
          defaultValue={recherche}
          placeholder="Rechercher un client, un contact, un e-mail, un site…"
          aria-label="Rechercher"
          className="h-11 rounded-lg border border-filet bg-surface px-3.5 text-[15px] outline-none focus:border-encre"
        />
        <select name="statut" defaultValue={statut ?? ""} aria-label="Statut"
          className="h-11 rounded-lg border border-filet bg-surface px-3 text-[15px] outline-none focus:border-encre">
          <option value="">Tous les statuts</option>
          {Object.entries(STATUTS_CLIENT).map(([valeur, libelle]) => (
            <option key={valeur} value={valeur}>{libelle}</option>
          ))}
        </select>
        <label className="flex items-center gap-2 px-1 text-sm text-encre-70">
          <input type="checkbox" name="archives" value="1" defaultChecked={archives} className="size-4 accent-[#110020]" />
          Archivés
        </label>
        <button type="submit" className="h-11 inline-flex items-center justify-center gap-2 rounded-lg bg-encre px-5 text-[15px] font-semibold text-white hover:bg-encre/90">
          <Picto icone={ICONES.recherche} />
          Filtrer
        </button>
      </form>

      <p className="mb-3 text-sm text-encre-45">
        {clients.length} client{clients.length > 1 ? "s" : ""}
        {filtre && " correspondant aux critères"}
        {filtre && (
          <>
            {" · "}
            <Link href="/clients" className="underline underline-offset-4 hover:text-encre">Tout afficher</Link>
          </>
        )}
        {clients.length >= LIMITE_LISTE && ` (limité aux ${LIMITE_LISTE} premiers : affinez la recherche ; l'export, lui, contient tous les clients correspondants)`}
      </p>

      {clients.length === 0 ? (
        <Vide>{filtre ? "Aucun client ne correspond à ces critères." : "Aucun client pour le moment. Créez la première fiche."}</Vide>
      ) : (
        <ul className="divide-y divide-filet overflow-hidden rounded-2xl border border-filet bg-surface">
          {clients.map((c) => (
            <li key={c.id}>
              <Link href={`/clients/${c.id}`} className="grid gap-1 px-5 py-4 transition hover:bg-fond/60 sm:grid-cols-[1fr_auto_10rem] sm:items-center sm:gap-6">
                <span className="flex min-w-0 flex-wrap items-center gap-2">
                  <span className={`truncate font-semibold ${c.archiveLe ? "text-encre-45" : ""}`}>{c.nom}</span>
                  <BadgeStatut statut={c.statut} />
                  {c.archiveLe && <BadgeArchive />}
                </span>
                <span className="text-sm text-encre-70">
                  {c.nbContacts} contact{c.nbContacts > 1 ? "s" : ""} · {c.nbSites} site{c.nbSites > 1 ? "s" : ""}
                </span>
                <span className="text-[13px] text-encre-45 sm:text-right">Modifié le {formaterHorodatage(c.modifieLe)}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
