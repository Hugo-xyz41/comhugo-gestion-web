import type { Metadata } from "next";
import Link from "next/link";
import { BellRing, CalendarCheck, CalendarClock, FilePen, History, Hourglass, Inbox, MailCheck, PenLine, Send, ShieldCheck, Zap } from "lucide-react";
import { PastilleCategorie, dateCourte } from "@/components/echeances";
import { BoutonCalcul, FormulaireTraiterRappel } from "@/components/fiches/formulaire-rappels";
import { LogoSite } from "@/components/logo-site";
import { Bandeau, TitrePage, Vide } from "@/components/page";
import { exigerSession } from "@/lib/auth/requete";
import { db } from "@/lib/db";
import { aujourdhuiParis, joursEntre } from "@/lib/metier/dates";
import { ETAPES_PERIODE, nomPalier } from "@/lib/metier/libelles";
import { formaterMontant } from "@/lib/metier/montants";
import { dernieresExecutions, listerRappels, STATUTS_RAPPEL, type Rappel } from "@/lib/metier/rappels";
import { lireReglages } from "@/lib/metier/reglages";
import { delaiTexte } from "@/lib/metier/renouvellements";
import { formaterHorodatage } from "@/lib/metier/validation";
import { actionLancerCalcul, actionTraiterRappel } from "./actions";
import { actionPreparerRappel } from "../emails/actions";
import { FormulairePreparerRappel } from "@/components/fiches/formulaire-emails";
import { CODE_MODELE_RELANCE_FIN, listerModeles, modelePropose } from "@/lib/metier/emails";
import { envoisFaits } from "@/lib/metier/relances-auto";

const JOUR = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short", timeZone: "Europe/Paris" });

export const metadata: Metadata = { title: "Rappels — COM'HUGO GESTION WEB" };

const lienFiltre = (actif: boolean) =>
  `inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold transition ${actif ? "bg-encre text-white shadow-sm" : "text-encre-70 hover:bg-surface hover:text-encre"}`;

/** Les trois temps d'un rappel, du calcul automatique à l'envoi par Hugo. */
function CommentCaMarche({ heure, delais, auto }: { heure: number; delais: number[]; auto: number[] | null }) {
  const etapes = [
    ...(auto
      ? [{ icone: Zap, titre: "Les e-mails de fin de contrat partent seuls", texte: `À J-${auto.join(", J-")} avant la fin du contrat, au client, vous en copie (activé dans Règles).`, auto: true }]
      : []),
    { icone: BellRing, titre: "L'application vous prévient", texte: `Chaque matin dès ${heure} h, à J-${delais.join(", J-")} avant la date limite de signature du devis.`, auto: true },
    { icone: FilePen, titre: "Vous préparez l'e-mail", texte: auto ? "Un clic crée une relance en texte simple : « avez-vous bien reçu mon e-mail ? souhaitez-vous un devis ? »." : "Un clic crée un brouillon à partir du modèle : vous le relisez et le modifiez si besoin.", auto: false },
    { icone: Send, titre: "Vous l'envoyez vous-même", texte: "Rien ne part sans votre « Oui, envoyer maintenant ». Le rappel passe alors « traité ».", auto: false },
  ];
  return (
    <Bandeau ton="sombre" className="-mt-8 mb-8 sm:-mt-10">
      <p className="mb-4 text-sm font-bold uppercase tracking-[0.18em] text-white/70">Comment ça marche</p>
      <ol className={`grid gap-3 ${auto ? "md:grid-cols-2 xl:grid-cols-4" : "md:grid-cols-3"}`}>
        {etapes.map((e, i) => (
          <li key={e.titre} className="relative flex gap-3 rounded-2xl bg-white/[0.07] p-4 ring-1 ring-white/15">
            <span className={`flex size-12 shrink-0 items-center justify-center rounded-xl ${e.auto ? "bg-white text-encre" : "bg-signal text-white"}`} aria-hidden="true">
              <e.icone className="size-6" />
            </span>
            <div>
              <p className="font-bold"><span className="text-white/60">{i + 1}.</span> {e.titre}</p>
              <p className="mt-0.5 text-[13px] leading-relaxed text-white/85">{e.texte}</p>
              <p className={`mt-1.5 inline-block rounded-full px-2 py-0.5 text-[11px] font-bold uppercase tracking-wider ${e.auto ? "bg-white/15 text-white" : "bg-signal text-white"}`}>{e.auto ? "Automatique" : "C'est vous"}</p>
            </div>
          </li>
        ))}
      </ol>
    </Bandeau>
  );
}

/** Frise : date du rappel → date limite de signature → échéance. */
function Frise({ r, finDans }: { r: Rappel; finDans: number }) {
  const points = [
    { icone: BellRing, libelle: `Rappel J-${r.delai}`, date: r.date },
    { icone: PenLine, libelle: "Signature avant le", date: r.limiteDevis, fort: true },
    { icone: CalendarCheck, libelle: `Fin du contrat (J-${Math.max(finDans, 0)})`, date: r.echeance },
  ];
  return (
    <ol className="flex flex-wrap items-center gap-x-1 gap-y-2 text-[13px]">
      {points.map((p, i) => (
        <li key={p.libelle} className="flex items-center gap-1">
          {i > 0 && <span className="mx-1 h-px w-5 bg-encre/30" aria-hidden="true" />}
          <span className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 ${p.fort ? "bg-encre font-semibold text-white" : "bg-fond text-encre-70"}`}>
            <p.icone aria-hidden="true" className="size-3.5" />
            {p.libelle} {dateCourte(p.date)}
          </span>
        </li>
      ))}
    </ol>
  );
}

const GROUPES = [
  { cle: "urgent", titre: "Urgent : moins de 8 jours pour faire signer", icone: Hourglass, max: 7, classe: "bg-signal text-white" },
  { cle: "mois", titre: "Dans le mois", icone: CalendarClock, max: 31, classe: "bg-amber-400 text-encre" },
  { cle: "plus_tard", titre: "Plus tard", icone: CalendarCheck, max: Infinity, classe: "bg-encre text-white" },
] as const;

export default async function PageRappels({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await exigerSession();
  const historique = (await searchParams).vue === "historique";
  const [rappels, executions, reglages, modeles] = await Promise.all([
    listerRappels(db(), { historique }),
    dernieresExecutions(db(), 1),
    lireReglages(db()),
    listerModeles(db()),
  ]);
  const automatiques = await envoisFaits(db(), [...new Set(rappels.map((r) => r.periodeId))]);
  const relanceFin = modeles.find((m) => m.code === CODE_MODELE_RELANCE_FIN);
  // Modèle proposé : la relance en texte simple quand l'e-mail HTML de fin de contrat part déjà automatiquement.
  const modeleDe = (r: Rappel) => {
    const propose = modelePropose(pourRappels, r.type);
    return (reglages.finContratAuto && propose?.format === "html" && relanceFin ? relanceFin : propose)?.id ?? "";
  };
  const pourRappels = modeles.filter((m) => !m.code.startsWith("prospection_"));
  const choixModeles = pourRappels.map((m) => ({ valeur: m.id, libelle: `${m.nom}${m.format === "html" ? " · HTML" : ""}` }));
  const aujourdhui = aujourdhuiParis();
  const derniere = executions[0];
  const aTraiter = (r: Rappel) => joursEntre(aujourdhui, r.limiteDevis);
  const groupes = historique
    ? [{ cle: "historique", titre: "", icone: History, classe: "", rappels }]
    : GROUPES.map((g, i) => ({
        ...g,
        rappels: rappels.filter((r) => aTraiter(r) <= g.max && (i === 0 || aTraiter(r) > GROUPES[i - 1].max)),
      })).filter((g) => g.rappels.length > 0);

  const carte = (r: Rappel) => {
    const jours = aTraiter(r);
    const enAttente = r.statut === "a_traiter";
    const urgent = enAttente && jours <= 7;
    // Jours avant la fin du contrat : aujourd'hui pour un rappel à traiter, au jour du rappel dans l'historique.
    const finDans = joursEntre(enAttente ? aujourdhui : r.date, r.echeance);
    const envois = automatiques.filter((e) => e.periodeId === r.periodeId).reverse();
    return (
      <li key={r.id} className={`overflow-hidden rounded-3xl border bg-surface shadow-[0_2px_10px_rgb(17_0_32/0.07)] ${urgent ? "border-signal/60 ring-1 ring-signal/30" : "border-filet"}`}>
        <div className="grid gap-4 p-4 sm:grid-cols-[6.5rem_minmax(0,1fr)] sm:p-5 xl:grid-cols-[6.5rem_minmax(0,1fr)_minmax(22rem,auto)]">
          {/* Compte à rebours jusqu'à la date limite de signature. */}
          <div className={`flex flex-col items-center justify-center rounded-xl px-2 py-3 text-center ${!enAttente ? "bg-fond text-encre-70" : urgent ? "bg-signal text-white" : jours <= 31 ? "bg-amber-100 text-amber-950 ring-1 ring-amber-500" : "bg-encre text-white"}`}>
            {enAttente && jours >= 0 ? (
              <>
                <span className="text-3xl font-bold leading-none">{jours}</span>
                <span className="mt-1 text-[11px] font-semibold leading-tight">jour{jours > 1 ? "s" : ""} pour faire signer</span>
              </>
            ) : (
              <>
                <span className="text-xl font-bold leading-none">J-{r.delai}</span>
                <span className="mt-1 text-[11px] font-semibold leading-tight">{enAttente ? "date limite passée" : STATUTS_RAPPEL[r.statut]}</span>
              </>
            )}
          </div>
          <div className="min-w-0 space-y-2.5">
            <div className="flex items-center gap-3">
              <Link href={`/sites/${r.siteId}`} tabIndex={-1} aria-hidden="true">
                <LogoSite site={{ id: r.siteId, nom: r.siteNom, logo: r.siteLogo, type_site: r.siteType }} taille={44} />
              </Link>
              <div className="min-w-0">
                <p className="flex flex-wrap items-center gap-2">
                  <Link href={`/prestations/${r.prestationId}`} className="text-[16px] font-semibold hover:underline">{r.siteNom}</Link>
                  <PastilleCategorie type={r.type} />
                  <span className={`rounded-md px-2 py-0.5 text-xs font-bold ${finDans <= 30 ? "bg-signal text-white" : "bg-encre text-white"}`}
                    title={`Fin du contrat le ${dateCourte(r.echeance)}`}>
                    J-{Math.max(finDans, 0)} avant la fin du contrat
                  </span>
                </p>
                <p className="truncate text-sm text-encre-70">
                  <Link href={`/clients/${r.clientId}`} className="font-medium text-encre hover:underline">{r.clientNom}</Link>
                  {" · "}{r.prestation} · {formaterMontant(r.ttc)} TTC · {ETAPES_PERIODE[r.etape]}
                </p>
              </div>
            </div>
            <Frise r={r} finDans={finDans} />
            {envois.length > 0 && (
              <p className="flex flex-wrap items-center gap-1.5 text-[13px] text-encre-70">
                <MailCheck aria-hidden="true" className="size-3.5 text-heberge" />
                E-mails automatiques déjà envoyés :
                {envois.map((e) => (
                  <Link key={e.id} href={`/emails/${e.id}`} className={`rounded px-1.5 py-0.5 text-[12px] font-semibold ${e.statut === "envoye" ? "bg-heberge-fond text-heberge" : "bg-signal text-white"}`}>
                    {e.palier !== null ? nomPalier(e.palier) : "Auto"} · {JOUR.format(e.date)}
                  </Link>
                ))}
              </p>
            )}
            {enAttente && (
              <p className={`text-[13px] font-medium ${urgent ? "text-signal" : "text-encre-70"}`}>
                Date limite de signature {delaiTexte(jours)}.
              </p>
            )}
            {historique && (
              <p className="text-[13px] text-encre-45">
                <span className="font-medium text-encre-70">{STATUTS_RAPPEL[r.statut]}</span>
                {r.traiteLe && ` le ${formaterHorodatage(r.traiteLe)}`}
                {r.note && ` · « ${r.note} »`}
              </p>
            )}
          </div>
          {enAttente && (
            <div className="space-y-3 rounded-xl bg-fond p-3.5 sm:col-span-2 xl:col-span-1">
              <div>
                <p className="mb-1.5 flex items-center gap-1.5 text-[13px] font-semibold"><FilePen aria-hidden="true" className="size-3.5" />Écrire au client</p>
                <FormulairePreparerRappel action={actionPreparerRappel.bind(null, r.id)} modeles={choixModeles}
                  propose={modeleDe(r)} />
              </div>
              <div>
                <p className="mb-1.5 flex items-center gap-1.5 text-[13px] font-semibold"><ShieldCheck aria-hidden="true" className="size-3.5" />Déjà fait autrement (appel, rendez-vous…) ?</p>
                <FormulaireTraiterRappel action={actionTraiterRappel.bind(null, r.id)} />
              </div>
            </div>
          )}
        </div>
      </li>
    );
  };

  return (
    <>
      <TitrePage titre="Rappels de renouvellement" actions={<BoutonCalcul action={actionLancerCalcul} />}>
        Les renouvellements à faire signer, du plus pressé au moins pressé. Règles détaillées et réglables dans{" "}
        <Link href="/regles" className="font-medium text-encre underline decoration-signal underline-offset-4">Règles</Link>.
        {derniere && (
          <span className="mt-1 block text-[13px] text-encre-45">
            Dernier calcul : {formaterHorodatage(derniere.debut)} ·{" "}
            {derniere.statut === "reussi" ? "réussi" : derniere.statut === "echec" ? <span className="font-semibold text-signal">en échec</span> : "en cours"}
          </span>
        )}
      </TitrePage>

      <CommentCaMarche heure={reglages.heureCalcul} delais={reglages.delaisRappels} auto={reglages.finContratAuto ? reglages.paliersFinContrat : null} />

      <nav aria-label="Vue" className="mb-6 inline-flex gap-1 rounded-xl bg-encre/[0.07] p-1">
        <Link href="/rappels" className={lienFiltre(!historique)} aria-current={!historique ? "page" : undefined}>
          <Inbox aria-hidden="true" className="size-4" />À traiter
          {!historique && <span className="rounded-full bg-signal px-2 text-xs text-white">{rappels.length}</span>}
        </Link>
        <Link href="/rappels?vue=historique" className={lienFiltre(historique)} aria-current={historique ? "page" : undefined}>
          <History aria-hidden="true" className="size-4" />Historique
        </Link>
      </nav>

      {rappels.length === 0 ? (
        <Vide>{historique ? "Aucun rappel pour l'instant." : "Aucun rappel à traiter. Tout est à jour."}</Vide>
      ) : (
        <div className="space-y-8">
          {groupes.map((g) => (
            <section key={g.cle} aria-label={g.titre || "Historique"}>
              {g.titre && (
                <h2 className="mb-4 flex items-center gap-3 text-xl font-bold tracking-tight">
                  <span className={`inline-flex size-10 items-center justify-center rounded-xl ${g.classe}`} aria-hidden="true"><g.icone className="size-5" /></span>
                  {g.titre}
                  <span className="rounded-full bg-surface px-2.5 py-0.5 text-sm text-encre-70 ring-1 ring-filet">{g.rappels.length}</span>
                </h2>
              )}
              <ul className="space-y-3">{g.rappels.map(carte)}</ul>
            </section>
          ))}
        </div>
      )}
    </>
  );
}
