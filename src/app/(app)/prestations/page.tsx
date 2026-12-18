import type { Metadata } from "next";
import Link from "next/link";
import { ICONES, Picto } from "@/components/icones";
import { Alarme, BadgeArchive, BadgeEtat, BadgeTypeSite, Bandeau, COULEURS_SITE, LegendeSites, RepereHeberge, TitrePage, Vide } from "@/components/page";
import { EmblemeMaintenance, estNiveauMaintenance } from "@/components/embleme-maintenance";
import { tonEcheance } from "@/lib/metier/tableau";
import { exigerSession } from "@/lib/auth/requete";
import { db } from "@/lib/db";
import { STATUTS_PRESTATION, TYPES_PRESTATION, type TypePrestation } from "@/lib/metier/libelles";
import { formaterMontant } from "@/lib/metier/montants";
import { comprendHebergement, listerPrestations } from "@/lib/metier/prestations";
import { delaiTexte } from "@/lib/metier/renouvellements";
import { formaterDate } from "@/lib/metier/validation";
import { FormulaireRecherche } from "@/components/recherche-dynamique";

export const metadata: Metadata = { title: "Prestations — COM'HUGO GESTION WEB" };

type Proprietes = { searchParams: Promise<Record<string, string | string[] | undefined>> };
const premier = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
const MOIS = ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."];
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
  const select = "h-12 rounded-xl border border-filet bg-surface px-3 text-[15px] shadow-sm outline-none focus:border-encre";

  return (
    <>
      <TitrePage titre="Prestations">Classées de l&apos;échéance la plus proche à la plus lointaine. Une prestation s&apos;ajoute depuis la fiche client, sur un site.</TitrePage>

      <Bandeau ton="teinte" className="-mt-8 mb-8 py-5 sm:-mt-10 sm:py-6">
        <FormulaireRecherche className="grid gap-3 lg:grid-cols-[1fr_14rem_14rem_auto_auto] lg:items-center">
          <input name="q" defaultValue={recherche} placeholder="Rechercher une prestation, un site, un client, une formule…" aria-label="Rechercher"
            className="h-12 rounded-xl border border-filet bg-surface px-4 text-[15px] shadow-sm outline-none focus:border-encre" />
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
          <label className="flex items-center gap-2 px-1 text-sm font-medium text-encre-70">
            <input type="checkbox" name="toutes" value="1" defaultChecked={toutes} className="size-4 accent-[#110020]" />
            Résiliées, suspendues, archivées
          </label>
          <button type="submit" className="inline-flex h-12 items-center justify-center gap-2 rounded-xl bg-encre px-6 text-[15px] font-semibold text-white hover:bg-encre/90">
            <Picto icone={ICONES.recherche} />Filtrer</button>
        </FormulaireRecherche>
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm font-medium text-encre-70">
            <strong className="text-encre">{prestations.length}</strong> prestation{prestations.length > 1 ? "s" : ""}
            {filtre && (
              <>
                {" · "}
                <Link href="/prestations" className="font-semibold underline decoration-signal underline-offset-4 hover:text-encre">Tout afficher</Link>
              </>
            )}
            {" · "}
            <Link href="/calendrier" className="font-semibold underline decoration-signal underline-offset-4 hover:text-encre">Voir le calendrier</Link>
          </p>
          <LegendeSites />
        </div>
      </Bandeau>

      {prestations.length === 0 ? (
        <Vide>{filtre ? "Aucune prestation ne correspond à ces critères." : "Aucune prestation pour le moment. Ajoutez-en une depuis la fiche d'un client, sur l'un de ses sites."}</Vide>
      ) : (
        <ul className="grid gap-3 xl:grid-cols-2">
          {prestations.map((p) => {
            const couleur = COULEURS_SITE[p.siteType ?? "inconnu"];
            const inactive = p.statut !== "actif" || Boolean(p.archiveLe) || p.siteArchive || p.clientArchive;
            const ton = p.etat && !inactive ? tonEcheance(p.etat) : "neutre";
            const bloc = ton === "rouge" ? "bg-signal text-white" : ton === "orange" ? "bg-amber-300 text-encre" : ton === "vert" ? "bg-heberge text-white" : "bg-encre text-white";
            return (
              <li key={p.id}>
                <Link href={`/prestations/${p.id}`}
                  className={`flex h-full items-stretch gap-4 rounded-3xl border border-filet border-l-[6px] bg-surface p-4 shadow-[0_2px_8px_rgb(17_0_32/0.06)] transition hover:-translate-y-0.5 hover:shadow-[0_10px_24px_rgb(17_0_32/0.12)] ${couleur.barre} ${inactive ? "opacity-60" : ""}`}>
                  {p.periode ? (
                    <span className={`flex w-20 shrink-0 flex-col items-center justify-center rounded-2xl py-2 ${bloc}`}>
                      <span className="text-2xl font-bold leading-none">{Number(p.periode.echeance.slice(8))}</span>
                      <span className="text-[11px] font-bold uppercase">{MOIS[Number(p.periode.echeance.slice(5, 7)) - 1]}</span>
                      <span className="text-[11px] font-semibold opacity-80">{p.periode.echeance.slice(0, 4)}</span>
                    </span>
                  ) : (
                    <span className="flex w-20 shrink-0 items-center justify-center rounded-2xl bg-fond text-[12px] font-semibold text-encre-45">Sans date</span>
                  )}
                  <span className="min-w-0 flex-1 space-y-1.5">
                    <span className="flex flex-wrap items-center gap-2">
                      {estNiveauMaintenance(p.formuleNiveau) && <EmblemeMaintenance niveau={p.formuleNiveau} taille={28} />}
                      <span className="text-[16px] font-bold">{p.libelle}</span>
                      {comprendHebergement(p) && <RepereHeberge compact />}
                    </span>
                    <span className="flex flex-wrap items-center gap-2 text-sm text-encre-70">
                      <span className="font-semibold text-encre">{p.clientNom}</span> · {p.siteNom} <BadgeTypeSite type={p.siteType} />
                      {p.formuleNom && <span className="text-encre-45">· {p.formuleNom}</span>}
                    </span>
                    <span className="flex flex-wrap items-center gap-2 text-sm">
                      {p.etat && <BadgeEtat etat={p.etat} />}
                      {p.statut !== "actif" && <BadgeArchive texte={STATUTS_PRESTATION[p.statut]} />}
                      {p.archiveLe && <BadgeArchive />}
                      {p.periode && p.etat && (
                        <span className="text-encre-70">
                          {p.etat.regle ? `${formaterMontant(p.periode.ttc)} TTC` : `${delaiTexte(p.etat.joursAvantEcheance)} · devis avant le ${formaterDate(p.periode.limiteDevis)}`}
                        </span>
                      )}
                    </span>
                    {p.etat?.alerte && !p.etat.regle && <Alarme>{p.etat.alerte}</Alarme>}
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
