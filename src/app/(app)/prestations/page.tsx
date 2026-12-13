import type { Metadata } from "next";
import Link from "next/link";
import { ICONES, Picto } from "@/components/icones";
import { Alarme, BadgeArchive, BadgeEtat, BadgeTypeSite, COULEURS_SITE, LegendeSites, RepereHeberge, TitrePage, Vide } from "@/components/page";
import { exigerSession } from "@/lib/auth/requete";
import { db } from "@/lib/db";
import { STATUTS_PRESTATION, TYPES_PRESTATION, type TypePrestation } from "@/lib/metier/libelles";
import { formaterMontant } from "@/lib/metier/montants";
import { comprendHebergement, listerPrestations } from "@/lib/metier/prestations";
import { delaiTexte } from "@/lib/metier/renouvellements";
import { formaterDate } from "@/lib/metier/validation";

export const metadata: Metadata = { title: "Prestations — COM'HUGO GESTION WEB" };

type Proprietes = { searchParams: Promise<Record<string, string | string[] | undefined>> };
const premier = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
const ETATS = {
  ouvert: "À suivre (non réglés)",
  expire: "Expirés",
  devis_envoye: "Devis envoyés",
  regle: "Réglés (confirmés, résiliés)",
} as const;

export default async function PagePrestations({ searchParams }: Proprietes) {
  await exigerSession();
  const parametres = await searchParams;
  const recherche = premier(parametres.q).slice(0, 100);
  const typeSaisi = premier(parametres.type);
  const type = typeSaisi in TYPES_PRESTATION ? (typeSaisi as TypePrestation) : null;
  const etatSaisi = premier(parametres.etat);
  const etat = etatSaisi in ETATS ? (etatSaisi as keyof typeof ETATS) : null;
  const toutes = premier(parametres.toutes) === "1";
  const toutesLesPrestations = await listerPrestations(db(), { recherche, type, toutes, archives: toutes });
  const prestations = toutesLesPrestations.filter((p) => {
    if (!etat || !p.etat) return !etat;
    if (etat === "ouvert") return !p.etat.regle;
    if (etat === "regle") return p.etat.regle;
    return p.etat.code === etat;
  });
  const filtre = Boolean(recherche || type || etat || toutes);
  const select = "h-11 rounded-lg border border-filet bg-surface px-3 text-[15px] outline-none focus:border-encre";

  return (
    <>
      <TitrePage titre="Prestations">Classées de l&apos;échéance la plus proche à la plus lointaine. Une prestation s&apos;ajoute depuis la fiche client, sur un site.</TitrePage>

      <form className="mb-4 grid gap-3 rounded-2xl border border-filet bg-surface p-4 lg:grid-cols-[1fr_13rem_13rem_auto_auto] lg:items-center" role="search">
        <input name="q" defaultValue={recherche} placeholder="Rechercher une prestation, un site, un client, une formule…" aria-label="Rechercher"
          className="h-11 rounded-lg border border-filet bg-surface px-3.5 text-[15px] outline-none focus:border-encre" />
        <select name="type" defaultValue={type ?? ""} aria-label="Type de prestation" className={select}>
          <option value="">Tous les types</option>
          {Object.entries(TYPES_PRESTATION).map(([valeur, libelle]) => (
            <option key={valeur} value={valeur}>{libelle}</option>
          ))}
        </select>
        <select name="etat" defaultValue={etat ?? ""} aria-label="État du renouvellement" className={select}>
          <option value="">Tous les états</option>
          {Object.entries(ETATS).map(([valeur, libelle]) => (
            <option key={valeur} value={valeur}>{libelle}</option>
          ))}
        </select>
        <label className="flex items-center gap-2 px-1 text-sm text-encre-70">
          <input type="checkbox" name="toutes" value="1" defaultChecked={toutes} className="size-4 accent-[#110020]" />
          Résiliées, suspendues, archivées
        </label>
        <button type="submit" className="h-11 inline-flex items-center justify-center gap-2 rounded-lg bg-encre px-5 text-[15px] font-semibold text-white hover:bg-encre/90">
          <Picto icone={ICONES.recherche} />Filtrer</button>
      </form>
      <div className="mb-6"><LegendeSites /></div>

      <p className="mb-3 text-sm text-encre-45">
        {prestations.length} prestation{prestations.length > 1 ? "s" : ""}
        {filtre && (
          <>
            {" · "}
            <Link href="/prestations" className="underline underline-offset-4 hover:text-encre">Tout afficher</Link>
          </>
        )}
        {" · "}
        <Link href="/calendrier" className="underline underline-offset-4 hover:text-encre">Voir le calendrier</Link>
      </p>

      {prestations.length === 0 ? (
        <Vide>{filtre ? "Aucune prestation ne correspond à ces critères." : "Aucune prestation pour le moment. Ajoutez-en une depuis la fiche d'un client, sur l'un de ses sites."}</Vide>
      ) : (
        <ul className="space-y-2">
          {prestations.map((p) => {
            const couleur = COULEURS_SITE[p.siteType ?? "inconnu"];
            const inactive = p.statut !== "actif" || Boolean(p.archiveLe) || p.siteArchive || p.clientArchive;
            return (
              <li key={p.id}>
                <Link href={`/prestations/${p.id}`}
                  className={`grid gap-2 rounded-xl border border-filet border-l-4 bg-surface px-5 py-4 transition hover:border-encre/30 sm:grid-cols-[1fr_15rem] sm:items-center sm:gap-6 ${couleur.barre} ${inactive ? "opacity-60" : couleur.fond}`}>
                  <span className="min-w-0 space-y-1">
                    <span className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold">{p.libelle}</span>
                      {comprendHebergement(p) && <RepereHeberge compact />}
                      {p.etat && <BadgeEtat etat={p.etat} />}
                      {p.statut !== "actif" && <BadgeArchive texte={STATUTS_PRESTATION[p.statut]} />}
                      {p.archiveLe && <BadgeArchive />}
                    </span>
                    <span className="flex flex-wrap items-center gap-2 text-sm text-encre-70">
                      {p.clientNom} · {p.siteNom} <BadgeTypeSite type={p.siteType} />
                      {p.formuleNom && <span className="text-encre-45">· {p.formuleNom}</span>}
                    </span>
                  </span>
                  {p.periode && p.etat && (
                    <span className="text-sm sm:text-right">
                      <span className="block font-semibold">Échéance le {formaterDate(p.periode.echeance)}</span>
                      <span className="block text-encre-70">
                        {p.etat.regle ? formaterMontant(p.periode.ttc) + " TTC" : `${delaiTexte(p.etat.joursAvantEcheance)} · devis avant le ${formaterDate(p.periode.limiteDevis)}`}
                      </span>
                      {p.etat.alerte && !p.etat.regle && <Alarme>{p.etat.alerte}</Alarme>}
                    </span>
                  )}
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
