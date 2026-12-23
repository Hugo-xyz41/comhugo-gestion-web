import type { Metadata } from "next";
import Link from "next/link";
import { BoutonCalcul, FormulaireReglagesDevis, FormulaireReglagesRappels } from "@/components/fiches/formulaire-rappels";
import { Activity, BellRing, CalendarCheck, Clock, FileText, Gauge, Mail, MailCheck, MailPlus, PenLine, Send, ShieldCheck, UserRound, Zap } from "lucide-react";
import { dateCourte } from "@/components/echeances";
import { Bandeau, Carte, TitrePage } from "@/components/page";
import { ajouterJours, aujourdhuiParis } from "@/lib/metier/dates";
import { CODE_MODELE_PROSPECTION, CODE_MODELE_RAPPEL, CODE_MODELE_RELANCE, CODE_MODELE_RELANCE_FIN, listerModeles, type Modele } from "@/lib/metier/emails";
import { nomPalier, TYPES_PRESTATION } from "@/lib/metier/libelles";
import { DUREES } from "@/lib/auth/sessions";
import { exigerSession } from "@/lib/auth/requete";
import { db } from "@/lib/db";
import { historiqueReglages } from "@/lib/metier/historique";
import { ARRETS, RATTRAPAGES } from "@/lib/metier/libelles";
import { tauxSaisie } from "@/lib/metier/montants";
import { dernieresExecutions } from "@/lib/metier/rappels";
import { lireReglages } from "@/lib/metier/reglages";
import { formaterHorodatage } from "@/lib/metier/validation";
import { actionLancerCalcul } from "../rappels/actions";
import { actionCoordonnees, actionReglagesDevis, actionReglagesFinContrat, actionReglagesRappels } from "./actions";
import { FormulaireCoordonnees } from "@/components/fiches/formulaire-coordonnees";
import { lireCoordonnees } from "@/lib/metier/entreprise";
import { actionReglagesProspection } from "../prospection/actions";
import { actionReglagesTechnique } from "../sites/actions";
import { FormulaireReglagesTechnique } from "@/components/fiches/formulaire-technique";
import { JOURS_ALERTE_PHP, JOURS_ALERTE_SSL } from "@/lib/technique/alertes";
import { FormulaireReglagesProspection } from "@/components/fiches/formulaire-prospection";
import { FormulaireReglagesSeo } from "@/components/fiches/formulaire-seo";
import { actionReglagesSeo } from "../seo/actions";
import { CAMPAGNES_SEO } from "@/lib/metier/reglages";
import { LIMITE_PAGES } from "@/lib/metier/seo";
import { FormulaireFinContrat, FormulaireReglagesRapport, FormulaireReglagesSurveillance } from "@/components/fiches/formulaire-rapport";
import { envoisFaits, prochainsEnvois } from "@/lib/metier/relances-auto";
import { STATUTS_EMAIL } from "@/lib/metier/libelles";
import { actionReglagesRapport } from "../rapports/actions";
import { actionReglagesSurveillance } from "../surveillance/actions";
import { lireReglagesSmtp } from "@/lib/metier/emails";

export const metadata: Metadata = { title: "Règles — COM'HUGO GESTION WEB" };

/** Une rubrique de règles fixes : intitulé et liste de règles. */
function Regles({ titre, regles }: { titre: string; regles: React.ReactNode[] }) {
  return (
    <div>
      <h3 className="mb-2 text-[15px] font-semibold">{titre}</h3>
      <ul className="space-y-1.5 text-sm leading-relaxed text-encre-70">
        {regles.map((r, i) => (
          <li key={i} className="flex gap-2">
            <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-signal" aria-hidden="true" />
            <span>{r}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

const fort = (t: string) => <strong className="font-semibold text-encre">{t}</strong>;

/** Frise d'exemple : quand les rappels apparaissent, avec les réglages actuels. */
function FriseExemple({ delais, delaiDevis }: { delais: number[]; delaiDevis: number }) {
  const auj = aujourdhuiParis();
  const annee = Number(auj.slice(0, 4)) + (auj.slice(5) > "03-31" ? 1 : 0);
  const echeance = `${annee}-03-31`;
  const limite = ajouterJours(echeance, -delaiDevis);
  const points = [
    ...[...delais].sort((a, b) => b - a).map((d) => ({ icone: BellRing, titre: `Rappel J-${d}`, date: ajouterJours(limite, -d), classe: "bg-encre text-white" })),
    { icone: PenLine, titre: "Date limite de signature", date: limite, classe: "bg-signal text-white" },
    { icone: CalendarCheck, titre: "Échéance", date: echeance, classe: "bg-heberge text-white" },
  ];
  return (
    <div className="rounded-xl bg-fond p-4">
      <p className="mb-3 text-[13px] font-semibold text-encre-70">
        Exemple avec vos réglages actuels, pour une prestation dont l&apos;échéance tombe le {dateCourte(echeance)} :
      </p>
      <ol className="flex flex-wrap items-stretch gap-2">
        {points.map((p, i) => (
          <li key={p.titre} className="flex items-center gap-2">
            {i > 0 && <span className="text-encre-45" aria-hidden="true">→</span>}
            <span className="flex items-center gap-2 rounded-lg bg-surface px-3 py-2 ring-1 ring-filet">
              <span className={`inline-flex size-7 items-center justify-center rounded-md ${p.classe}`} aria-hidden="true"><p.icone className="size-3.5" /></span>
              <span className="leading-tight">
                <span className="block text-[12px] text-encre-70">{p.titre}</span>
                <strong className="text-sm">{dateCourte(p.date)}</strong>
              </span>
            </span>
          </li>
        ))}
      </ol>
      <p className="mt-3 text-[13px] leading-relaxed text-encre-70">
        À chaque rappel, la prestation apparaît dans <Link href="/rappels" className="font-medium text-encre underline decoration-signal underline-offset-4">Rappels</Link> :
        {" "}{fort("c'est une alerte pour vous, pas un e-mail au client")}. L&apos;e-mail au client n&apos;existe qu&apos;une fois que vous l&apos;avez préparé, et ne part que quand vous l&apos;envoyez.
      </p>
    </div>
  );
}

/** Tableau des e-mails que l'application sait écrire : quand ils sont proposés, à qui, qui les déclenche. */
function TableauEmails({ modeles, relances }: { modeles: Modele[]; relances: number[] }) {
  const lienModele = (code: string) => {
    const m = modeles.find((x) => x.code === code);
    return m ? <Link href={`/emails/modeles/${m.id}`} className="font-medium text-encre underline decoration-filet underline-offset-4 hover:decoration-signal">{m.nom}</Link> : "—";
  };
  const relies = modeles.filter((m) => m.typePrestation);
  const lignes = [
    {
      icone: BellRing,
      quoi: "Rappel de renouvellement",
      quand: "Quand un rappel apparaît (voir la frise) et que vous cliquez « Préparer l'e-mail ».",
      qui: "Le contact principal du client",
      modele: (
        <>
          {relies.length > 0 && (
            <ul className="mb-1 space-y-0.5">
              {relies.map((m) => (
                <li key={m.id}>
                  {TYPES_PRESTATION[m.typePrestation!]} :{" "}
                  <Link href={`/emails/modeles/${m.id}`} className="font-medium text-encre underline decoration-filet underline-offset-4 hover:decoration-signal">{m.nom}</Link>
                </li>
              ))}
            </ul>
          )}
          <span>{relies.length > 0 ? "Autres prestations : " : ""}{lienModele(CODE_MODELE_RAPPEL)}</span>
        </>
      ),
    },
    {
      icone: Zap,
      quoi: "Fin de contrat (automatique)",
      quand: "Tout seul, chaque matin, aux paliers réglés (J-90… J-7 avant la fin du contrat), seulement si vous l'avez activé.",
      qui: "Le contact principal du client, vous en copie",
      modele: "Le modèle HTML relié au type de prestation",
    },
    {
      icone: MailPlus,
      quoi: "Relance « avez-vous reçu mon e-mail ? »",
      quand: "Proposée sur les rappels quand l'envoi automatique est actif ; envoyée par vous.",
      qui: "Le contact principal du client",
      modele: lienModele(CODE_MODELE_RELANCE_FIN),
    },
    {
      icone: UserRound,
      quoi: "Prospection — premier contact",
      quand: "Quand vous cliquez « Écrire un e-mail » sur une fiche prospect.",
      qui: "Le prospect (jamais s'il est sur la liste d'opposition)",
      modele: lienModele(CODE_MODELE_PROSPECTION),
    },
    {
      icone: Send,
      quoi: "Relance de prospection",
      quand: `Signalée à J+${relances.join(", J+")} après le premier contact, tant que le prospect n'a pas répondu ; préparée quand vous cliquez « Préparer la relance ».`,
      qui: "Le prospect",
      modele: lienModele(CODE_MODELE_RELANCE),
    },
    { icone: Mail, quoi: "E-mail libre", quand: "Quand vous en écrivez un (page E-mails ou fiche client).", qui: "L'adresse que vous choisissez", modele: "Aucun : texte libre" },
    { icone: MailCheck, quoi: "Renvoi", quand: "Quand vous cliquez « Renvoyer… » sur un e-mail déjà parti.", qui: "Même adresse ou une autre, au choix", modele: "Copie identique de l'original" },
    { icone: ShieldCheck, quoi: "Essai de configuration", quand: "Quand vous cliquez « Envoyer un essai » dans les réglages e-mail.", qui: "Vous uniquement", modele: "Message d'essai" },
  ];
  return (
    <div className="overflow-x-auto rounded-xl ring-1 ring-filet">
      <table className="w-full min-w-[44rem] text-left text-sm">
        <thead className="bg-encre text-white">
          <tr>
            <th scope="col" className="px-4 py-2.5 font-semibold">E-mail</th>
            <th scope="col" className="px-4 py-2.5 font-semibold">Quand il est préparé</th>
            <th scope="col" className="px-4 py-2.5 font-semibold">Destinataire</th>
            <th scope="col" className="px-4 py-2.5 font-semibold">Modèle utilisé</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-filet">
          {lignes.map((l, i) => (
            <tr key={l.quoi} className={i % 2 ? "bg-fond/60" : "bg-surface"}>
              <th scope="row" className="px-4 py-3 align-top font-semibold">
                <span className="flex items-center gap-2"><l.icone aria-hidden="true" className="size-4 shrink-0 text-signal" />{l.quoi}</span>
              </th>
              <td className="px-4 py-3 align-top text-encre-70">{l.quand}</td>
              <td className="px-4 py-3 align-top text-encre-70">{l.qui}</td>
              <td className="px-4 py-3 align-top text-encre-70">{l.modele}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Raccourcis vers chaque règle (barre collante en haut de la page). */
const SOMMAIRE: [string, string][] = [
  ["emails", "E-mails"], ["fin-contrat", "Fin de contrat"], ["rappels", "Rappels"], ["devis", "Devis"], ["calcul", "Calcul du matin"],
  ["prospection", "Prospection"], ["fiches-techniques", "Fiches techniques"], ["rapport", "Rapport"], ["surveillance", "Surveillance"],
  ["coordonnees", "Coordonnées"], ["seo", "SEO"], ["fixes", "Règles fixes"],
];

export default async function PageRegles() {
  await exigerSession();
  const [r, executions, modifications, modeles, coordonnees, smtp, prevus, faits] = await Promise.all([
    lireReglages(db()),
    dernieresExecutions(db(), 5),
    historiqueReglages(db()),
    listerModeles(db()),
    lireCoordonnees(db()),
    lireReglagesSmtp(db()),
    prochainsEnvois(db(), 30),
    envoisFaits(db()),
  ]);
  const adresseRapport = smtp ? (smtp.copieCachee ?? smtp.emailExpediteur) : null;
  const delais = r.delaisRappels.map((d) => `J-${d}`).join(", ");
  return (
    <div className="space-y-8">
      <TitrePage titre="Règles de l'application">
        Le récapitulatif de toutes les règles appliquées. Les règles de la première partie sont réglables ici ; les autres sont fixes
        (elles protègent vos données ou évitent les erreurs) et ne changent que sur votre demande, dans une nouvelle version.
      </TitrePage>

      <Bandeau ton="sombre" className="-mt-8 sm:-mt-10">
        <p className="mb-4 text-sm font-bold uppercase tracking-[0.18em] text-white/70">En un coup d&apos;œil</p>
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-6">
          {[
            { ancre: "fin-contrat", icone: Zap, titre: "E-mails automatiques", valeur: r.finContratAuto ? "Activés" : "Désactivés", alerte: false, vif: r.finContratAuto },
            { ancre: "rappels", icone: BellRing, titre: "Rappels", valeur: delais, alerte: false, vif: false },
            { ancre: "calcul", icone: Clock, titre: "Calcul du matin", valeur: `dès ${r.heureCalcul} h`, alerte: executions[0]?.statut === "echec", vif: false },
            { ancre: "rapport", icone: FileText, titre: "Rapport quotidien", valeur: `${r.heureRapport} h · e-mail ${r.emailRapport ? "oui" : "non"}`, alerte: false, vif: false },
            { ancre: "surveillance", icone: Activity, titre: "Alertes de surveillance", valeur: r.alertesSurveillance ? "Activées" : "Désactivées", alerte: !r.alertesSurveillance, vif: false },
            { ancre: "seo", icone: Gauge, titre: "Campagne SEO", valeur: CAMPAGNES_SEO[r.campagneSeo], alerte: false, vif: false },
          ].map((t) => (
            <li key={t.ancre}>
              <a href={`#${t.ancre}`}
                className={`flex h-full items-start gap-3 rounded-2xl p-4 ring-1 transition hover:-translate-y-0.5 ${t.alerte ? "bg-signal ring-signal" : t.vif ? "bg-heberge ring-heberge" : "bg-white/[0.07] ring-white/15 hover:bg-white/10"}`}>
                <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-xl bg-white text-encre" aria-hidden="true"><t.icone className="size-5" /></span>
                <span className="min-w-0">
                  <span className="block text-[13px] font-semibold text-white/80">{t.titre}</span>
                  <span className="block text-[15px] font-bold leading-snug">{t.valeur}</span>
                </span>
              </a>
            </li>
          ))}
        </ul>
      </Bandeau>

      <nav aria-label="Aller à une règle"
        className="sticky top-2 z-20 flex flex-wrap items-center gap-1.5 rounded-2xl border border-filet bg-surface/95 p-2 shadow-[0_2px_8px_rgb(17_0_32/0.08)] backdrop-blur">
        {SOMMAIRE.map(([ancre, libelle]) => (
          <a key={ancre} href={`#${ancre}`} className="inline-flex h-9 items-center rounded-xl px-3 text-sm font-semibold text-encre-70 transition hover:bg-fond hover:text-encre">{libelle}</a>
        ))}
      </nav>

      <Carte titre="E-mails : qui envoie quoi, et quand" id="emails" icone={Mail}>
        <div className="mb-5 flex gap-4 rounded-xl bg-encre p-4 text-white sm:p-5">
          <span className="inline-flex size-12 shrink-0 items-center justify-center rounded-xl bg-signal" aria-hidden="true"><ShieldCheck className="size-6" /></span>
          <div>
            <p className="text-lg font-semibold">{r.finContratAuto ? "Un seul e-mail part tout seul : la fin de contrat." : "Aucun e-mail ne part tout seul."}</p>
            <p className="text-sm leading-relaxed text-white/80">
              {r.finContratAuto
                ? `Vous avez activé l'envoi automatique des e-mails de fin de contrat (J-${r.paliersFinContrat.join(", J-")}), avec vous en copie. `
                : ""}
              Tous les autres e-mails aux clients ne partent qu&apos;après vos deux clics : « Envoyer » puis « Oui, envoyer maintenant ».
              Le résumé du rapport quotidien et les alertes de surveillance des sites vous sont envoyés, à votre propre adresse (désactivables ci-dessous).
            </p>
          </div>
        </div>
        <div className="space-y-5">
          <FriseExemple delais={r.delaisRappels} delaiDevis={r.delaiDevisJours} />
          <TableauEmails modeles={modeles} relances={r.relancesProspection} />
          <ul className="grid gap-2 text-sm text-encre-70 sm:grid-cols-2">
            <li className="flex gap-2"><MailCheck aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-heberge" />Chaque e-mail envoyé vous arrive en {fort("copie cachée")} et reste dans la page E-mails et la fiche client.</li>
            <li className="flex gap-2"><ShieldCheck aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-heberge" />La préproduction n&apos;écrit qu&apos;à votre adresse de test ; le développement n&apos;envoie rien.</li>
          </ul>
        </div>
      </Carte>

      <Carte titre="E-mails de fin de contrat automatiques — réglables" id="fin-contrat" icone={Zap}>
        <div className={`mb-5 rounded-lg px-4 py-3 text-sm leading-relaxed ${r.finContratAuto ? "bg-heberge-fond text-encre" : "bg-fond text-encre-70"}`}>
          Aujourd&apos;hui : envoi automatique {fort(r.finContratAuto ? "ACTIVÉ" : "désactivé")} · paliers {fort(r.paliersFinContrat.map((p) => `J-${p}`).join(", "))} avant
          la fin du contrat. Chaque matin (à partir de {r.heureCalcul} h), le {fort("modèle HTML relié au type de prestation")} (fin de maintenance) part au
          contact principal du client, {fort("avec vous en copie")}, et le nombre de jours (« Expiration dans X jours ») se met à la bonne date. Arrêt dès que le devis est
          signé ({ARRETS[r.arret].toLowerCase()}), si la prestation est arrêtée ou archivée. Un même palier ne part jamais deux fois.
          {r.expireeAuto && <>Et {fort("30 jours après la fin")} d&apos;un contrat de maintenance non renouvelé, l&apos;e-mail HTML {fort("« maintenance expirée »")} part une fois (J+30). </>}
          Les rappels vous proposent ensuite une {fort("relance en texte simple")} (« avez-vous bien reçu mon e-mail ? souhaitez-vous un devis ? »), envoyée par vous.
        </div>
        <FormulaireFinContrat action={actionReglagesFinContrat}
          initial={{ actif: r.finContratAuto ? "oui" : "non", paliers: r.paliersFinContrat.join(", "), expiree: r.expireeAuto ? "oui" : "non" }} />
        <div className="mt-6 grid gap-5 lg:grid-cols-2">
          <div>
            <h3 className="mb-2 flex items-center gap-2 text-[15px] font-semibold"><CalendarCheck aria-hidden="true" className="size-4 text-signal" />
              Prochains envois (30 jours){!r.finContratAuto && <span className="font-normal text-encre-45"> — si vous activez</span>}</h3>
            {prevus.length === 0 ? <p className="text-sm text-encre-70">Aucun envoi prévu dans les 30 prochains jours.</p> : (
              <ul className="divide-y divide-filet rounded-xl ring-1 ring-filet">
                {prevus.slice(0, 15).map((e) => (
                  <li key={`${e.periodeId}:${e.palier}`} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2 text-sm">
                    <strong className="w-24 shrink-0">{dateCourte(e.date)}</strong>
                    <span className="rounded bg-encre px-1.5 py-0.5 text-[11px] font-bold text-white">{nomPalier(e.palier)}</span>
                    <Link href={`/sites/${e.siteId}#maintenance`} className="font-medium underline decoration-filet underline-offset-4 hover:decoration-signal">{e.siteNom}</Link>
                    <span className="text-encre-70">{e.clientNom}</span>
                    {e.sansModele && <span className="text-[12px] text-encre-45">(pas de modèle HTML pour ce type : rien ne part)</span>}
                  </li>
                ))}
              </ul>
            )}
          </div>
          <div>
            <h3 className="mb-2 flex items-center gap-2 text-[15px] font-semibold"><MailCheck aria-hidden="true" className="size-4 text-heberge" />Derniers envois automatiques
              <Link href="/emails/automatiques" className="ml-auto text-sm font-semibold underline decoration-signal underline-offset-4">Tout voir, site par site</Link></h3>
            {faits.length === 0 ? <p className="text-sm text-encre-70">Aucun pour l&apos;instant.</p> : (
              <ul className="divide-y divide-filet rounded-xl ring-1 ring-filet">
                {faits.slice(0, 10).map((e) => (
                  <li key={e.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2 text-sm">
                    <strong className="shrink-0">{formaterHorodatage(e.date)}</strong>
                    {e.palier !== null && <span className="rounded bg-encre px-1.5 py-0.5 text-[11px] font-bold text-white">{nomPalier(e.palier)}</span>}
                    <Link href={`/emails/${e.id}`} className="font-medium underline decoration-filet underline-offset-4 hover:decoration-signal">{e.clientNom ?? e.destinataire}</Link>
                    <span className={e.statut === "envoye" ? "text-heberge" : "font-semibold text-signal"}>{STATUTS_EMAIL[e.statut as keyof typeof STATUTS_EMAIL]}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </Carte>

      <div className="grid items-start gap-8 xl:grid-cols-2">
      <Carte titre="Rappels de renouvellement — réglables" id="rappels">
        <div className="mb-5 rounded-lg bg-fond px-4 py-3 text-sm leading-relaxed text-encre-70">
          Aujourd&apos;hui : rappels à {fort(delais)} avant la date limite de signature du devis · calcul chaque jour à partir de{" "}
          {fort(`${r.heureCalcul} h`)} · rattrapage : {fort(RATTRAPAGES[r.rattrapage].toLowerCase())} · arrêt :{" "}
          {fort(ARRETS[r.arret].toLowerCase())}.
        </div>
        <FormulaireReglagesRappels
          action={actionReglagesRappels}
          initial={{ delais: r.delaisRappels.join(", "), heure: String(r.heureCalcul), rattrapage: r.rattrapage, arret: r.arret }}
        />
      </Carte>

      <Carte titre="Devis et tarifs — valeurs proposées, réglables" id="devis">
        <p className="mb-5 text-sm leading-relaxed text-encre-70">
          Ces valeurs sont seulement proposées quand vous créez ou renouvelez une prestation : vous pouvez toujours les changer au cas par cas.
          Les modifier ne touche aucune prestation existante.
        </p>
        <FormulaireReglagesDevis action={actionReglagesDevis} initial={{ delai_devis: String(r.delaiDevisJours), tva: tauxSaisie(r.tvaDefaut) }} />
      </Carte>
      </div>

      <div className="grid items-start gap-8 xl:grid-cols-2">
      <Carte
        titre="Calcul du matin"
        id="calcul"
        actions={<BoutonCalcul action={actionLancerCalcul} />}
      >
        <p className="mb-4 text-sm leading-relaxed text-encre-70">
          Le serveur vérifie toutes les 15 minutes s&apos;il est l&apos;heure ; le calcul a lieu une seule fois par jour, même si votre Mac est éteint.
          S&apos;il a été manqué (serveur indisponible), il est fait au passage suivant.
        </p>
        {executions.length === 0 ? (
          <p className="text-sm text-encre-45">Aucun calcul pour l&apos;instant.</p>
        ) : (
          <ul className="divide-y divide-filet text-sm">
            {executions.map((e) => {
              const d = e.details ?? {};
              return (
                <li key={e.id} className="flex flex-wrap justify-between gap-2 py-2">
                  <span>
                    {formaterHorodatage(e.debut)} · {e.declenchement === "planifie" ? "automatique" : "manuel"}
                  </span>
                  <span className={e.statut === "echec" ? "font-semibold text-signal" : "text-encre-70"}>
                    {e.statut === "reussi"
                      ? `${Number(d.crees ?? 0)} nouveau(x) rappel(s) · ${Number(d.periodes ?? 0)} période(s) examinée(s)`
                      : e.statut === "echec"
                        ? "Échec — prévenez Claude"
                        : "En cours"}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </Carte>

      {modifications.length > 0 && (
        <Carte titre="Dernières modifications des règles" id="historique">
          <ol className="space-y-2 text-sm">
            {modifications.map((m) => (
              <li key={m.id} className="grid gap-x-4 sm:grid-cols-[11rem_1fr]">
                <span className="text-encre-45">{formaterHorodatage(m.quand)}</span>
                <span>{m.texte}</span>
              </li>
            ))}
          </ol>
        </Carte>
      )}

      </div>

      <div className="grid items-start gap-8 xl:grid-cols-2">
      <Carte titre="Relances de prospection — réglables" id="prospection">
        <div className="mb-5 rounded-lg bg-fond px-4 py-3 text-sm leading-relaxed text-encre-70">
          Aujourd&apos;hui : relances proposées à {fort(r.relancesProspection.map((d) => `J+${d}`).join(", "))} après le premier contact, tant que le
          prospect n&apos;a pas répondu. Elles sont seulement proposées : vous les préparez et les envoyez.
        </div>
        <FormulaireReglagesProspection action={actionReglagesProspection} initial={r.relancesProspection.join(", ")} />
      </Carte>

      <Carte titre="Fiches techniques — réglable" id="fiches-techniques">
        <div className="mb-5 rounded-lg bg-fond px-4 py-3 text-sm leading-relaxed text-encre-70">
          Aujourd&apos;hui : une fiche technique non vérifiée depuis {fort(`${r.reverificationTechnique} jours`)} (ou une sauvegarde vérifiée il y a plus
          longtemps) apparaît dans les interventions techniques.
        </div>
        <FormulaireReglagesTechnique action={actionReglagesTechnique} initial={String(r.reverificationTechnique)} />
      </Carte>

      </div>

      <div className="grid items-start gap-8 xl:grid-cols-2">
      <Carte titre="Rapport quotidien — réglable" id="rapport">
        <div className="mb-5 rounded-lg bg-fond px-4 py-3 text-sm leading-relaxed text-encre-70">
          Aujourd&apos;hui : rapport calculé chaque jour à partir de {fort(`${r.heureRapport} h`)} (heure de Paris), résumé par e-mail{" "}
          {fort(r.emailRapport ? `envoyé à ${r.destinataireRapport || adresseRapport || "votre adresse"}` : "désactivé")}. Le rapport ne contacte jamais un client ;
          il reste consultable dans la rubrique Rapports.
        </div>
        <FormulaireReglagesRapport action={actionReglagesRapport} adresseParDefaut={adresseRapport}
          initial={{ heure: String(r.heureRapport), email: r.emailRapport ? "oui" : "non", destinataire: r.destinataireRapport }} />
      </Carte>

      <Carte titre="Surveillance des sites — réglable" id="surveillance">
        <div className="mb-5 rounded-lg bg-fond px-4 py-3 text-sm leading-relaxed text-encre-70">
          Aujourd&apos;hui : disponibilité vérifiée toutes les 30 minutes (15 si le site ne répond pas), analyse des signes de piratage chaque nuit ; alerte par e-mail{" "}
          {fort(r.alertesSurveillance ? `envoyée à ${r.destinataireRapport || adresseRapport || "votre adresse"}` : "désactivée")}. Un incident s&apos;ouvre après quatre
          vérifications en échec de suite, soit environ 45 minutes (une lenteur ou une coupure passagère ne déclenche rien). Jamais aucun message à un client.
        </div>
        <FormulaireReglagesSurveillance action={actionReglagesSurveillance} initial={r.alertesSurveillance ? "oui" : "non"} />
      </Carte>

      </div>

      <div className="grid items-start gap-8 xl:grid-cols-2">
      <Carte titre="Vos coordonnées — réglables" id="coordonnees">
        <p className="mb-5 rounded-lg bg-fond px-4 py-3 text-sm leading-relaxed text-encre-70">
          Reprises avec votre logo dans les rapports PDF. Les champs laissés vides n&apos;apparaissent pas.
        </p>
        <FormulaireCoordonnees action={actionCoordonnees} initial={{ ...coordonnees }} />
      </Carte>

      <Carte titre="Audits SEO — réglable" id="seo">
        <div className="mb-5 rounded-lg bg-fond px-4 py-3 text-sm leading-relaxed text-encre-70">
          Aujourd&apos;hui : campagne automatique {fort(CAMPAGNES_SEO[r.campagneSeo].toLowerCase())}. Elle ajoute tous les sites actifs à la file d&apos;audits
          au premier passage de la tâche planifiée de la période ; les audits se font ensuite un par un, en arrière-plan.
        </div>
        <FormulaireReglagesSeo action={actionReglagesSeo} initial={r.campagneSeo}
          options={Object.entries(CAMPAGNES_SEO).map(([valeur, libelle]) => ({ valeur, libelle }))} />
      </Carte>

      </div>

      <Carte titre="Règles fixes" id="fixes">
        <div className="grid gap-7 md:grid-cols-2">
          <Regles
            titre="Rappels"
            regles={[
              <>Les rappels partent de la {fort("date limite de signature du devis")}, pas de l&apos;échéance technique.</>,
              <>Un seul rappel en attente par prestation : un rappel plus récent {fort("remplace")} le précédent non traité.</>,
              <>{fort("Jamais de doublon")} : un même rappel (prestation, date limite, délai) ne peut exister qu&apos;une fois, contrôle fait par la base elle-même.</>,
              <>Un rappel marqué « traité » ou « ignoré » n&apos;est jamais recréé ; il reste dans l&apos;historique.</>,
              <>Date limite modifiée : les rappels en attente de l&apos;ancienne date deviennent obsolètes et les nouveaux sont calculés aussitôt.</>,
              <>Plus de rappel une fois la date limite passée : la prestation apparaît alors en alerte « Date limite de signature dépassée ».</>,
            ]}
          />
          <Regles
            titre="Réseaux WordPress multisite"
            regles={[
              <>{fort("Un seul contrat de maintenance")}, sur le site principal : échéance, rappels, e-mails de fin de contrat et prix ne sont comptés qu&apos;une fois pour tout le réseau.</>,
              <>Une mise à jour notée sur un site vaut pour {fort("tous les sites du réseau")} ; un seul e-mail part au client.</>,
              <>Sécurité (Mozilla Observatory), audit SEO, Search Console, certificat SSL et surveillance restent {fort("propres à chaque site")}.</>,
              <>Si plusieurs sites du réseau tombent en même temps, vous recevez {fort("une seule alerte")} qui les liste.</>,
            ]}
          />
          <Regles
            titre="E-mails aux clients"
            regles={[
              <>{fort("Aucun e-mail n'est envoyé à un client sans votre validation explicite")}, message par message, {fort("sauf les e-mails de fin de contrat")} si vous avez activé leur envoi automatique (réglable ci-dessus, désactivé au départ).</>,
              <>Un e-mail ne part qu&apos;après « Envoyer » puis {fort("« Oui, envoyer maintenant »")} ; la seule tâche planifiée qui écrit à un client est l&apos;envoi automatique de fin de contrat, une fois par palier au plus, vous en copie.</>,
              <>Seules exceptions automatiques, toujours à votre propre adresse : le {fort("résumé du rapport quotidien")} (une fois par jour au plus) et les {fort("alertes de surveillance")} (une par incident).</>,
              <>« Préparer l&apos;e-mail » d&apos;un rappel crée seulement un {fort("brouillon")}, modifiable ; le rappel passe « traité » une fois l&apos;e-mail parti.</>,
              <>« Renvoyer » envoie une {fort("copie identique")}, à la même adresse ou à une autre, après confirmation ; le renvoi est relié à l&apos;original.</>,
              <>Chaque envoi vous est adressé en {fort("copie cachée")} ; tous les e-mails restent dans l&apos;historique (page E-mails et fiche client).</>,
              <>Envoi incertain (pas de réponse du serveur) : statut « à vérifier », {fort("jamais de nouvelle tentative automatique")}.</>,
              <>La préproduction n&apos;écrit qu&apos;à votre adresse de test, le développement jamais : aucun client ne peut recevoir un essai.</>,
              <>Mot de passe de la messagerie {fort("chiffré")}, jamais réaffiché ni écrit dans les journaux.</>,
            ]}
          />
          <Regles
            titre="Prospection et RGPD"
            regles={[
              <>Chaque prospect porte sa {fort("provenance")}, sa {fort("date de collecte")} et sa {fort("base légale")} (obligatoires).</>,
              <>Chaque e-mail de prospection contient d&apos;office la phrase « répondez STOP » ; elle ne peut pas être retirée.</>,
              <>« Il refuse d&apos;être contacté » inscrit l&apos;adresse (ou tout le domaine) sur la {fort("liste d'opposition")}, vérifiée avant {fort("chaque")} envoi.</>,
              <>Relances seulement si le prospect n&apos;a pas répondu (statut « contacté ») ; elles s&apos;arrêtent dès qu&apos;il répond, refuse ou devient client.</>,
              <>Sans contact depuis {fort("3 ans")} : le prospect vous est signalé ; rien n&apos;est supprimé sans vous.</>,
              <>Suppression définitive possible à tout moment (fiche, e-mails, historique) ; l&apos;opposition reste sur la liste.</>,
              <>Doublons refusés : même entreprise, e-mail ou site qu&apos;un prospect ou un client existant.</>,
            ]}
          />
          <Regles
            titre="Échéances et renouvellements"
            regles={[
              <>Échéance proposée : un an après le début, moins un jour (début le 1er mars 2026 → échéance le 28 février 2027).</>,
              <>Le calendrier et les compteurs se basent sur l&apos;{fort("échéance technique")}.</>,
              <>« Échéance dépassée » : échéance passée sans devis signé, renouvellement confirmé ni résiliation.</>,
              <>Renouveler crée la période suivante (lendemain de l&apos;échéance) au prix du client ; la précédente passe à « Renouvellement confirmé ».</>,
              <>Toutes les dates sont calculées à l&apos;heure de Paris, changements d&apos;heure compris.</>,
            ]}
          />
          <Regles
            titre="Tarifs et devis"
            regles={[
              <>Le tarif d&apos;une formule n&apos;est qu&apos;une {fort("proposition")} : chaque prestation garde son propre prix (remises), écart affiché sur la fiche.</>,
              <>Modifier le catalogue des formules ne change aucune prestation existante.</>,
              <>TTC = HT + TVA, arrondie au centime.</>,
              <>Devis : numéro unique ; pièce jointe en PDF uniquement, 10 Mo maximum.</>,
              <>Un devis envoyé fait passer l&apos;étape à « Devis envoyé », un devis signé à « Devis signé » ; jamais de retour en arrière automatique.</>,
            ]}
          />
          <Regles
            titre="Fiches techniques"
            regles={[
              <>{fort("Aucun mot de passe")} dans l&apos;application : seulement l&apos;emplacement dans votre gestionnaire de mots de passe.</>,
              <>Contrôle automatique chaque nuit : WordPress et extensions gratuites comparés à {fort("wordpress.org")}, fin de support de PHP, certificat SSL relevé sur le site.</>,
              <>Urgent : certificat expiré ou invalide, PHP plus maintenu, extension retirée de l&apos;annuaire (souvent pour une faille).</>,
              <>À prévoir : certificat qui expire dans {JOURS_ALERTE_SSL} jours, PHP en fin de support dans {JOURS_ALERTE_PHP} jours, WordPress ou extensions en retard, fiche à revérifier.</>,
              <>Les extensions payantes (hors annuaire) ne sont pas contrôlées : vérifiez-les à la main.</>,
              <>Alertes internes uniquement : {fort("aucun e-mail")} n&apos;est envoyé, ni à vous ni aux clients.</>,
            ]}
          />
          <Regles
            titre="Audits SEO"
            regles={[
              <>Jusqu&apos;à {fort(`${LIMITE_PAGES} pages`)} lues par site : l&apos;accueil, les pages liées, puis celles du sitemap.</>,
              <>{fort("Une requête par seconde")} au plus (davantage si le site le demande dans robots.txt) ; un seul audit à la fois.</>,
              <>Le fichier {fort("robots.txt est respecté")} : une page interdite n&apos;est jamais lue. Aucune protection n&apos;est contournée.</>,
              <>Ce qui n&apos;a pas pu être contrôlé est noté {fort("« non vérifié »")} et n&apos;entre pas dans les notes : aucun résultat n&apos;est supposé.</>,
              <>Notes sur 100 : correct = 1 point, à améliorer = ½, critique = 0, pondérés selon l&apos;importance ; note globale = technique 40 %, éditorial 35 %, performance 25 %.</>,
              <>Performance mesurée par {fort("Google PageSpeed Insights")} (page d&apos;accueil, mobile) si la clé est enregistrée ; la clé est chiffrée.</>,
              <>Historique conservé : chaque audit garde ses notes, ses constats et ses pages, pour comparer dans le temps.</>,
              <>Le rapport PDF est un document de travail pour vous ; {fort("aucun e-mail")} n&apos;est envoyé par les audits.</>,
            ]}
          />
          <Regles
            titre="Doublons"
            regles={[
              <>Deux clients actifs ne peuvent pas porter le même nom.</>,
              <>Une adresse de site ne peut avoir qu&apos;une fiche.</>,
              <>Un site ne peut pas avoir deux prestations actives du même type et du même intitulé.</>,
            ]}
          />
          <Regles
            titre="Sécurité et sauvegardes"
            regles={[
              <>Connexion avec {fort("double authentification")} ; session fermée après {DUREES.inactiviteMinutes / 60} h d&apos;inactivité.</>,
              <>Aucun mot de passe stocké en clair.</>,
              <>Sauvegarde complète chaque nuit à 3 h 15, conservée 30 jours, et avant chaque mise en production.</>,
              <>
                Une nouvelle version n&apos;est mise en production que lorsque {fort("vous")} la publiez ; chaque modification est inscrite au journal
                (voir l&apos;historique des fiches et la page <Link href="/securite" className="underline">Sécurité</Link>).
              </>,
            ]}
          />
        </div>
      </Carte>
    </div>
  );
}
