import type { Metadata } from "next";
import Link from "next/link";
import { ICONES, Picto } from "@/components/icones";
import { BoutonAction } from "@/components/fiches/formulaire-emails";
import { Alerte } from "@/components/formulaire";
import { Alarme, BadgeStatutProspect, Carte, LienBouton, TitrePage, Vide } from "@/components/page";
import { exigerSession } from "@/lib/auth/requete";
import { db } from "@/lib/db";
import { STATUTS_PROSPECT, type StatutProspect } from "@/lib/metier/libelles";
import { CONSERVATION_ANS, LIMITE_PROSPECTS, listerProspects, nomContact, type ProspectListe } from "@/lib/metier/prospects";
import { lireReglages } from "@/lib/metier/reglages";
import { delaiTexte } from "@/lib/metier/renouvellements";
import { formaterDate } from "@/lib/metier/validation";
import { actionPasserRelance, actionPreparerRelance } from "./actions";

export const metadata: Metadata = { title: "Prospection — COM'HUGO GESTION WEB" };

type Proprietes = { searchParams: Promise<Record<string, string | string[] | undefined>> };
const premier = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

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
  const select = "h-11 rounded-lg border border-filet bg-surface px-3 text-[15px] outline-none focus:border-encre";

  return (
    <div className="space-y-6">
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

      {aRelancer.length > 0 && (
        <Carte titre={`Relances à faire (${aRelancer.length})`}>
          <ul className="divide-y divide-filet">
            {aRelancer.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <div className="min-w-0">
                  <Link href={`/prospection/${p.id}`} className="font-semibold hover:underline">{p.entreprise}</Link>
                  <p className="text-sm text-encre-70">
                    {[nomContact(p), p.email].filter(Boolean).join(" · ")} · premier contact le {formaterDate(p.premierContact)}
                  </p>
                  <p className="text-sm"><TexteRelance p={p} /></p>
                </div>
                <div className="flex flex-wrap items-start gap-2">
                  {p.email && <BoutonAction action={actionPreparerRelance.bind(null, p.id)} enCours="Préparation…" variante="secondaire">Préparer la relance</BoutonAction>}
                  <BoutonAction action={actionPasserRelance.bind(null, p.id)} enCours="…">Passer</BoutonAction>
                </div>
              </li>
            ))}
          </ul>
        </Carte>
      )}

      {aExaminer.length > 0 && (
        <Alerte type="info">
          {aExaminer.length} prospect{aExaminer.length > 1 ? "s" : ""} sans contact depuis plus de {CONSERVATION_ANS} ans : la CNIL recommande de supprimer
          leurs données. Ouvrez la fiche pour décider : {aExaminer.map((p, i) => (
            <span key={p.id}>{i > 0 && ", "}<Link href={`/prospection/${p.id}`} className="font-semibold underline">{p.entreprise}</Link></span>
          ))}.
        </Alerte>
      )}

      <form className="grid gap-3 rounded-2xl border border-filet bg-surface p-4 md:grid-cols-[1fr_16rem_auto] md:items-center" role="search">
        <input name="q" defaultValue={recherche} placeholder="Entreprise, contact, e-mail, site, ville, activité…" aria-label="Rechercher"
          className="h-11 rounded-lg border border-filet bg-surface px-3.5 text-[15px] outline-none focus:border-encre" />
        <select name="statut" defaultValue={statut ?? ""} aria-label="Statut" className={select}>
          <option value="">Tous les statuts</option>
          {Object.entries(STATUTS_PROSPECT).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
        <button className="h-11 inline-flex items-center justify-center gap-2 rounded-lg bg-encre px-5 text-[15px] font-semibold text-white">
          <Picto icone={ICONES.recherche} />Filtrer</button>
      </form>

      {prospects.length === 0 ? (
        <Vide>{recherche || statut ? "Aucun prospect ne correspond." : "Aucun prospect pour l'instant."}</Vide>
      ) : (
        <ul className="divide-y divide-filet overflow-hidden rounded-xl border border-filet bg-surface">
          {prospects.map((p) => (
            <li key={p.id}>
              <Link href={`/prospection/${p.id}`} className="grid gap-x-4 gap-y-1 px-4 py-3 transition hover:bg-fond/60 md:grid-cols-[1fr_auto] md:items-center">
                <span className="min-w-0">
                  <span className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold">{p.entreprise}</span>
                    {p.aExaminer && <Alarme>{CONSERVATION_ANS} ans sans contact</Alarme>}
                  </span>
                  <span className="block truncate text-sm text-encre-70">
                    {[nomContact(p), p.email, p.ville, p.activite, p.technologie].filter(Boolean).join(" · ")}
                  </span>
                  <span className="block text-[13px] text-encre-45"><TexteRelance p={p} /></span>
                </span>
                <BadgeStatutProspect statut={p.statut} />
              </Link>
            </li>
          ))}
        </ul>
      )}
      {prospects.length >= LIMITE_PROSPECTS && <p className="text-sm text-encre-45">Seuls les {LIMITE_PROSPECTS} premiers sont affichés : affinez la recherche.</p>}
    </div>
  );
}
