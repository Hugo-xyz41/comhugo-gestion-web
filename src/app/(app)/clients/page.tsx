import type { Metadata } from "next";
import { FileDown, FileSpreadsheet, Globe, Users } from "lucide-react";
import Link from "next/link";
import { ICONES, Picto } from "@/components/icones";
import { BadgeArchive, BadgeStatut, Bandeau, LienBouton, TitrePage, Vide } from "@/components/page";
import { exigerSession } from "@/lib/auth/requete";
import { db } from "@/lib/db";
import { estStatutClient, LIMITE_LISTE, listerClients, STATUTS_CLIENT } from "@/lib/metier/clients";
import { formaterHorodatage } from "@/lib/metier/validation";
import { FormulaireRecherche } from "@/components/recherche-dynamique";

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

      <Bandeau ton="teinte" className="-mt-8 mb-8 py-5 sm:-mt-10 sm:py-6">
        <FormulaireRecherche className="grid gap-3 sm:grid-cols-[1fr_14rem_auto_auto] sm:items-center">
          <input
            name="q"
            defaultValue={recherche}
            placeholder="Rechercher un client, un contact, un e-mail, un site…"
            aria-label="Rechercher"
            className="h-12 rounded-xl border border-filet bg-surface px-4 text-[15px] shadow-sm outline-none focus:border-encre"
          />
          <select name="statut" defaultValue={statut ?? ""} aria-label="Statut"
            className="h-12 rounded-xl border border-filet bg-surface px-3 text-[15px] shadow-sm outline-none focus:border-encre">
            <option value="">Tous les statuts</option>
            {Object.entries(STATUTS_CLIENT).map(([valeur, libelle]) => (
              <option key={valeur} value={valeur}>{libelle}</option>
            ))}
          </select>
          <label className="flex items-center gap-2 px-1 text-sm font-medium text-encre-70">
            <input type="checkbox" name="archives" value="1" defaultChecked={archives} className="size-4 accent-[#110020]" />
            Archivés
          </label>
          <button type="submit" className="inline-flex h-12 items-center justify-center gap-2 rounded-xl bg-encre px-6 text-[15px] font-semibold text-white hover:bg-encre/90">
            <Picto icone={ICONES.recherche} />
            Filtrer
          </button>
        </FormulaireRecherche>
        <p className="mt-3 text-sm font-medium text-encre-70">
          <strong className="text-encre">{clients.length}</strong> client{clients.length > 1 ? "s" : ""}
          {filtre && " correspondant aux critères"}
          {filtre && (
            <>
              {" · "}
              <Link href="/clients" className="font-semibold underline decoration-signal underline-offset-4 hover:text-encre">Tout afficher</Link>
            </>
          )}
          {clients.length >= LIMITE_LISTE && ` (limité aux ${LIMITE_LISTE} premiers : affinez la recherche ; l'export, lui, contient tous les clients correspondants)`}
        </p>
      </Bandeau>

      {clients.length === 0 ? (
        <Vide>{filtre ? "Aucun client ne correspond à ces critères." : "Aucun client pour le moment. Créez la première fiche."}</Vide>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
          {clients.map((c) => (
            <li key={c.id}>
              <Link href={`/clients/${c.id}`}
                className={`group flex h-full flex-col gap-4 rounded-3xl border border-filet bg-surface p-5 shadow-[0_2px_8px_rgb(17_0_32/0.06)] transition hover:-translate-y-0.5 hover:border-encre/30 hover:shadow-[0_10px_24px_rgb(17_0_32/0.12)] ${c.archiveLe ? "opacity-70" : ""}`}>
                <span className="flex items-start gap-3">
                  <span aria-hidden="true" className={`grid size-12 shrink-0 place-items-center rounded-2xl text-[17px] font-bold text-white ${c.archiveLe ? "bg-encre/40" : "bg-linear-to-br from-encre to-[#4a1030]"}`}>
                    {initiales(c.nom)}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[17px] font-bold leading-snug group-hover:underline group-hover:decoration-signal group-hover:underline-offset-4">{c.nom}</span>
                    <span className="mt-1 flex flex-wrap items-center gap-1.5">
                      <BadgeStatut statut={c.statut} />
                      {c.archiveLe && <BadgeArchive />}
                    </span>
                  </span>
                </span>
                <span className="mt-auto flex flex-wrap items-center gap-2 text-sm">
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-vitrine-fond px-3 py-1 font-semibold text-vitrine">
                    <Globe aria-hidden="true" className="size-3.5" />{c.nbSites} site{c.nbSites > 1 ? "s" : ""}
                  </span>
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-fond px-3 py-1 font-semibold text-encre-70">
                    <Users aria-hidden="true" className="size-3.5" />{c.nbContacts} contact{c.nbContacts > 1 ? "s" : ""}
                  </span>
                </span>
                <span className="border-t border-filet pt-3 text-[13px] text-encre-45">Modifié le {formaterHorodatage(c.modifieLe)}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

/** « Boulangerie Martin » → « BM » ; « TEST · Garage » → « TG ». */
function initiales(nom: string) {
  const mots = nom.replace(/[^\p{L}\p{N} ]/gu, " ").split(/\s+/).filter(Boolean);
  return ((mots[0]?.[0] ?? "") + (mots[1]?.[0] ?? "")).toUpperCase() || "?";
}
