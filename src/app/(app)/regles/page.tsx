import type { Metadata } from "next";
import Link from "next/link";
import { BoutonCalcul, FormulaireReglagesDevis, FormulaireReglagesRappels } from "@/components/fiches/formulaire-rappels";
import { Carte, TitrePage } from "@/components/page";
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
import { actionReglagesDevis, actionReglagesRappels } from "./actions";
import { actionReglagesProspection } from "../prospection/actions";
import { actionReglagesTechnique } from "../sites/actions";
import { FormulaireReglagesTechnique } from "@/components/fiches/formulaire-technique";
import { JOURS_ALERTE_PHP, JOURS_ALERTE_SSL } from "@/lib/technique/alertes";
import { FormulaireReglagesProspection } from "@/components/fiches/formulaire-prospection";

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

export default async function PageRegles() {
  await exigerSession();
  const [r, executions, modifications] = await Promise.all([lireReglages(db()), dernieresExecutions(db(), 5), historiqueReglages(db())]);
  const delais = r.delaisRappels.map((d) => `J-${d}`).join(", ");
  return (
    <div className="max-w-4xl space-y-6">
      <TitrePage titre="Règles de l'application">
        Le récapitulatif de toutes les règles appliquées. Les règles de la première partie sont réglables ici ; les autres sont fixes
        (elles protègent vos données ou évitent les erreurs) et ne changent que sur votre demande, dans une nouvelle version.
      </TitrePage>

      <Carte titre="Rappels de renouvellement — réglables">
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

      <Carte titre="Devis et tarifs — valeurs proposées, réglables">
        <p className="mb-5 text-sm leading-relaxed text-encre-70">
          Ces valeurs sont seulement proposées quand vous créez ou renouvelez une prestation : vous pouvez toujours les changer au cas par cas.
          Les modifier ne touche aucune prestation existante.
        </p>
        <FormulaireReglagesDevis action={actionReglagesDevis} initial={{ delai_devis: String(r.delaiDevisJours), tva: tauxSaisie(r.tvaDefaut) }} />
      </Carte>

      <Carte
        titre="Calcul du matin"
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
        <Carte titre="Dernières modifications des règles">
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

      <Carte titre="Relances de prospection — réglables">
        <div className="mb-5 rounded-lg bg-fond px-4 py-3 text-sm leading-relaxed text-encre-70">
          Aujourd&apos;hui : relances proposées à {fort(r.relancesProspection.map((d) => `J+${d}`).join(", "))} après le premier contact, tant que le
          prospect n&apos;a pas répondu. Elles sont seulement proposées : vous les préparez et les envoyez.
        </div>
        <FormulaireReglagesProspection action={actionReglagesProspection} initial={r.relancesProspection.join(", ")} />
      </Carte>

      <Carte titre="Fiches techniques — réglable">
        <div className="mb-5 rounded-lg bg-fond px-4 py-3 text-sm leading-relaxed text-encre-70">
          Aujourd&apos;hui : une fiche technique non vérifiée depuis {fort(`${r.reverificationTechnique} jours`)} (ou une sauvegarde vérifiée il y a plus
          longtemps) apparaît dans les interventions techniques.
        </div>
        <FormulaireReglagesTechnique action={actionReglagesTechnique} initial={String(r.reverificationTechnique)} />
      </Carte>

      <Carte titre="Règles fixes">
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
            titre="E-mails aux clients"
            regles={[
              <>{fort("Aucun e-mail n'est envoyé à un client sans votre validation explicite")}, message par message.</>,
              <>Un e-mail ne part qu&apos;après « Envoyer » puis {fort("« Oui, envoyer maintenant »")} ; aucune tâche planifiée n&apos;envoie de message.</>,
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
