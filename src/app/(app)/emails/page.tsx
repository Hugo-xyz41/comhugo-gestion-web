import type { Metadata } from "next";
import Link from "next/link";
import { Bot, PenLine } from "lucide-react";
import { ICONES, Picto } from "@/components/icones";
import { ListeEmails } from "@/components/liste-emails";
import { Alerte } from "@/components/formulaire";
import { Bandeau, LienBouton, TitrePage } from "@/components/page";
import { exigerSession } from "@/lib/auth/requete";
import { db } from "@/lib/db";
import { compterEmails, LIMITE_EMAILS, lireReglagesSmtp, listerEmails, VUES_EMAILS, type VueEmails } from "@/lib/metier/emails";
import { FormulaireRecherche } from "@/components/recherche-dynamique";

export const metadata: Metadata = { title: "E-mails — COM'HUGO GESTION WEB" };

type Proprietes = { searchParams: Promise<Record<string, string | string[] | undefined>> };
const premier = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
const lienFiltre = (actif: boolean) =>
  `rounded-xl px-4 py-2 text-sm font-semibold transition ${actif ? "bg-encre text-white shadow-sm" : "text-encre-70 hover:bg-fond hover:text-encre"}`;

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
            <LienBouton href="/emails/modeles" variante="discret">Modèles et signature</LienBouton>
            <LienBouton href="/emails/reglages" variante="discret">Réglages d&apos;envoi</LienBouton>
            <LienBouton href="/emails/nouveau">Écrire un e-mail</LienBouton>
          </>
        }
      >
        Tous les e-mails envoyés depuis l&apos;application, avec leur date et leur destinataire. Un e-mail ne part que lorsque vous cliquez sur
        « Envoyer » et confirmez. Pour renvoyer un message à un client qui ne l&apos;a pas reçu, ouvrez-le puis cliquez sur « Renvoyer ».
      </TitrePage>

      <Bandeau ton="teinte" className="-mt-8 mb-8 py-5 sm:-mt-10 sm:py-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <nav aria-label="Vue" className="flex flex-wrap gap-1 rounded-2xl bg-surface p-1.5 shadow-sm ring-1 ring-filet">
            {(Object.keys(VUES_EMAILS) as VueEmails[]).map((v) => {
              const nombre = v === "brouillons" ? comptes.brouillons : v === "problemes" ? comptes.problemes : 0;
              return (
                <Link key={v} href={lien(v)} className={lienFiltre(vue === v)} aria-current={vue === v ? "page" : undefined}>
                  {VUES_EMAILS[v]}
                  {nombre > 0 && <span className={`ml-1.5 rounded-full px-1.5 text-xs font-bold ${v === "problemes" ? "bg-signal text-white" : "bg-amber-300 text-encre"}`}>{nombre}</span>}
                </Link>
              );
            })}
          </nav>
          <FormulaireRecherche className="flex w-full gap-2 sm:w-auto">
            {vue !== "tous" && <input type="hidden" name="vue" value={vue} />}
            <input name="q" defaultValue={recherche} placeholder="Destinataire, objet, client…" aria-label="Rechercher un e-mail"
              className="h-12 w-full rounded-xl border border-filet bg-surface px-4 text-[15px] shadow-sm outline-none focus:border-encre sm:w-96" />
            <button className="inline-flex h-12 items-center justify-center gap-2 rounded-xl bg-encre px-5 text-sm font-semibold text-white hover:bg-encre/90">
              <Picto icone={ICONES.recherche} />Rechercher</button>
          </FormulaireRecherche>
        </div>
      </Bandeau>

      {!smtp?.motDePasseEnregistre && (
        <div className="mb-5">
          <Alerte type="info">
            La messagerie d&apos;envoi n&apos;est pas encore réglée : vous pouvez préparer des brouillons, mais pas les envoyer.{" "}
            <Link href="/emails/reglages" className="font-semibold underline decoration-signal underline-offset-4">Régler l&apos;envoi</Link>
          </Alerte>
        </div>
      )}

      <p className="mb-3 flex flex-wrap items-center gap-x-5 gap-y-1 text-[13px] text-encre-70">
        <span className="inline-flex items-center gap-1.5"><span className="inline-flex size-6 items-center justify-center rounded-lg bg-encre text-white"><Bot aria-hidden="true" className="size-3.5" /></span>parti tout seul (fin de contrat, rapport, alerte)</span>
        <span className="inline-flex items-center gap-1.5"><span className="inline-flex size-6 items-center justify-center rounded-lg bg-fond ring-1 ring-filet"><PenLine aria-hidden="true" className="size-3.5" /></span>parti après votre clic (dont « site mis à jour »)</span>
      </p>
      <ListeEmails emails={emails} vide={recherche ? "Aucun e-mail ne correspond à cette recherche." : "Aucun e-mail pour l'instant."} />
      {emails.length >= LIMITE_EMAILS && (
        <p className="mt-3 text-sm text-encre-45">Seuls les {LIMITE_EMAILS} plus récents sont affichés : affinez la recherche.</p>
      )}
    </>
  );
}
