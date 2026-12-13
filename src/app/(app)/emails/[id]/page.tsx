import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { BoutonAction, BoutonEnvoyer, BoutonsVerification, FormulaireRenvoyer } from "@/components/fiches/formulaire-emails";
import { Alerte } from "@/components/formulaire";
import { ListeEmails } from "@/components/liste-emails";
import { BadgeStatutEmail, Carte, Info, LienBouton, TitrePage } from "@/components/page";
import { exigerSession } from "@/lib/auth/requete";
import { db } from "@/lib/db";
import { lireEmail, lireReglagesSmtp, listerRenvois, actualiserBrouillonRappel } from "@/lib/metier/emails";
import { TYPES_EMAIL } from "@/lib/metier/libelles";
import { formaterHorodatage } from "@/lib/metier/validation";
import { actionAnnuler, actionEnvoyer, actionRenvoyer, actionVerification } from "../actions";

export const metadata: Metadata = { title: "E-mail — COM'HUGO GESTION WEB" };

/** Où partirait réellement un e-mail depuis ce serveur (affiché avant la confirmation). */
function cibleEnvironnement(): { redirection: string | null; bloque: string | null } {
  const env = process.env.APP_ENV;
  if (env === "production") return { redirection: null, bloque: null };
  if (env === "preproduction") {
    const adresse = process.env.EMAIL_REDIRECTION || null;
    return { redirection: adresse, bloque: adresse ? null : "Préproduction sans adresse de test : aucun e-mail ne peut partir d'ici." };
  }
  return { redirection: null, bloque: "Cet environnement n'envoie jamais d'e-mail." };
}

export default async function PageEmail({ params }: { params: Promise<{ id: string }> }) {
  await exigerSession();
  const { id } = await params;
  await actualiserBrouillonRappel(db(), id);
  const email = await lireEmail(db(), id);
  if (!email) notFound();
  const [renvois, origine, smtp] = await Promise.all([
    listerRenvois(db(), id),
    email.renvoiDe ? lireEmail(db(), email.renvoiDe) : Promise.resolve(null),
    lireReglagesSmtp(db()),
  ]);
  const { redirection, bloque } = cibleEnvironnement();
  const aEnvoyer = email.statut === "brouillon" || email.statut === "erreur";
  const renvoyable = email.statut === "envoye" || email.statut === "a_verifier";
  const fil = email.clientId && email.clientNom
    ? [{ href: "/emails", libelle: "E-mails" }, { href: `/clients/${email.clientId}#emails`, libelle: email.clientNom }]
    : email.prospectId && email.prospectNom
      ? [{ href: "/emails", libelle: "E-mails" }, { href: `/prospection/${email.prospectId}`, libelle: email.prospectNom }]
      : [{ href: "/emails", libelle: "E-mails" }];

  return (
    <div className="space-y-6">
      <TitrePage titre={email.objet} fil={fil}>
        <span className="flex flex-wrap items-center gap-2">
          <BadgeStatutEmail statut={email.statut} />
          <span className="text-sm text-encre-45">{TYPES_EMAIL[email.type]}</span>
        </span>
      </TitrePage>

      <div className="grid gap-6 lg:grid-cols-[1fr_22rem]">
        <Carte titre="Aperçu du message">
          <iframe title="Aperçu de l'e-mail" srcDoc={email.html} sandbox="" className="h-[36rem] w-full rounded-lg border border-filet bg-fond" />
        </Carte>

        <div className="space-y-6">
          <Carte titre="Envoi">
            <dl className="grid grid-cols-[7.5rem_1fr] gap-x-3 gap-y-2 text-sm">
              <Info libelle="Destinataire">{email.nomDestinataire ? `${email.nomDestinataire} <${email.destinataire}>` : email.destinataire}</Info>
              <Info libelle="Parti vers">{email.envoyeA && email.envoyeA !== email.destinataire ? `${email.envoyeA} (adresse de test)` : null}</Info>
              <Info libelle="Copie cachée">{email.copieCachee}</Info>
              <Info libelle="Client">{email.clientId && <Link href={`/clients/${email.clientId}`} className="underline decoration-filet underline-offset-4 hover:decoration-encre">{email.clientNom}</Link>}</Info>
              <Info libelle="Envoyé le">{email.envoyeLe && formaterHorodatage(email.envoyeLe)}</Info>
              <Info libelle="Tentative">{!email.envoyeLe && email.tenteLe ? formaterHorodatage(email.tenteLe) : null}</Info>
              <Info libelle="Prospect">{email.prospectId && <Link href={`/prospection/${email.prospectId}`} className="underline decoration-filet underline-offset-4 hover:decoration-encre">{email.prospectNom}</Link>}</Info>
              <Info libelle="Relance">{email.rangRelance ? `n° ${email.rangRelance}` : null}</Info>
              <Info libelle="Créé le">{formaterHorodatage(email.creeLe)}</Info>
              <Info libelle="Depuis">{email.environnement === "preproduction" ? "Préproduction" : email.environnement === "production" ? null : email.environnement}</Info>
              <Info libelle="Serveur">{email.reponseSmtp}</Info>
            </dl>
            {email.erreur && <div className="mt-4"><Alerte>{email.erreur}</Alerte></div>}
            {origine && (
              <p className="mt-4 text-sm text-encre-70">
                Renvoi de l&apos;e-mail du {formaterHorodatage(origine.envoyeLe ?? origine.creeLe)} :{" "}
                <Link href={`/emails/${origine.id}`} className="font-medium text-encre underline decoration-signal underline-offset-4">voir l&apos;original</Link>
              </p>
            )}
          </Carte>

          {(aEnvoyer || renvoyable) && (
            <Carte titre={aEnvoyer ? "Envoyer" : "Renvoyer"}>
              <div className="space-y-4">
                {bloque && <Alerte type="info">{bloque}</Alerte>}
                {!smtp?.motDePasseEnregistre && (
                  <Alerte type="info">
                    Réglez d&apos;abord la messagerie d&apos;envoi :{" "}
                    <Link href="/emails/reglages" className="font-semibold underline">Réglages d&apos;envoi</Link>.
                  </Alerte>
                )}
                {email.statut === "a_verifier" && (
                  <div className="space-y-3">
                    <p className="text-sm leading-relaxed text-encre-70">
                      Le serveur n&apos;a pas confirmé l&apos;envoi : le message est peut-être parti. Regardez si vous l&apos;avez reçu en copie cachée,
                      puis indiquez-le. Rien n&apos;est retenté automatiquement.
                    </p>
                    <BoutonsVerification action={actionVerification.bind(null, email.id, email.clientId)} />
                  </div>
                )}
                {aEnvoyer && !bloque && smtp?.motDePasseEnregistre && (
                  <BoutonEnvoyer action={actionEnvoyer.bind(null, email.id, email.clientId)} destinataire={email.destinataire} redirection={redirection}
                    libelle={email.statut === "erreur" ? "Réessayer l'envoi…" : "Envoyer…"} />
                )}
                {renvoyable && !bloque && smtp?.motDePasseEnregistre && (
                  <div className="space-y-2">
                    <p className="text-sm text-encre-70">Le client ne l&apos;a pas reçu ? Renvoyez-lui une copie identique.</p>
                    <FormulaireRenvoyer action={actionRenvoyer.bind(null, email.id, email.clientId)} destinataire={email.destinataire} redirection={redirection} />
                  </div>
                )}
                {aEnvoyer && (
                  <div className="flex flex-wrap items-start gap-2 border-t border-filet pt-4">
                    <LienBouton href={`/emails/${email.id}/modifier`} variante="discret">Modifier</LienBouton>
                    <BoutonAction action={actionAnnuler.bind(null, email.id, email.clientId)} enCours="Annulation…">Annuler ce brouillon</BoutonAction>
                  </div>
                )}
              </div>
            </Carte>
          )}
        </div>
      </div>

      {renvois.length > 0 && (
        <Carte titre={`Renvois (${renvois.length})`}>
          <ListeEmails emails={renvois} avecClient={false} vide="" />
        </Carte>
      )}
    </div>
  );
}
