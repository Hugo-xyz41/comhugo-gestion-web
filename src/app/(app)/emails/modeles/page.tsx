import type { Metadata } from "next";
import Link from "next/link";
import { CalendarClock, CircleCheckBig, Code, FileText, PenLine, TimerOff } from "lucide-react";
import { BoutonRetablirSignature, FormulaireSignature } from "@/components/fiches/formulaire-emails";
import { Bandeau, Carte, LienBouton, TitrePage, Vide } from "@/components/page";
import { exigerSession } from "@/lib/auth/requete";
import { db } from "@/lib/db";
import { composerMessage, remplirVariablesHtml, VARIABLES_MODELE, variablesExemple } from "@/lib/emails/format";
import { CODE_MODELE_EXPIREE, CODE_MODELE_MAJ, CODE_MODELE_RAPPEL, lireSignature, listerModeles, modelePropose, type Modele } from "@/lib/metier/emails";
import { TYPES_PRESTATION, type TypePrestation } from "@/lib/metier/libelles";
import { lireReglages } from "@/lib/metier/reglages";
import { formaterHorodatage } from "@/lib/metier/validation";
import { actionRetablirSignature, actionSignature } from "../actions";

export const metadata: Metadata = { title: "Modèles d'e-mails et signature — COM'HUGO GESTION WEB" };

const EXEMPLE_TEXTE =
  "Bonjour Marie,\n\nLe contrat de maintenance de votre site arrive à échéance le 15 janvier 2027.\nJe vous en propose le renouvellement pour une nouvelle année : répondez simplement à ce message pour me confirmer votre choix.\n\nJe reste disponible pour en parler.\n\nBien cordialement,\nHugo";

type Automatique = {
  cle: string;
  titre: string;
  quand: string;
  Icone: typeof CalendarClock;
  modele: Modele | null;
  types?: string[];
  etat: string;
  actif: boolean;
};

/** Carte d'un e-mail HTML qui part tout seul (ou par le bouton de la fiche d'un site), avec un aperçu réduit. */
function CarteAutomatique({ a }: { a: Automatique }) {
  return (
    <li className="flex flex-col overflow-hidden rounded-3xl bg-surface text-encre shadow-[0_10px_30px_rgb(0_0_0/0.25)]">
      <div className="flex items-start gap-3 border-b border-filet p-5">
        <span className="inline-flex size-11 shrink-0 items-center justify-center rounded-xl bg-encre text-white" aria-hidden="true"><a.Icone className="size-5" /></span>
        <div className="min-w-0">
          <h3 className="text-lg font-bold leading-tight">{a.titre}</h3>
          <p className="text-sm text-encre-70">{a.quand}</p>
          <span className={`mt-1.5 inline-flex rounded-full px-2.5 py-0.5 text-xs font-bold ${a.actif ? "bg-heberge text-white" : "bg-fond text-encre-70 ring-1 ring-filet"}`}>{a.etat}</span>
        </div>
      </div>
      {a.modele ? (
        <>
          <div className="relative h-72 overflow-hidden bg-fond" aria-hidden="true">
            <iframe title={`Aperçu : ${a.modele.nom}`} sandbox="" tabIndex={-1} srcDoc={remplirVariablesHtml(a.modele.corps, variablesExemple())}
              className="pointer-events-none absolute left-1/2 top-0 h-[900px] w-[640px] origin-top -translate-x-1/2 scale-[0.6] border-0 bg-white" />
            <span className="absolute inset-x-0 bottom-0 h-16 bg-linear-to-t from-surface to-transparent" />
          </div>
          <div className="flex flex-1 flex-col gap-3 p-5">
            <div className="text-sm">
              <p className="font-semibold">{a.modele.nom}</p>
              <p className="text-encre-70">Objet : {a.modele.objet}</p>
              {a.types && a.types.length > 0 && <p className="text-encre-70">Pour : {a.types.join(", ")}</p>}
              <p className="text-[12.5px] text-encre-45">Modifié le {formaterHorodatage(a.modele.modifieLe)}</p>
            </div>
            <div className="mt-auto flex flex-wrap gap-2">
              <LienBouton href={`/emails/nouveau?modele=${a.modele.id}`}>Envoyer</LienBouton>
              <LienBouton href={`/emails/modeles/${a.modele.id}`} variante="discret">Modifier le HTML</LienBouton>
            </div>
          </div>
        </>
      ) : (
        <p className="m-5 rounded-2xl bg-amber-50 px-4 py-3 text-sm font-semibold text-amber-950 ring-1 ring-amber-500">
          Aucun modèle HTML : cet e-mail ne peut pas partir. Créez un modèle HTML{a.cle === "fin" ? " relié au type de prestation" : ""}.
        </p>
      )}
    </li>
  );
}

export default async function PageModeles() {
  await exigerSession();
  const [modeles, reglages, signature] = await Promise.all([listerModeles(db()), lireReglages(db()), lireSignature(db())]);

  // Fin de contrat : pour chaque type de prestation, le modèle proposé ; seuls les modèles HTML partent automatiquement.
  const finContrat = new Map<string, { modele: Modele; types: string[] }>();
  for (const [type, libelle] of Object.entries(TYPES_PRESTATION)) {
    const m = modelePropose(modeles, type as TypePrestation);
    if (m?.format !== "html") continue;
    const deja = finContrat.get(m.id);
    if (deja) deja.types.push(libelle);
    else finContrat.set(m.id, { modele: m, types: [libelle] });
  }
  const paliers = reglages.paliersFinContrat.map((p) => `J-${p}`).join(", ");
  const automatiques: Automatique[] = [
    ...(finContrat.size
      ? [...finContrat.values()].map((f) => ({
          cle: "fin", titre: "Fin de contrat bientôt", quand: `${paliers} avant la fin, avec vous en copie`, Icone: CalendarClock, modele: f.modele, types: f.types,
          etat: reglages.finContratAuto ? "Envoi automatique activé" : "Envoi automatique désactivé", actif: reglages.finContratAuto,
        }))
      : [{ cle: "fin", titre: "Fin de contrat bientôt", quand: `${paliers} avant la fin`, Icone: CalendarClock, modele: null, etat: "Sans modèle", actif: false }]),
    {
      cle: "expiree", titre: "Maintenance expirée", quand: "30 jours après la fin d'un contrat de maintenance non renouvelé", Icone: TimerOff,
      modele: modeles.find((m) => m.code === CODE_MODELE_EXPIREE && m.format === "html") ?? null,
      etat: reglages.finContratAuto && reglages.expireeAuto ? "Envoi automatique activé" : "Envoi automatique désactivé", actif: reglages.finContratAuto && reglages.expireeAuto,
    },
    {
      cle: "maj", titre: "Site entièrement mis à jour", quand: "Quand vous confirmez le bouton en haut de la fiche d'un site", Icone: CircleCheckBig,
      modele: modeles.find((m) => m.code === CODE_MODELE_MAJ && m.format === "html") ?? null, etat: "Sur votre confirmation", actif: true,
    },
  ];
  const idsAuto = new Set(automatiques.map((a) => a.modele?.id).filter(Boolean));
  const autres = modeles.filter((m) => !idsAuto.has(m.id));
  const apercuSignature = composerMessage({ objet: "Aperçu", corps: EXEMPLE_TEXTE, signature: signature.html }).html;

  return (
    <div className="space-y-8">
      <TitrePage titre="Modèles d'e-mails et signature" fil={[{ href: "/emails", libelle: "E-mails" }]}
        actions={
          <>
            <LienBouton href="/emails/modeles/nouveau?format=html" variante="discret">Nouveau modèle HTML</LienBouton>
            <LienBouton href="/emails/modeles/nouveau">Nouveau modèle texte</LienBouton>
          </>
        }>
        Tous vos e-mails au même endroit : les e-mails <strong className="font-semibold text-encre">HTML</strong> (votre propre mise en page, envoyée telle quelle),
        les e-mails <strong className="font-semibold text-encre">en texte</strong> (rappels, devis, prospection : mis en page simplement, avec votre signature) et
        la <a href="#signature" className="font-semibold text-encre underline decoration-signal underline-offset-4">signature</a>.
      </TitrePage>

      <Bandeau ton="sombre" className="-mt-8 sm:-mt-10">
        <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-3 text-2xl font-bold tracking-tight">
              <span className="inline-flex size-11 items-center justify-center rounded-xl bg-signal" aria-hidden="true"><Code className="size-6" /></span>
              E-mails HTML automatiques
            </h2>
            <p className="mt-1 text-sm text-white/80">
              Ils partent au client avec vous en copie. Le nombre de jours s&apos;écrit tout seul avec <code className="rounded bg-white/10 px-1">{"{{delai_echeance}}"}</code> (« dans 90 jours », « demain »…).
            </p>
          </div>
          <Link href="/regles#fin-contrat" className="text-sm font-semibold underline decoration-signal underline-offset-4">Activer ou couper l&apos;envoi automatique</Link>
        </div>
        <ul className="grid items-stretch gap-5 md:grid-cols-2 xl:grid-cols-3">
          {automatiques.map((a) => <CarteAutomatique key={`${a.cle}-${a.modele?.id ?? "aucun"}`} a={a} />)}
        </ul>
      </Bandeau>

      <section aria-label="Autres modèles">
        <h2 className="mb-4 flex items-center gap-3 text-xl font-bold tracking-tight">
          <span className="inline-flex size-10 items-center justify-center rounded-xl bg-encre text-white" aria-hidden="true"><FileText className="size-5" /></span>
          E-mails que vous préparez et envoyez
          <span className="rounded-full bg-surface px-2.5 py-0.5 text-sm font-bold ring-1 ring-filet">{autres.length}</span>
        </h2>
        {autres.length === 0 ? (
          <Vide>Aucun autre modèle.</Vide>
        ) : (
          <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
            {autres.map((m) => (
              <li key={m.id} className="flex h-full flex-col gap-2 rounded-3xl border border-filet bg-surface p-5 shadow-[0_2px_8px_rgb(17_0_32/0.06)] transition hover:shadow-[0_10px_24px_rgb(17_0_32/0.12)]">
                <span className="flex flex-wrap gap-1.5">
                  <span className={`rounded-full px-2 py-0.5 text-xs font-bold ${m.format === "html" ? "bg-encre text-white" : "bg-fond text-encre-70 ring-1 ring-filet"}`}>
                    {m.format === "html" ? "HTML" : "Texte + signature"}
                  </span>
                  {m.code === CODE_MODELE_RAPPEL && <span className="rounded-full bg-fond px-2 py-0.5 text-xs font-semibold text-encre-70">rappels (par défaut)</span>}
                  {m.typePrestation && <span className="rounded-full bg-fond px-2 py-0.5 text-xs font-semibold text-encre-70">{TYPES_PRESTATION[m.typePrestation]}</span>}
                </span>
                <Link href={`/emails/modeles/${m.id}`} className="font-bold hover:underline">{m.nom}</Link>
                <span className="line-clamp-2 text-sm text-encre-70">Objet : {m.objet}</span>
                <span className="mt-auto pt-2 text-[12.5px] text-encre-45">Modifié le {formaterHorodatage(m.modifieLe)}</span>
                <span className="flex flex-wrap gap-2 border-t border-filet pt-3">
                  <LienBouton href={`/emails/nouveau?modele=${m.id}`}>Envoyer</LienBouton>
                  <LienBouton href={`/emails/modeles/${m.id}`} variante="discret">Modifier</LienBouton>
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <Bandeau ton="teinte" id="signature" className="scroll-mt-4">
        <h2 className="mb-1 flex items-center gap-3 text-xl font-bold tracking-tight">
          <span className="inline-flex size-10 items-center justify-center rounded-xl bg-encre text-white" aria-hidden="true"><PenLine className="size-5" /></span>
          Signature des e-mails en texte
        </h2>
        <p className="mb-5 text-sm text-encre-70">
          Ajoutée sous chaque e-mail écrit en texte (rappels, devis, prospection, e-mails libres). Les modèles HTML gardent leur propre signature.{" "}
          {signature.modifieLe ? `Dernière modification : ${formaterHorodatage(signature.modifieLe)}.` : "Signature d'origine (jamais modifiée)."}
        </p>
        <div className="grid items-start gap-8 xl:grid-cols-2">
          <div className="space-y-6">
            <Carte titre="Modifier la signature">
              <FormulaireSignature action={actionSignature} initial={signature.html} />
            </Carte>
            {signature.personnalisee && (
              <Carte titre="Revenir à la signature d'origine">
                <BoutonRetablirSignature action={actionRetablirSignature} />
              </Carte>
            )}
          </div>
          <Carte titre="Aperçu d'un e-mail en texte">
            <iframe title="Aperçu d'un e-mail avec la signature" sandbox="" srcDoc={apercuSignature} className="h-[560px] w-full rounded-lg border border-filet bg-white" />
          </Carte>
        </div>
      </Bandeau>

      <Carte titre="Variables disponibles dans les modèles">
        <p className="mb-3 text-sm text-encre-70">
          Écrivez-les entre doubles accolades, par exemple <code className="rounded bg-fond px-1">{"{{echeance}}"}</code>. Elles sont remplacées à la préparation du
          message ; une variable sans valeur disparaît.
        </p>
        <dl className="grid gap-x-6 gap-y-1.5 text-sm sm:grid-cols-[11rem_1fr]">
          {Object.entries(VARIABLES_MODELE).map(([nom, explication]) => (
            <div key={nom} className="contents">
              <dt><code className="rounded bg-fond px-1">{`{{${nom}}}`}</code></dt>
              <dd className="text-encre-70">{explication}</dd>
            </div>
          ))}
        </dl>
      </Carte>
    </div>
  );
}
