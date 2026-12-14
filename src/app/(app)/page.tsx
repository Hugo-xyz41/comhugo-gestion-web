import Link from "next/link";
import { Activity, Archive, BadgeCheck, ShieldX, BellRing, CalendarClock, FileClock, FilePen, Globe, Layers, MailWarning, ScanSearch, Send, Server, ShieldAlert, Target, TriangleAlert, UserRoundSearch, Users, Wrench, FileWarning, Link2, type LucideIcon } from "lucide-react";
import { Picto } from "@/components/icones";
import { LienBouton, TitreSection } from "@/components/page";
import { etatCompte } from "@/lib/auth/compte";
import { exigerSession } from "@/lib/auth/requete";
import { db } from "@/lib/db";
import { compterFiches } from "@/lib/metier/clients";
import { compterRenouvellements } from "@/lib/metier/prestations";
import { compterRappelsATraiter } from "@/lib/metier/rappels";
import { compterEmails } from "@/lib/metier/emails";
import { compterProspection } from "@/lib/metier/prospects";
import { compterInterventions } from "@/lib/metier/technique";
import { compterSurveillance } from "@/lib/metier/surveillance";
import { compterAccueil, compterContrats } from "@/lib/metier/accueil";
import { listerPrestations } from "@/lib/metier/prestations";
import { filtrerElements, rapportEnDirect } from "@/lib/metier/rapport";
import { FiltresElements, ListeElements, lireFiltres, TitrePriorite } from "@/components/rapport";

function Chiffre({
  valeur,
  libelle,
  href,
  children,
  alerte = false,
  icone,
}: {
  valeur: number;
  libelle: string;
  href: string;
  children?: React.ReactNode;
  alerte?: boolean;
  icone: LucideIcon;
}) {
  const rouge = alerte && valeur > 0;
  return (
    <Link href={href} className={`group rounded-2xl border-2 bg-surface p-5 shadow-[0_1px_2px_rgb(17_0_32/0.06)] transition hover:-translate-y-0.5 hover:shadow-md ${rouge ? "border-signal bg-signal/[0.04]" : "border-transparent hover:border-encre/20"}`}>
      <div className="flex items-start justify-between gap-3">
        <p className={`text-3xl font-semibold tracking-tight ${rouge ? "text-signal" : ""}`}>{valeur}</p>
        <span className={`inline-flex size-9 items-center justify-center rounded-xl ${rouge ? "bg-signal text-white" : "bg-fond text-encre"}`} aria-hidden="true">
          <Picto icone={icone} className="size-[18px]" />
        </span>
      </div>
      <p className="mt-1 text-sm text-encre-70">{libelle}</p>
      {children}
    </Link>
  );
}

/** Barre de répartition des sites par type (aux couleurs du code site). */
function Repartition({ vitrines, ecommerce, autres }: { vitrines: number; ecommerce: number; autres: number }) {
  const total = vitrines + ecommerce + autres;
  if (total === 0) return null;
  const parts = [
    { n: vitrines, classe: "bg-vitrine", libelle: "vitrine" },
    { n: ecommerce, classe: "bg-ecommerce", libelle: "e-commerce" },
    { n: autres, classe: "bg-encre/25", libelle: "autre" },
  ].filter((p) => p.n > 0);
  return (
    <div className="mt-3 space-y-1.5">
      <div className="flex h-2 overflow-hidden rounded-full bg-fond" aria-hidden="true">
        {parts.map((p) => (
          <span key={p.libelle} className={p.classe} style={{ width: `${(p.n / total) * 100}%` }} />
        ))}
      </div>
      <p className="text-[13px] text-encre-45">{parts.map((p) => `${p.n} ${p.libelle}`).join(" · ")}</p>
    </div>
  );
}

/** Nombre d'actions montrées sur l'accueil sans filtre (la suite est dans le rapport du jour). */
const APERCU = 8;

type Proprietes = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export default async function Accueil({ searchParams }: Proprietes) {
  const session = await exigerSession();
  const [compte, fiches, renouvellements, rappels, emails, prospection, technique, accueil, prestations, direct, parametres, surveillance] = await Promise.all([
    etatCompte(db(), session),
    compterFiches(db()),
    compterRenouvellements(db()),
    compterRappelsATraiter(db()),
    compterEmails(db()),
    compterProspection(db()),
    compterInterventions(db()),
    compterAccueil(db()),
    listerPrestations(db()),
    rapportEnDirect(db()),
    searchParams,
    compterSurveillance(db()),
  ]);
  const contrats = compterContrats(prestations);
  const filtres = lireFiltres(parametres);
  const filtre = Object.values(filtres).some(Boolean);
  const actions = filtrerElements(direct.elements, filtres);
  const urgentes = actions.filter((e) => e.priorite === "urgent");
  const aPrevoir = actions.filter((e) => e.priorite === "a_prevoir");
  const pluriel = (n: number) => (n > 1 ? "s" : "");
  return (
    <div className="space-y-10">
      <section className="flex flex-wrap items-end justify-between gap-6">
        <div>
          <span className="mb-6 block h-1 w-12 bg-signal" aria-hidden="true" />
          <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">Bonjour.</h1>
          <p className="mt-4 max-w-2xl text-lg leading-relaxed text-encre-70">
            {direct.chiffres.urgents > 0 ? (
              <>
                {direct.chiffres.urgents} action{pluriel(direct.chiffres.urgents)} urgente{pluriel(direct.chiffres.urgents)} et {direct.chiffres.aPrevoir} à prévoir aujourd&apos;hui.{" "}
                <Link href="#actions" className="font-semibold text-encre underline decoration-signal underline-offset-4">Voir les actions</Link>
              </>
            ) : direct.chiffres.aPrevoir > 0 ? (
              <>Rien d&apos;urgent aujourd&apos;hui ; {direct.chiffres.aPrevoir} action{pluriel(direct.chiffres.aPrevoir)} à prévoir.</>
            ) : (
              "Rien à traiter aujourd'hui."
            )}
          </p>
        </div>
        <LienBouton href="/clients/nouveau">Nouveau client</LienBouton>
      </section>

      <section id="actions" className="scroll-mt-6 space-y-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <TitreSection>Actions prioritaires</TitreSection>
          <Link href="/rapports" className="text-sm font-medium text-encre-70 underline decoration-filet underline-offset-4 hover:text-encre">
            Rapports quotidiens
          </Link>
        </div>
        <FiltresElements elements={direct.elements} valeurs={filtres} action="/" />
        {filtre && <p className="text-sm text-encre-70">{actions.length} action{pluriel(actions.length)} sur {direct.elements.length} correspondent aux filtres.</p>}
        <div className="grid gap-6 lg:grid-cols-2">
          <div>
            <TitrePriorite priorite="urgent" nombre={urgentes.length} />
            <ListeElements elements={filtre ? urgentes : urgentes.slice(0, APERCU)} groupes={false} vide={filtre ? "Aucune action urgente pour ces filtres." : "Aucune action urgente."} />
            {!filtre && urgentes.length > APERCU && <p className="mt-2 text-sm text-encre-70">… et {urgentes.length - APERCU} autre{pluriel(urgentes.length - APERCU)} : <Link href="/?priorite=urgent#actions" className="font-semibold text-encre underline decoration-signal underline-offset-4">tout afficher</Link></p>}
          </div>
          <div>
            <TitrePriorite priorite="a_prevoir" nombre={aPrevoir.length} />
            <ListeElements elements={filtre ? aPrevoir : aPrevoir.slice(0, APERCU)} groupes={false} vide={filtre ? "Aucune action à prévoir pour ces filtres." : "Aucune action à prévoir."} />
            {!filtre && aPrevoir.length > APERCU && <p className="mt-2 text-sm text-encre-70">… et {aPrevoir.length - APERCU} autre{pluriel(aPrevoir.length - APERCU)} : <Link href="/?priorite=a_prevoir#actions" className="font-semibold text-encre underline decoration-signal underline-offset-4">tout afficher</Link></p>}
          </div>
        </div>
      </section>

      <section className="grid gap-4 sm:grid-cols-3">
        <Chiffre valeur={fiches.actifs} libelle={`client${pluriel(fiches.actifs)} actif${pluriel(fiches.actifs)}`} icone={Users} href="/clients?statut=actif" />
        <Chiffre valeur={fiches.prospects} libelle={`prospect${pluriel(fiches.prospects)}`} icone={UserRoundSearch} href="/clients?statut=prospect" />
        <Chiffre valeur={fiches.sites} libelle={`site${pluriel(fiches.sites)} suivi${pluriel(fiches.sites)}`} icone={Globe} href="/sites">
          <Repartition vitrines={fiches.vitrines} ecommerce={fiches.ecommerce} autres={fiches.autres} />
        </Chiffre>
      </section>

      <section>
        <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
          <TitreSection>Contrats</TitreSection>
          <Link href="/prestations" className="text-sm font-medium text-encre-70 underline decoration-filet underline-offset-4 hover:text-encre">
            Voir les prestations
          </Link>
        </div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
          <Chiffre valeur={contrats.actifs} libelle={`contrat${pluriel(contrats.actifs)} actif${pluriel(contrats.actifs)}`} icone={BadgeCheck} href="/prestations" />
          <Chiffre valeur={contrats.hebergements} libelle={`hébergement${pluriel(contrats.hebergements)}`} icone={Server} href="/prestations" />
          <Chiffre valeur={contrats.domaines} libelle={`nom${pluriel(contrats.domaines)} de domaine`} icone={Link2} href="/prestations" />
          <Chiffre valeur={contrats.maintenances} libelle={`contrat${pluriel(contrats.maintenances)} de maintenance`} icone={Layers} href="/prestations" />
          <Chiffre valeur={accueil.sitesSansMaintenance} libelle={`site${pluriel(accueil.sitesSansMaintenance)} sans maintenance`} icone={Globe} href="/sites" />
        </div>
      </section>

      <section>
        <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
          <TitreSection>Renouvellements</TitreSection>
          <Link href="/calendrier" className="text-sm font-medium text-encre-70 underline decoration-filet underline-offset-4 hover:text-encre">
            Ouvrir le calendrier
          </Link>
        </div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
          <Chiffre valeur={rappels} libelle={`rappel${pluriel(rappels)} à traiter`} icone={BellRing} href="/rappels" alerte />
          <Chiffre valeur={renouvellements.aVenir60} libelle="échéances dans les 60 jours" icone={CalendarClock} href="/prestations?etat=ouvert" />
          <Chiffre valeur={renouvellements.devisEnAttente} libelle="devis en attente de signature" icone={FileClock} href="/prestations?etat=devis_envoye" />
          <Chiffre valeur={renouvellements.signatureDepassee} libelle="dates limites de signature dépassées" icone={FileWarning} href="/prestations?etat=ouvert" alerte />
          <Chiffre valeur={renouvellements.expires} libelle={`contrat${pluriel(renouvellements.expires)} expiré${pluriel(renouvellements.expires)}`} icone={Archive} href="/prestations?etat=expire" alerte />
        </div>
      </section>

      <section>
        <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
          <TitreSection>E-mails</TitreSection>
          <Link href="/emails/nouveau" className="text-sm font-medium text-encre-70 underline decoration-filet underline-offset-4 hover:text-encre">
            Écrire un e-mail
          </Link>
        </div>
        <div className="grid gap-4 sm:grid-cols-3">
          <Chiffre valeur={emails.brouillons} libelle={`brouillon${pluriel(emails.brouillons)} à envoyer`} icone={FilePen} href="/emails?vue=brouillons" />
          <Chiffre valeur={emails.problemes} libelle="à vérifier ou en erreur" icone={MailWarning} href="/emails?vue=problemes" alerte />
          <Chiffre valeur={accueil.emailsMois} libelle={`envoyé${pluriel(accueil.emailsMois)} ce mois-ci`} icone={Send} href="/emails?vue=envoyes" />
        </div>
      </section>

      <section>
        <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
          <TitreSection>Prospection</TitreSection>
          <Link href="/prospection/nouveau" className="text-sm font-medium text-encre-70 underline decoration-filet underline-offset-4 hover:text-encre">
            Nouveau prospect
          </Link>
        </div>
        <div className="grid gap-4 sm:grid-cols-3">
          <Chiffre valeur={prospection.relancesAFaire} libelle={`relance${pluriel(prospection.relancesAFaire)} à faire`} icone={BellRing} href="/prospection" alerte />
          <Chiffre valeur={prospection.enCours} libelle={`prospect${pluriel(prospection.enCours)} en cours`} icone={Target} href="/prospection" />
          <Chiffre valeur={prospection.aExaminer} libelle="sans contact depuis 3 ans" icone={Archive} href="/prospection" alerte />
        </div>
      </section>

      <section>
        <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
          <TitreSection>Technique et surveillance</TitreSection>
          <Link href="/technique" className="text-sm font-medium text-encre-70 underline decoration-filet underline-offset-4 hover:text-encre">
            Voir les interventions
          </Link>
        </div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Chiffre valeur={surveillance.horsLigne} libelle={`site${pluriel(surveillance.horsLigne)} hors ligne`} icone={Activity} href="/surveillance" alerte />
          <Chiffre valeur={surveillance.suspects} libelle={`site${pluriel(surveillance.suspects)} avec un signe de piratage possible`} icone={ShieldX} href="/surveillance" alerte />
          <Chiffre valeur={surveillance.aVerifier} libelle={`site${pluriel(surveillance.aVerifier)} à vérifier (sécurité)`} icone={TriangleAlert} href="/surveillance" />
          <Chiffre valeur={surveillance.surveilles} libelle={`site${pluriel(surveillance.surveilles)} surveillé${pluriel(surveillance.surveilles)}`} icone={Globe} href="/surveillance" />
          <Chiffre valeur={technique.urgentes} libelle={`site${pluriel(technique.urgentes)} avec une alerte urgente`} icone={ShieldAlert} href="/technique" alerte />
          <Chiffre valeur={technique.total} libelle={`site${pluriel(technique.total)} nécessitant une intervention`} icone={Wrench} href="/technique" />
          <Chiffre valeur={technique.fichesVides} libelle={`fiche${pluriel(technique.fichesVides)} technique${pluriel(technique.fichesVides)} à remplir`} icone={TriangleAlert} href="/technique" />
          <Chiffre valeur={accueil.auditsSeo} libelle={`audit${pluriel(accueil.auditsSeo)} SEO réalisé${pluriel(accueil.auditsSeo)}`} icone={ScanSearch} href="/seo" />
        </div>
      </section>

      <section className="max-w-2xl rounded-2xl border border-filet bg-surface p-6 sm:p-7">
        <h2 className="text-base font-semibold">Sécurité du compte</h2>
        <p className="mt-2 text-sm leading-relaxed text-encre-70">
          Double authentification active · {compte.codesRestants} code{pluriel(compte.codesRestants)} de secours restant
          {pluriel(compte.codesRestants)}
          {compte.autresSessions > 0 &&
            ` · ${compte.autresSessions} autre${pluriel(compte.autresSessions)} session${pluriel(compte.autresSessions)} ouverte${pluriel(compte.autresSessions)}`}
        </p>
        {compte.codesRestants < 3 && (
          <p className="mt-3 text-sm font-medium text-signal">Il vous reste peu de codes de secours : générez-en de nouveaux.</p>
        )}
        <Link href="/securite" className="mt-4 inline-block text-sm font-semibold text-encre underline decoration-signal underline-offset-4">
          Gérer la sécurité
        </Link>
      </section>
    </div>
  );
}
