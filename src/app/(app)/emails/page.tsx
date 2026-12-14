import type { Metadata } from "next";
import Link from "next/link";
import { ICONES, Picto } from "@/components/icones";
import { ListeEmails } from "@/components/liste-emails";
import { Alerte } from "@/components/formulaire";
import { LienBouton, TitrePage } from "@/components/page";
import { exigerSession } from "@/lib/auth/requete";
import { db } from "@/lib/db";
import { compterEmails, LIMITE_EMAILS, lireReglagesSmtp, listerEmails, VUES_EMAILS, type VueEmails } from "@/lib/metier/emails";

export const metadata: Metadata = { title: "E-mails — COM'HUGO GESTION WEB" };

type Proprietes = { searchParams: Promise<Record<string, string | string[] | undefined>> };
const premier = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
const lienFiltre = (actif: boolean) =>
  `rounded-md px-3 py-1.5 text-sm font-medium transition ${actif ? "bg-encre text-white" : "text-encre-70 hover:bg-fond hover:text-encre"}`;

export default async function PageEmails({ searchParams }: Proprietes) {
  await exigerSession();
  const parametres = await searchParams;
  const vueSaisie = premier(parametres.vue);
  const vue: VueEmails = vueSaisie in VUES_EMAILS ? (vueSaisie as VueEmails) : "tous";
  const recherche = premier(parametres.q).slice(0, 100);
  const [emails, comptes, smtp] = await Promise.all([listerEmails(db(), { vue, recherche }), compterEmails(db()), lireReglagesSmtp(db())]);
  const lien = (v: VueEmails) => `/emails?${new URLSearchParams({ ...(v !== "tous" && { vue: v }), ...(recherche && { q: recherche }) })}`;

  return (
    <>
      <TitrePage
        titre="E-mails"
        actions={
          <>
            <LienBouton href="/emails/automatiques" variante="secondaire">E-mails automatiques</LienBouton>
            <LienBouton href="/emails/modeles" variante="discret">Modèles</LienBouton>
            <LienBouton href="/emails/signature" variante="discret">Signature</LienBouton>
            <LienBouton href="/emails/reglages" variante="discret">Réglages d&apos;envoi</LienBouton>
            <LienBouton href="/emails/nouveau">Écrire un e-mail</LienBouton>
          </>
        }
      >
        Tous les e-mails envoyés depuis l&apos;application, avec leur date et leur destinataire. Un e-mail ne part que lorsque vous cliquez sur
        « Envoyer » et confirmez. Pour renvoyer un message à un client qui ne l&apos;a pas reçu, ouvrez-le puis cliquez sur « Renvoyer ».
      </TitrePage>

      {!smtp?.motDePasseEnregistre && (
        <div className="mb-5">
          <Alerte type="info">
            La messagerie d&apos;envoi n&apos;est pas encore réglée : vous pouvez préparer des brouillons, mais pas les envoyer.{" "}
            <Link href="/emails/reglages" className="font-semibold underline decoration-signal underline-offset-4">Régler l&apos;envoi</Link>
          </Alerte>
        </div>
      )}

      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <nav aria-label="Vue" className="flex flex-wrap gap-1">
          {(Object.keys(VUES_EMAILS) as VueEmails[]).map((v) => {
            const nombre = v === "brouillons" ? comptes.brouillons : v === "problemes" ? comptes.problemes : 0;
            return (
              <Link key={v} href={lien(v)} className={lienFiltre(vue === v)} aria-current={vue === v ? "page" : undefined}>
                {VUES_EMAILS[v]}
                {nombre > 0 && <span className={`ml-1.5 rounded-full px-1.5 text-xs ${v === "problemes" ? "bg-signal text-white" : "bg-fond text-encre"}`}>{nombre}</span>}
              </Link>
            );
          })}
        </nav>
        <form role="search" className="flex w-full gap-2 sm:w-auto">
          {vue !== "tous" && <input type="hidden" name="vue" value={vue} />}
          <input name="q" defaultValue={recherche} placeholder="Destinataire, objet, client…" aria-label="Rechercher un e-mail"
            className="h-10 w-full rounded-lg border border-filet bg-surface px-3.5 text-[15px] outline-none focus:border-encre sm:w-72" />
          <button className="h-10 inline-flex items-center justify-center gap-2 rounded-lg bg-encre px-4 text-sm font-semibold text-white">
          <Picto icone={ICONES.recherche} />Rechercher</button>
        </form>
      </div>

      <ListeEmails emails={emails} vide={recherche ? "Aucun e-mail ne correspond à cette recherche." : "Aucun e-mail pour l'instant."} />
      {emails.length >= LIMITE_EMAILS && (
        <p className="mt-3 text-sm text-encre-45">Seuls les {LIMITE_EMAILS} plus récents sont affichés : affinez la recherche.</p>
      )}
    </>
  );
}
