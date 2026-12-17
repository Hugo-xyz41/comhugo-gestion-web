import type { Metadata } from "next";
import Link from "next/link";
import { CalendarDays, FileText, Pencil, Puzzle, RefreshCw, ScanSearch, Server, TrendingUp, TriangleAlert, Wrench } from "lucide-react";
import { notFound } from "next/navigation";
import { BoutonTechnique, BoutonViderExtensions, FormulaireSante } from "@/components/fiches/formulaire-technique";
import { FormulaireMiseAJour } from "@/components/fiches/mise-a-jour";
import { BoutonMiseAJourEmail } from "@/components/fiches/bouton-mise-a-jour";
import { BadgeArchive, BadgeTypeSite, Carte, Info, LienBouton, RepereHeberge, TitrePage, Vide } from "@/components/page";
import { ChoixLogo, FaviconsAutomatiques } from "@/components/fiches/choix-logo";
import { LogoSite } from "@/components/logo-site";
import { ListeAlertes } from "@/components/technique";
import { exigerSession } from "@/lib/auth/requete";
import { db } from "@/lib/db";
import { lireSite } from "@/lib/metier/sites";
import { lireFicheTechnique, type Extension } from "@/lib/metier/technique";
import { formaterDate, formaterHorodatage } from "@/lib/metier/validation";
import { comparerVersions } from "@/lib/technique/alertes";
import { actionCocherRelance, actionChercherFavicon, actionControler, actionLogo, actionMiseAJour, actionMiseAJourAvecEmail, actionRetirerLogo, actionSante, actionVerifiee, actionViderExtensions } from "../actions";
import { faviconsAChercher } from "@/lib/metier/logos";
import { ancienneteMiseAJour, apercuEmailMiseAJour, fraicheur, listerMisesAJour, SEUIL_A_JOUR, SEUIL_RETARD, type MiseAJour } from "@/lib/metier/mises-a-jour";
import { TEINTES_MAJ as TEINTES } from "@/components/fraicheur-maj";
import { etatSearchConsole, searchConsoleDuSite } from "@/lib/metier/search-console";
import { DetailSearchConsole } from "@/components/search-console";
import { BoutonRapport } from "@/components/fiches/formulaire-rapport";
import { actionActualiserSearchConsole } from "../../seo/actions";
import { aujourdhuiParis, joursEntre } from "@/lib/metier/dates";
import { actionAuditApprofondi, actionAuditer } from "../../seo/actions";
import { BoutonSeo } from "@/components/fiches/formulaire-seo";
import { Evolution, PastilleNote } from "@/components/seo";
import { auditsDuSite } from "@/lib/metier/seo";
import { auditsApprofondisDuSite, etatCleIA } from "@/lib/metier/audit-approfondi";
import { MaintenanceSite } from "@/components/maintenance-site";
import { listerPrestationsSite } from "@/lib/metier/prestations";
import { delaiTexte } from "@/lib/metier/renouvellements";
import { filsDesPrestations } from "@/lib/metier/fil-contrat";
import { effetsEtapes } from "@/lib/metier/etapes";
import { lireReglages } from "@/lib/metier/reglages";
import { generationsDuSite, libelleGeneration, periodesProposees } from "@/lib/metier/rapport-maintenance";
import { ChoixRapportMaintenance } from "@/components/fiches/rapport-maintenance";

export const metadata: Metadata = { title: "Fiche site — COM'HUGO GESTION WEB" };

/** « depuis 3 ans et 2 mois », « depuis 5 mois », « depuis 12 jours ». */
function anciennete(debut: string, aujourdhui: string): string {
  const [a1, m1, j1] = debut.split("-").map(Number);
  const [a2, m2, j2] = aujourdhui.split("-").map(Number);
  if (debut > aujourdhui) return "à venir";
  const mois = (a2 - a1) * 12 + (m2 - m1) - (j2 < j1 ? 1 : 0);
  if (mois < 1) { const j = joursEntre(debut, aujourdhui); return j === 0 ? "aujourd'hui" : `depuis ${j} jour${j > 1 ? "s" : ""}`; }
  const ans = Math.floor(mois / 12), reste = mois % 12;
  if (!ans) return `depuis ${reste} mois`;
  return `depuis ${ans} an${ans > 1 ? "s" : ""}${reste ? ` et ${reste} mois` : ""}`;
}

const ouiNon = (v: boolean | null) => (v === null ? null : v ? "Oui" : "Non");

function EtatExtension({ e }: { e: Extension }) {
  if (e.annuaire === "ferme") return <span className="font-semibold text-signal">Retirée de l&apos;annuaire</span>;
  if (e.annuaire === "absent") return <span className="text-encre-45">Hors annuaire (à vérifier à la main)</span>;
  if (e.annuaire === "present") {
    if (comparerVersions(e.version, e.derniereVersion) === -1) return <span className="font-semibold text-amber-800">{e.derniereVersion} disponible</span>;
    return <span className="text-emerald-700">À jour</span>;
  }
  return <span className="text-encre-45">Pas encore contrôlée</span>;
}

/** Raccourcis vers les parties de la fiche (barre qui reste visible en haut). */
const SOMMAIRE = [
  { ancre: "maintenance", libelle: "Maintenance", Icone: Wrench },
  { ancre: "alertes", libelle: "Alertes", Icone: TriangleAlert },
  { ancre: "mises-a-jour", libelle: "Mises à jour", Icone: RefreshCw },
  { ancre: "rapport", libelle: "Rapport client", Icone: FileText },
  { ancre: "technique", libelle: "Technique", Icone: Server },
  { ancre: "extensions", libelle: "Extensions", Icone: Puzzle },
  { ancre: "seo", libelle: "SEO", Icone: ScanSearch },
  { ancre: "search-console", libelle: "Search Console", Icone: TrendingUp },
];

/** Fraîcheur de la dernière mise à jour complète : à jour (30 jours), à revoir (90 jours), en retard. */
function PastilleMiseAJour({ derniere, aujourdhui }: { derniere: MiseAJour | null; aujourdhui: string }) {
  const f = fraicheur(derniere?.faiteLe ?? null, aujourdhui);
  return (
    <a href="#mises-a-jour" className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[13px] font-semibold ring-1 hover:underline ${TEINTES[f.niveau].pastille}`}>
      <span aria-hidden="true">{TEINTES[f.niveau].emoji}</span>
      {f.libelle}{derniere ? ` · ${ancienneteMiseAJour(derniere.faiteLe, aujourdhui)}` : ""}
    </a>
  );
}

function EtatMiseAJour({ derniere, aujourdhui }: { derniere: MiseAJour | null; aujourdhui: string }) {
  const f = fraicheur(derniere?.faiteLe ?? null, aujourdhui);
  const t = TEINTES[f.niveau];
  // Jauge : pleine le jour de la mise à jour, vide après 90 jours.
  const reste = f.jours === null ? 0 : Math.max(0, 100 - Math.round((f.jours / SEUIL_RETARD) * 100));
  return (
    <div className={`mb-5 rounded-2xl border px-5 py-4 ${t.fond}`}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className={`text-lg font-semibold ${t.texte}`}><span aria-hidden="true">{t.emoji} </span>{f.libelle}</p>
        {derniere && (
          <p className="text-sm">
            <span className="text-encre-70">Dernière mise à jour complète : </span>
            <strong>{formaterDate(derniere.faiteLe)}</strong> <span className="text-encre-70">({ancienneteMiseAJour(derniere.faiteLe, aujourdhui)})</span>
          </p>
        )}
      </div>
      <div className="mt-3 h-2.5 overflow-hidden rounded-full bg-white/80" role="img" aria-label={f.jours === null ? "Aucune mise à jour enregistrée" : `${f.jours} jour(s) depuis la dernière mise à jour`}>
        <div className={`h-full rounded-full transition-all ${t.jauge}`} style={{ width: `${reste}%` }} />
      </div>
      <p className="mt-1.5 text-[12px] text-encre-70">
        {f.jours === null ? "Aucune mise à jour complète enregistrée pour ce site." : `Vert jusqu'à ${SEUIL_A_JOUR} jours, orange jusqu'à ${SEUIL_RETARD} jours, rouge au-delà.`}
      </p>
      {derniere?.note && <p className="mt-2 whitespace-pre-line rounded-lg bg-white/70 px-3 py-2 text-sm text-encre-70">📝 {derniere.note}</p>}
    </div>
  );
}

export default async function PageSite({ params }: { params: Promise<{ id: string }> }) {
  await exigerSession();
  const { id } = await params;
  const site = await lireSite(db(), id);
  if (!site) notFound();
  const [fiche, audits, misesAJour, gsc, gscEtat, prestations, apercuMaj, approfondis, cleIA] = await Promise.all([lireFicheTechnique(db(), id), auditsDuSite(db(), id), listerMisesAJour(db(), id), searchConsoleDuSite(db(), id), etatSearchConsole(db()), listerPrestationsSite(db(), id), apercuEmailMiseAJour(db(), id), auditsApprofondisDuSite(db(), id), etatCleIA(db())]);
  const faviconAuto = !site.logo && !site.archiveLe && !site.clientArchive ? (await faviconsAChercher(db(), id)).map((x) => x.id) : [];
  const aujourdhui = aujourdhuiParis();
  const derniereMaj = misesAJour[0] ?? null;
  const termines = audits.filter((a) => a.statut === "termine");
  const dernierAudit = termines[0] ?? null;
  const auditEnFile = audits.find((a) => a.statut === "en_attente" || a.statut === "en_cours");
  const actif = !site.archiveLe && !site.clientArchive;
  // Prochaine échéance à suivre (prestation active, renouvellement non réglé).
  const prochaine = prestations.filter((x) => !x.archiveLe && x.statut === "actif" && x.etat && !x.etat.regle).sort((a, b) => a.etat!.joursAvantEcheance - b.etat!.joursAvantEcheance)[0] ?? null;
  const enCours = prestations.filter((x) => !x.archiveLe);
  const [fils, reglages, generations] = await Promise.all([
    filsDesPrestations(db(), enCours.map((x) => ({ id: x.id, type: x.type, statut: x.statut, inactive: !actif })), aujourdhui),
    lireReglages(db()),
    generationsDuSite(db(), id),
  ]);
  const p = fiche.profil;
  const ssl = fiche.controle?.sslExpireLe ?? p?.sslExpireLe ?? null;
  return (
    <div className="space-y-6">
      <TitrePage
        titre={<span className="flex items-center gap-4"><a href="#logo" title="Changer la vignette"><LogoSite site={site} taille={72} /></a>{site.nom}</span>}
        fil={[{ href: "/sites", libelle: "Sites" }, { href: `/clients/${site.clientId}#sites`, libelle: site.clientNom }]}
      >
        <span className="block">
          <a href={site.url} target="_blank" rel="noopener noreferrer" className="break-all underline decoration-filet underline-offset-4 hover:decoration-signal">{site.url}</a>
        </span>
        <span className="mt-1 flex items-center gap-1.5 text-[14px]">
          <CalendarDays aria-hidden="true" className="size-4 shrink-0 text-encre-45" />
          {site.date_debut ? (
            <span>
              <span className="font-semibold text-encre">{site.type_debut === "reprise" ? "Site repris le" : "Site créé le"} {formaterDate(site.date_debut)}</span>
              <span className="text-encre-45"> · {anciennete(site.date_debut, aujourdhui)}</span>
            </span>
          ) : (
            <span className="text-encre-45">
              Date de création ou de reprise non renseignée
              {actif && <> · <Link href={`/clients/${site.clientId}/sites/${site.id}`} className="underline decoration-filet underline-offset-4 hover:text-encre">la renseigner</Link></>}
            </span>
          )}
        </span>
        <span className="mt-2 flex flex-wrap items-center gap-2">
          <BadgeTypeSite type={site.type_site} />
          {site.heberge && <RepereHeberge />}
          {site.archiveLe && <BadgeArchive />}
          <PastilleMiseAJour derniere={derniereMaj} aujourdhui={aujourdhui} />
          {prochaine?.periode && prochaine.etat && (
            <a href="#maintenance" className="inline-flex items-center gap-1.5 rounded-full bg-amber-100 px-2.5 py-0.5 text-[13px] font-semibold text-amber-900 ring-1 ring-amber-600/30 hover:underline">
              <span aria-hidden="true">🛠</span>Échéance {formaterDate(prochaine.periode.echeance)} · {delaiTexte(prochaine.etat.joursAvantEcheance)}
            </a>
          )}
        </span>
      </TitrePage>

      {actif && <BoutonMiseAJourEmail apercu={apercuMaj} action={actionMiseAJourAvecEmail.bind(null, id)} />}

      <FaviconsAutomatiques sites={faviconAuto} chercher={actionChercherFavicon} enregistrer={actionLogo} />

      <nav aria-label="Aller à une partie de la fiche"
        className="sticky top-2 z-20 flex flex-wrap items-center gap-1.5 rounded-2xl border border-filet bg-surface/95 p-2 shadow-[0_2px_8px_rgb(17_0_32/0.08)] backdrop-blur">
        {SOMMAIRE.map(({ ancre, libelle, Icone }) => (
          <a key={ancre} href={`#${ancre}`} className={`inline-flex h-9 items-center gap-1.5 rounded-xl px-3 text-sm font-semibold transition ${ancre === "maintenance" ? "bg-encre text-white hover:bg-encre/90" : "text-encre-70 hover:bg-fond hover:text-encre"}`}>
            <Icone aria-hidden="true" className="size-4" />{libelle}
          </a>
        ))}
        {actif && (
          <Link href={`/clients/${site.clientId}/sites/${site.id}`} className="ml-auto inline-flex h-9 items-center gap-1.5 rounded-xl bg-encre px-3.5 text-sm font-semibold text-white hover:bg-encre/90">
            <Pencil aria-hidden="true" className="size-4" />Modifier le site
          </Link>
        )}
      </nav>

      <MaintenanceSite prestations={enCours} archivees={prestations.filter((x) => x.archiveLe)} modifiable={actif}
        ajout={actif ? `/prestations/nouvelle?site=${id}&depuis=site` : null}
        suivi={{ fils, effets: effetsEtapes(reglages.arret), cocher: actionCocherRelance.bind(null, id), aujourdhui }} />

      <Carte titre="Alertes techniques" id="alertes">
        {fiche.alertes.length ? <ListeAlertes alertes={fiche.alertes} /> : <p className="text-sm text-emerald-700">Aucune alerte : tout est à jour.</p>}
      </Carte>

      <Carte titre="Mises à jour du site" id="mises-a-jour">
        <EtatMiseAJour derniere={derniereMaj} aujourdhui={aujourdhui} />
        {actif ? <FormulaireMiseAJour action={actionMiseAJour.bind(null, id)} aujourdhui={aujourdhui} /> : <p className="text-sm text-encre-45">Site archivé : plus de mise à jour à enregistrer.</p>}
        {misesAJour.length > 1 && (
          <details className="mt-5 text-sm">
            <summary className="cursor-pointer font-semibold">Historique ({misesAJour.length}{misesAJour.length >= 20 ? " dernières" : ""})</summary>
            <ul className="mt-2 divide-y divide-filet">
              {misesAJour.map((m) => (
                <li key={m.id} className="py-2">
                  <span className="font-medium">{formaterDate(m.faiteLe)}</span>
                  {m.note && <span className="block whitespace-pre-line text-encre-70">{m.note}</span>}
                </li>
              ))}
            </ul>
          </details>
        )}
      </Carte>

      <Carte titre="Rapport de maintenance pour le client" id="rapport">
        <div className="grid gap-6 lg:grid-cols-[1fr_auto]">
          <div className="space-y-3">
            <p className="text-sm text-encre-70">
              Un PDF aux couleurs de Com&apos;Hugo, à envoyer vous-même au client : mises à jour faites sur la période (et nombre sur les
              3 derniers mois), disponibilité et sécurité du site, état technique, audit SEO et visibilité sur Google.
            </p>
            <ChoixRapportMaintenance siteId={id} periodes={periodesProposees(aujourdhui)} />
          </div>
          <div className="min-w-64 rounded-xl bg-fond px-4 py-3 text-sm">
            <p className="font-semibold">Dernier rapport généré</p>
            {generations[0] ? (
              <>
                <p className="mt-1 text-[15px] font-bold">le {formaterHorodatage(generations[0].le)}</p>
                <p className="text-encre-70">Période : {libelleGeneration(generations[0])}</p>
                {generations.length > 1 && (
                  <ul className="mt-2 space-y-0.5 border-t border-filet pt-2 text-[13px] text-encre-70">
                    {generations.slice(1).map((g) => <li key={g.le.toISOString()}>{formaterHorodatage(g.le)} · {libelleGeneration(g)}</li>)}
                  </ul>
                )}
              </>
            ) : (
              <p className="mt-1 text-encre-45">Aucun rapport généré pour ce site.</p>
            )}
          </div>
        </div>
      </Carte>

      <Carte
        id="technique"
        titre="Informations techniques"
        actions={<LienBouton href={`/sites/${id}/technique`} variante="discret">{p ? "Modifier" : "Remplir la fiche"}</LienBouton>}
      >
        {p ? (
          <div className="space-y-6">
            <p className="text-sm text-encre-45">
              {p.verifieLe ? `Dernière vérification complète : ${formaterDate(p.verifieLe)}` : "Jamais vérifiée entièrement."} · Modifiée le {formaterHorodatage(p.modifieLe)}
            </p>
            <div className="grid gap-8 lg:grid-cols-2">
              <div>
                <h3 className="mb-3 text-[13px] font-semibold uppercase tracking-wider text-encre-45">Environnement</h3>
                <dl className="grid grid-cols-[11rem_1fr] gap-x-4 gap-y-2 text-sm">
                  <Info libelle="CMS">{p.cms}</Info>
                  <Info libelle="WordPress">{p.wpVersion}{fiche.references.wordpress && p.wpVersion && comparerVersions(p.wpVersion, fiche.references.wordpress) === -1 ? ` (${fiche.references.wordpress} disponible)` : ""}</Info>
                  <Info libelle="Thème">{[p.theme, p.themeVersion].filter(Boolean).join(" ")}</Info>
                  <Info libelle="Constructeur">{p.constructeur}</Info>
                  <Info libelle="PHP">{p.phpVersion}</Info>
                  <Info libelle="Base de données">{p.baseVersion}</Info>
                  <Info libelle="Hébergeur">{p.hebergeur}</Info>
                  <Info libelle="Serveur">{p.serveur}</Info>
                  <Info libelle="Type d'hébergement">{p.typeHebergement}</Info>
                  <Info libelle="Nom de domaine">{p.domaine}</Info>
                  <Info libelle="Registrar">{p.registrar}</Info>
                </dl>
              </div>
              <div>
                <h3 className="mb-3 text-[13px] font-semibold uppercase tracking-wider text-encre-45">Sécurité</h3>
                <dl className="grid grid-cols-[11rem_1fr] gap-x-4 gap-y-2 text-sm">
                  <Info libelle="Certificat SSL">{ouiNon(p.sslActif)}</Info>
                  <Info libelle="Expiration SSL">{ssl ? `${formaterDate(ssl)}${fiche.controle?.sslExpireLe ? " (relevée sur le site)" : ""}` : null}</Info>
                  <Info libelle="Pare-feu">{p.parefeu}</Info>
                  <Info libelle="Anti-spam">{p.antispam}</Info>
                  <Info libelle="Plugin de sécurité">{p.extensionSecurite}</Info>
                  <Info libelle="Sauvegardes auto.">{[ouiNon(p.sauvegardesAuto), p.frequenceSauvegardes].filter(Boolean).join(" · ")}</Info>
                  <Info libelle="Sauvegarde vérifiée">{p.derniereSauvegardeVerifiee ? formaterDate(p.derniereSauvegardeVerifiee) : null}</Info>
                  <Info libelle="Accès admin">{p.protectionAdmin}</Info>
                  <Info libelle="Double auth.">{ouiNon(p.doubleAuthentification)}</Info>
                  <Info libelle="Autres">{p.autresSecurite}</Info>
                </dl>
              </div>
            </div>
            {(p.referenceAcces || p.notes) && (
              <dl className="grid grid-cols-[11rem_1fr] gap-x-4 gap-y-2 border-t border-filet pt-5 text-sm">
                <Info libelle="Où trouver les accès">{p.referenceAcces}</Info>
                <Info libelle="Notes">{p.notes && <span className="whitespace-pre-line">{p.notes}</span>}</Info>
              </dl>
            )}
            <BoutonTechnique action={actionVerifiee.bind(null, id)} enCours="Enregistrement…">J&apos;ai tout vérifié aujourd&apos;hui</BoutonTechnique>
          </div>
        ) : (
          <Vide>Fiche technique vide. Remplissez-la à la main ou collez les infos « Santé du site » ci-dessous.</Vide>
        )}
      </Carte>

      <Carte titre="Mettre à jour depuis WordPress">
        <FormulaireSante action={actionSante.bind(null, id)} />
      </Carte>

      <Carte
        id="extensions"
        titre={`Extensions WordPress (${fiche.extensions.length})`}
        actions={<LienBouton href={`/sites/${id}/extensions/nouvelle`} variante="discret">Ajouter une extension</LienBouton>}
      >
        {fiche.extensions.length === 0 ? (
          <Vide>Aucune extension enregistrée.</Vide>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[40rem] text-left text-sm">
              <thead className="text-[13px] text-encre-45">
                <tr className="border-b border-filet">
                  <th className="py-2 pr-4 font-medium">Extension</th>
                  <th className="py-2 pr-4 font-medium">Version</th>
                  <th className="py-2 pr-4 font-medium">Statut</th>
                  <th className="py-2 pr-4 font-medium">Annuaire wordpress.org</th>
                  <th className="py-2 font-medium">Vérifiée le</th>
                </tr>
              </thead>
              <tbody>
                {fiche.extensions.map((e) => (
                  <tr key={e.id} className="border-b border-filet/60 align-top">
                    <td className="py-2.5 pr-4">
                      <Link href={`/sites/${id}/extensions/${e.id}`} className="font-medium hover:underline">{e.nom}</Link>
                      {e.commentaires && <p className="text-[13px] text-encre-45">{e.commentaires}</p>}
                    </td>
                    <td className="py-2.5 pr-4">{e.version ?? "—"}</td>
                    <td className="py-2.5 pr-4">{e.active ? "Active" : <span className="text-encre-45">Inactive</span>}</td>
                    <td className="py-2.5 pr-4">
                      <EtatExtension e={e} />
                      {e.identifiant && (
                        <a href={`https://wordpress.org/plugins/${e.identifiant}/`} target="_blank" rel="noopener noreferrer" className="block text-[13px] text-encre-45 underline underline-offset-2">
                          voir sur wordpress.org
                        </a>
                      )}
                    </td>
                    <td className="py-2.5">{e.verifieeLe ? formaterDate(e.verifieeLe) : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {(fiche.extensions.length > 0 || fiche.profil?.wpVersion || fiche.profil?.theme) && (
          <div className="mt-4 border-t border-filet pt-4">
            <BoutonViderExtensions action={actionViderExtensions.bind(null, id)} nombre={fiche.extensions.length} />
          </div>
        )}
      </Carte>

      <Carte titre="Contrôles automatiques">
        <div className="space-y-4 text-sm">
          <p className="text-encre-70">
            Chaque nuit, l&apos;application compare WordPress et les extensions gratuites aux dernières versions de wordpress.org, vérifie que la
            version de PHP est encore maintenue et relève la date d&apos;expiration du certificat SSL. Les extensions payantes (Divi, Elementor Pro…)
            ne figurent pas dans l&apos;annuaire : vérifiez-les à la main. Aucun e-mail n&apos;est envoyé.
          </p>
          <dl className="grid grid-cols-[13rem_1fr] gap-x-4 gap-y-2">
            <Info libelle="Dernier contrôle de ce site">{fiche.controle ? formaterHorodatage(fiche.controle.controleLe) : "Pas encore contrôlé"}</Info>
            <Info libelle="Certificat relevé">
              {fiche.controle?.sslErreur
                ? <span className="text-signal">{fiche.controle.sslErreur}</span>
                : fiche.controle?.sslExpireLe ? `valide jusqu'au ${formaterDate(fiche.controle.sslExpireLe)}${fiche.controle.sslEmetteur ? ` (${fiche.controle.sslEmetteur})` : ""}` : null}
            </Info>
            <Info libelle="Dernier WordPress publié">{fiche.references.wordpress}</Info>
          </dl>
          <BoutonTechnique action={actionControler.bind(null, id)} enCours="Contrôle en cours (jusqu'à une minute)…">Contrôler maintenant</BoutonTechnique>
        </div>
      </Carte>

      <Carte titre="Audit SEO" id="seo"
        actions={actif && !auditEnFile && <BoutonSeo action={actionAuditer.bind(null, id)} enCours="Ajout…" variante="discret">{dernierAudit ? "Relancer l'audit" : "Lancer l'audit"}</BoutonSeo>}>
        {auditEnFile && <p className="mb-3 text-sm font-medium">Audit {auditEnFile.statut === "en_cours" ? "en cours" : "en attente"} : rechargez la page dans une à deux minutes.</p>}
        {dernierAudit ? (
          <div className="flex flex-wrap items-center gap-4">
            <span className="flex items-center gap-1.5 text-sm">Globale <PastilleNote valeur={dernierAudit.notes.globale} titre="Note globale" /><Evolution avant={termines[1]?.notes.globale} apres={dernierAudit.notes.globale} /></span>
            <span className="flex items-center gap-1.5 text-sm">Technique <PastilleNote valeur={dernierAudit.notes.technique} titre="Technique" /></span>
            <span className="flex items-center gap-1.5 text-sm">Éditorial <PastilleNote valeur={dernierAudit.notes.editorial} titre="Éditorial" /></span>
            <span className="flex items-center gap-1.5 text-sm">Performance <PastilleNote valeur={dernierAudit.notes.performance} titre="Performance" /></span>
            <Link href={`/seo/${dernierAudit.id}`} className="text-sm font-medium underline decoration-signal underline-offset-4">
              Voir l&apos;audit du {formaterHorodatage(dernierAudit.fin ?? dernierAudit.demandeLe)}{termines.length > 1 ? ` (${termines.length} audits)` : ""}
            </Link>
          </div>
        ) : (
          !auditEnFile && <p className="text-sm text-encre-45">{actif ? "Jamais audité." : "Site archivé : il n'est pas audité."}</p>
        )}
      </Carte>

      <Carte titre="Audit approfondi (IA)" id="audit-approfondi"
        actions={actif && cleIA.configuree && !approfondis.some((x) => x.statut === "en_attente" || x.statut === "en_cours") && (
          <BoutonSeo action={actionAuditApprofondi.bind(null, id)} enCours="Ajout…" variante="discret">{approfondis.length ? "Nouvel audit approfondi" : "Lancer l'audit approfondi"}</BoutonSeo>
        )}>
        <p className="mb-3 text-sm text-encre-70">
          Rapport complet pour guider vos corrections : fautes, coordonnées incohérentes, liens erronés, RGPD, mentions légales, images, données structurées et recommandations SEO sur mesure, avec cases à cocher.
          Le contenu public des pages est analysé par l&apos;IA Claude (environ 0,30 à 1 $ par audit, sur votre compte Anthropic).
        </p>
        {!cleIA.configuree && <p className="text-sm text-encre-45">Clé de l&apos;IA non réglée : <Link href="/seo#cle-ia" className="underline decoration-signal underline-offset-4">la régler</Link>.</p>}
        {approfondis.length > 0 && (
          <ul className="divide-y divide-filet rounded-xl border border-filet">
            {approfondis.slice(0, 6).map((x) => (
              <li key={x.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-3.5 py-2.5 text-sm">
                <span className="font-medium">{formaterHorodatage(x.fin ?? x.demandeLe)}</span>
                {x.statut === "termine" ? (
                  <>
                    <span className="text-encre-70">{x.pages} pages · {x.faits}/{x.elements} fait{x.faits > 1 ? "s" : ""}{x.coutCentimes !== null ? ` · ≈ ${(x.coutCentimes / 100).toFixed(2).replace(".", ",")} $` : ""}</span>
                    <a href={`/audits/${x.id}`} className="font-semibold underline decoration-signal underline-offset-4">Ouvrir le rapport</a>
                    <a href={`/audits/${x.id}?fichier=1`} className="text-encre-70 underline decoration-filet underline-offset-4 hover:text-encre">Télécharger</a>
                  </>
                ) : x.statut === "echec" ? (
                  <span className="text-signal">Échec : {x.erreur}</span>
                ) : (
                  <span className="text-encre-70">{x.etape ?? (x.statut === "en_cours" ? "En cours…" : "En attente…")} Rechargez la page pour suivre.</span>
                )}
              </li>
            ))}
          </ul>
        )}
      </Carte>

      <Carte titre="Google Search Console" id="search-console"
        actions={gscEtat.configuree && actif && <BoutonRapport action={actionActualiserSearchConsole.bind(null, id)} enCours="Actualisation…" variante="discret">Actualiser</BoutonRapport>}>
        {!gscEtat.configuree ? (
          <p className="text-sm text-encre-45">
            Search Console non reliée : <Link href="/seo#search-console" className="underline decoration-signal underline-offset-4">la relier</Link> pour voir les recherches Google et les sitemaps de ce site.
          </p>
        ) : !gsc ? (
          <p className="text-sm text-encre-45">Pas encore actualisé : les données arrivent avec l&apos;actualisation quotidienne, ou cliquez sur « Actualiser ».</p>
        ) : gsc.donnees ? (
          <>
            <DetailSearchConsole d={gsc.donnees} />
            <p className="mt-4 text-[12px] text-encre-45">Actualisé le {formaterHorodatage(gsc.actualiseLe)}.</p>
          </>
        ) : (
          <p className="text-sm text-amber-800">{gsc.erreur} <span className="text-encre-45">(vérifié le {formaterHorodatage(gsc.actualiseLe)})</span></p>
        )}
      </Carte>

      <Carte titre="Vignette du site (logo ou favicon)" id="logo">
        <ChoixLogo envoyer={actionLogo.bind(null, id)} retirer={actionRetirerLogo.bind(null, id)} aLogo={Boolean(site.logo)}
          favicon={actif ? actionChercherFavicon.bind(null, id) : undefined} />
      </Carte>
    </div>
  );
}
