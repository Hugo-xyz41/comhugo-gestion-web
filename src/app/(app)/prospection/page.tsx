import type { Metadata } from "next";
import Link from "next/link";
import { ICONES, Picto } from "@/components/icones";
import { BoutonAction } from "@/components/fiches/formulaire-emails";
import { Alerte } from "@/components/formulaire";
import { Alarme, BadgeStatutProspect, Bandeau, LienBouton, TitrePage, Vide } from "@/components/page";
import { BellRing, Building2 } from "lucide-react";
import { exigerSession } from "@/lib/auth/requete";
import { db } from "@/lib/db";
import { STATUTS_PROSPECT, type StatutProspect } from "@/lib/metier/libelles";
import { CONSERVATION_ANS, LIMITE_PROSPECTS, listerProspects, nomContact, type ProspectListe } from "@/lib/metier/prospects";
import { lireReglages } from "@/lib/metier/reglages";
import { delaiTexte } from "@/lib/metier/renouvellements";
import { formaterDate } from "@/lib/metier/validation";
import { actionPasserRelance, actionPreparerRelance } from "./actions";
import { FormulaireRecherche } from "@/components/recherche-dynamique";

export const metadata: Metadata = { title: "Prospection — COM'HUGO GESTION WEB" };

type Proprietes = { searchParams: Promise<Record<string, string | string[] | undefined>> };
const premier = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

/** Couleur du nombre de chaque étape de l'entonnoir. */
const TONS_ETAPE: Record<StatutProspect, string> = {
  a_contacter: "text-encre", contacte: "text-vitrine", interesse: "text-ecommerce", devis_envoye: "text-amber-600",
  gagne: "text-heberge", perdu: "text-encre-45", opposition: "text-signal",
};

function TexteRelance({ p }: { p: ProspectListe }) {
  const r = p.relance;
  if (r.etat === "a_faire") return <Alarme>Relance n° {r.rang}/{r.total} à faire depuis le {formaterDate(r.date)}</Alarme>;
  if (r.etat === "prevue") return <span>Relance n° {r.rang}/{r.total} le {formaterDate(r.date)} ({delaiTexte(r.jours)})</span>;
  if (r.etat === "terminees") return <span>Sans réponse après {r.total} relances</span>;
  return null;
}

export default async function PageProspection({ searchParams }: Proprietes) {
  await exigerSession();
  const parametres = await searchParams;
  const recherche = premier(parametres.q).slice(0, 100);
  const statutSaisi = premier(parametres.statut);
  const statut = statutSaisi in STATUTS_PROSPECT ? (statutSaisi as StatutProspect) : null;
  const [prospects, tous, reglages] = await Promise.all([
    listerProspects(db(), { statut, recherche }),
    listerProspects(db()),
    lireReglages(db()),
  ]);
  const aRelancer = tous.filter((p) => p.relance.etat === "a_faire");
  const aExaminer = tous.filter((p) => p.aExaminer);
  const select = "h-12 rounded-xl border border-filet bg-surface px-3 text-[15px] shadow-sm outline-none focus:border-encre";

  return (
    <div className="space-y-8">
      <TitrePage
        titre="Prospection"
        actions={
          <>
            <LienBouton href="/prospection/oppositions" variante="discret">Liste d&apos;opposition</LienBouton>
            <LienBouton href="/prospection/nouveau">Nouveau prospect</LienBouton>
          </>
        }
      >
        Les entreprises que vous démarchez, avec leurs informations RGPD. Relances proposées à J+{reglages.relancesProspection.join(", J+")} après le
        premier contact (réglable dans <Link href="/regles" className="font-medium text-encre underline decoration-signal underline-offset-4">Règles</Link>) :
        rien ne part sans vous.
      </TitrePage>

      {premier(parametres.supprime) === "1" && <Alerte type="succes">Prospect supprimé, avec ses e-mails et son historique.</Alerte>}

      {/* Entonnoir : nombre de prospects par étape, cliquable pour filtrer. */}
      <Bandeau ton="teinte" className="-mt-8 sm:-mt-10">
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4 xl:grid-cols-7">
          {(Object.keys(STATUTS_PROSPECT) as StatutProspect[]).map((st) => {
            const n = tous.filter((p) => p.statut === st).length;
            const actif = statut === st;
            return (
              <li key={st}>
                <Link href={actif ? "/prospection" : `/prospection?statut=${st}`} aria-current={actif ? "page" : undefined}
                  className={`flex h-full flex-col justify-between gap-2 rounded-2xl p-4 shadow-sm ring-1 transition hover:-translate-y-0.5 hover:shadow-md ${actif ? "bg-encre text-white ring-encre" : `bg-surface ring-filet ${n === 0 ? "opacity-60" : ""}`}`}>
                  <span className={`text-3xl font-bold leading-none ${!actif && TONS_ETAPE[st]}`}>{n}</span>
                  <span className="text-[13px] font-semibold leading-tight">{STATUTS_PROSPECT[st]}</span>
                </Link>
              </li>
            );
          })}
        </ul>
        <FormulaireRecherche className="mt-5 grid gap-3 md:grid-cols-[1fr_16rem_auto] md:items-center">
          <input name="q" defaultValue={recherche} placeholder="Entreprise, contact, e-mail, site, ville, activité…" aria-label="Rechercher"
            className="h-12 rounded-xl border border-filet bg-surface px-4 text-[15px] shadow-sm outline-none focus:border-encre" />
          <select name="statut" defaultValue={statut ?? ""} aria-label="Statut" className={select}>
            <option value="">Tous les statuts</option>
            {Object.entries(STATUTS_PROSPECT).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
          <button className="inline-flex h-12 items-center justify-center gap-2 rounded-xl bg-encre px-6 text-[15px] font-semibold text-white hover:bg-encre/90">
            <Picto icone={ICONES.recherche} />Filtrer</button>
        </FormulaireRecherche>
      </Bandeau>

      {premier(parametres.supprime) === "1" && <Alerte type="succes">Prospect supprimé, avec ses e-mails et son historique.</Alerte>}

      {aRelancer.length > 0 && (
        <Bandeau ton="sombre">
          <h2 className="mb-4 flex items-center gap-3 text-xl font-bold tracking-tight sm:text-2xl">
            <span className="inline-flex size-10 items-center justify-center rounded-xl bg-signal" aria-hidden="true"><BellRing className="size-5" /></span>
            Relances à faire
            <span className="rounded-full bg-white px-2.5 py-0.5 text-sm font-bold text-encre">{aRelancer.length}</span>
          </h2>
          <ul className="grid gap-3 md:grid-cols-2 2xl:grid-cols-3">
            {aRelancer.map((p) => (
              <li key={p.id} className="flex flex-col gap-3 rounded-2xl bg-surface p-4 text-encre shadow-[0_6px_18px_rgb(0_0_0/0.25)]">
                <div className="min-w-0">
                  <Link href={`/prospection/${p.id}`} className="text-[17px] font-bold hover:underline hover:decoration-signal hover:underline-offset-4">{p.entreprise}</Link>
                  <p className="text-sm text-encre-70">
                    {[nomContact(p), p.email].filter(Boolean).join(" · ")} · premier contact le {formaterDate(p.premierContact)}
                  </p>
                  <p className="mt-1 text-sm"><TexteRelance p={p} /></p>
                </div>
                <div className="mt-auto flex flex-wrap items-start gap-2">
                  {p.email && <BoutonAction action={actionPreparerRelance.bind(null, p.id)} enCours="Préparation…" variante="secondaire">Préparer la relance</BoutonAction>}
                  <BoutonAction action={actionPasserRelance.bind(null, p.id)} enCours="…">Passer</BoutonAction>
                </div>
              </li>
            ))}
          </ul>
        </Bandeau>
      )}

      {aExaminer.length > 0 && (
        <Alerte type="info">
          {aExaminer.length} prospect{aExaminer.length > 1 ? "s" : ""} sans contact depuis plus de {CONSERVATION_ANS} ans : la CNIL recommande de supprimer
          leurs données. Ouvrez la fiche pour décider : {aExaminer.map((p, i) => (
            <span key={p.id}>{i > 0 && ", "}<Link href={`/prospection/${p.id}`} className="font-semibold underline">{p.entreprise}</Link></span>
          ))}.
        </Alerte>
      )}

      <section aria-label="Prospects">
        <h2 className="mb-4 flex items-center gap-3 text-xl font-bold tracking-tight">
          <span className="inline-flex size-10 items-center justify-center rounded-xl bg-encre text-white" aria-hidden="true"><Building2 className="size-5" /></span>
          {statut ? STATUTS_PROSPECT[statut] : "Tous les prospects"}
          <span className="rounded-full bg-surface px-2.5 py-0.5 text-sm font-bold ring-1 ring-filet">{prospects.length}</span>
          {(statut || recherche) && <Link href="/prospection" className="text-sm font-semibold underline decoration-signal underline-offset-4">Tout afficher</Link>}
        </h2>
        {prospects.length === 0 ? (
          <Vide>{recherche || statut ? "Aucun prospect ne correspond." : "Aucun prospect pour l'instant."}</Vide>
        ) : (
          <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
            {prospects.map((p) => (
              <li key={p.id}>
                <Link href={`/prospection/${p.id}`}
                  className={`group flex h-full flex-col gap-3 rounded-3xl border border-filet bg-surface p-5 shadow-[0_2px_8px_rgb(17_0_32/0.06)] transition hover:-translate-y-0.5 hover:shadow-[0_10px_24px_rgb(17_0_32/0.12)] ${p.statut === "perdu" || p.statut === "opposition" ? "opacity-70" : ""}`}>
                  <span className="flex items-start justify-between gap-2">
                    <span className="text-[17px] font-bold leading-snug group-hover:underline group-hover:decoration-signal group-hover:underline-offset-4">{p.entreprise}</span>
                    <BadgeStatutProspect statut={p.statut} />
                  </span>
                  <span className="space-y-0.5 text-sm text-encre-70">
                    {nomContact(p) && <span className="block font-semibold text-encre">{nomContact(p)}</span>}
                    {p.email && <span className="block truncate">{p.email}</span>}
                  </span>
                  <span className="flex flex-wrap gap-1.5 text-[12px] font-semibold">
                    {p.ville && <span className="rounded-full bg-fond px-2.5 py-0.5">📍 {p.ville}</span>}
                    {p.activite && <span className="rounded-full bg-fond px-2.5 py-0.5">{p.activite}</span>}
                    {p.technologie && <span className="rounded-full bg-ecommerce-fond px-2.5 py-0.5 text-ecommerce">{p.technologie}</span>}
                  </span>
                  {(p.aExaminer || p.relance.etat !== "aucune") && (
                    <span className="mt-auto border-t border-filet pt-3 text-[13px] text-encre-70">
                      {p.aExaminer && <Alarme>{CONSERVATION_ANS} ans sans contact</Alarme>}
                      <TexteRelance p={p} />
                    </span>
                  )}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
      {prospects.length >= LIMITE_PROSPECTS && <p className="text-sm text-encre-45">Seuls les {LIMITE_PROSPECTS} premiers sont affichés : affinez la recherche.</p>}
    </div>
  );
}
