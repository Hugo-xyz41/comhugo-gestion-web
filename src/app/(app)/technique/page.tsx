import type { Metadata } from "next";
import Link from "next/link";
import { FileWarning, ShieldAlert, Wrench } from "lucide-react";
import { FormulaireClePagespeed } from "@/components/fiches/formulaire-seo";
import { Bandeau, Carte, TitrePage, Vide } from "@/components/page";
import { ListeAlertes, PastilleNiveau } from "@/components/technique";
import { exigerSession } from "@/lib/auth/requete";
import { db } from "@/lib/db";
import { dernierControle, etatFailles, listerInterventions } from "@/lib/metier/technique";
import { actionCleWordfence, actionRetirerCleWordfence } from "./actions";
import { formaterHorodatage } from "@/lib/metier/validation";

export const metadata: Metadata = { title: "Interventions techniques — COM'HUGO GESTION WEB" };

export default async function PageTechnique() {
  await exigerSession();
  const [liste, controle, failles] = await Promise.all([listerInterventions(db(), { avecFichesVides: true }), dernierControle(db()), etatFailles(db())]);
  const interventions = liste.filter((i) => i.alertes.some((a) => a.code !== "fiche_vide"));
  const vides = liste.filter((i) => i.alertes.every((a) => a.code === "fiche_vide"));
  const compte = (n: "urgent" | "attention") => interventions.filter((i) => i.alertes[0].niveau === n).length;
  const tuiles = [
    { titre: "Urgentes", valeur: compte("urgent"), classe: compte("urgent") ? "bg-signal ring-signal" : "bg-white/[0.07] ring-white/15" },
    { titre: "À surveiller", valeur: compte("attention"), classe: compte("attention") ? "bg-amber-500 text-encre ring-amber-500" : "bg-white/[0.07] ring-white/15" },
    { titre: "Fiches à remplir", valeur: vides.length, classe: "bg-white/[0.07] ring-white/15" },
  ];
  return (
    <div className="space-y-8">
      <TitrePage titre="Interventions techniques">
        Sites actifs dont la fiche technique signale un point à traiter, les plus urgents d&apos;abord. Calculé à partir de vos fiches et du contrôle
        automatique de chaque nuit ; aucun e-mail n&apos;est envoyé.
        <span className="mt-1 block text-[13px] text-encre-45">
          {controle ? `Dernier contrôle automatique : ${formaterHorodatage(controle.debut)}${controle.statut === "echec" ? " (échec)" : controle.statut === "en_cours" ? " (en cours)" : ""}` : "Le premier contrôle automatique aura lieu cette nuit (ou ce matin)."}
        </span>
      </TitrePage>

      <Bandeau ton="sombre" className="-mt-8 sm:-mt-10">
        <ul className="grid gap-3 sm:grid-cols-3">
          {tuiles.map((t) => (
            <li key={t.titre} className={`rounded-2xl p-4 ring-1 ${t.classe}`}>
              <p className="text-[13px] font-semibold opacity-85">{t.titre}</p>
              <p className="mt-1 text-4xl font-bold">{t.valeur}</p>
            </li>
          ))}
        </ul>
      </Bandeau>

      {interventions.length === 0 ? (
        <Vide>Aucune intervention à prévoir.</Vide>
      ) : (
        <section aria-label="Interventions">
          <h2 className="mb-4 flex items-center gap-3 text-xl font-bold tracking-tight">
            <span className="inline-flex size-10 items-center justify-center rounded-xl bg-encre text-white" aria-hidden="true"><Wrench className="size-5" /></span>
            À traiter
            <span className="rounded-full bg-surface px-2.5 py-0.5 text-sm font-bold ring-1 ring-filet">{interventions.length}</span>
          </h2>
        <ul className="grid items-start gap-5 xl:grid-cols-2 2xl:grid-cols-3">
          {interventions.map((i) => (
            <li key={i.siteId}
              className={`rounded-3xl border border-t-4 border-filet bg-surface p-5 shadow-[0_2px_8px_rgb(17_0_32/0.06)] sm:p-6 ${i.alertes[0].niveau === "urgent" ? "border-t-signal" : i.alertes[0].niveau === "attention" ? "border-t-amber-500" : "border-t-filet"}`}>
              <div className="mb-3 flex flex-wrap items-center gap-3">
                <PastilleNiveau niveau={i.alertes[0].niveau} />
                <Link href={`/sites/${i.siteId}`} className="text-[17px] font-bold hover:underline">{i.siteNom}</Link>
                <Link href={`/clients/${i.clientId}`} className="text-sm text-encre-45 hover:text-encre">{i.clientNom}</Link>
              </div>
              <ListeAlertes alertes={i.alertes.filter((a) => a.code !== "fiche_vide")} />
            </li>
          ))}
        </ul>
        </section>
      )}
      {vides.length > 0 && (
        <Bandeau ton="teinte">
          <h2 className="mb-4 flex items-center gap-3 text-xl font-bold tracking-tight">
            <span className="inline-flex size-10 items-center justify-center rounded-xl bg-encre text-white" aria-hidden="true"><FileWarning className="size-5" /></span>
            Fiches techniques à remplir
            <span className="rounded-full bg-surface px-2.5 py-0.5 text-sm font-bold ring-1 ring-filet">{vides.length}</span>
          </h2>
          <ul className="flex flex-wrap gap-2 text-sm">
            {vides.map((i) => (
              <li key={i.siteId}>
                <Link href={`/sites/${i.siteId}`} className="inline-flex h-10 items-center rounded-full border border-filet bg-surface px-4 font-semibold hover:border-encre/40">{i.siteNom}</Link>
              </li>
            ))}
          </ul>
        </Bandeau>
      )}
      <Carte id="failles" titre="Failles connues des extensions (Wordfence)">
        <div className="grid gap-6 lg:grid-cols-2">
          <div className="space-y-3 text-sm text-encre-70">
            <p className="flex items-start gap-2">
              <ShieldAlert aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-signal" />
              Chaque nuit, l&apos;application compare les extensions de vos sites à la base publique des failles de sécurité de Wordfence. Une
              extension dont la version installée a une faille connue apparaît ici, sur la fiche du site, dans la tournée de maintenance et dans le
              rapport du matin (en urgent si la faille est grave).
            </p>
            <p className="font-semibold text-encre">
              {!failles.configuree
                ? "Pas encore actif : il faut une clé Wordfence (gratuite)."
                : failles.erreur
                  ? `Dernier essai en échec (${formaterHorodatage(failles.erreurLe!)}) : ${failles.erreur}.`
                  : failles.releveLe
                    ? `Dernier relevé : ${formaterHorodatage(failles.releveLe)} — ${failles.nombre ?? 0} faille(s) connue(s) concernant vos extensions (toutes versions).`
                    : "Clé enregistrée : premier relevé au prochain contrôle de nuit."}
            </p>
            <ol className="list-decimal space-y-1 pl-5">
              <li>Créez un compte gratuit sur wordfence.com (avec votre adresse e-mail habituelle).</li>
              <li>Dans votre compte : <strong>Integrations</strong> › <strong>Wordfence Intelligence</strong> › créer une clé d&apos;API.</li>
              <li>Copiez la clé (elle n&apos;est affichée qu&apos;une fois) et collez-la ici.</li>
            </ol>
            <p className="text-[12.5px] text-encre-45">Données : Wordfence Intelligence (Defiant Inc.), utilisées dans le cadre de leurs conditions d&apos;utilisation gratuites.</p>
          </div>
          <FormulaireClePagespeed action={actionCleWordfence} retirer={actionRetirerCleWordfence} configuree={failles.configuree}
            libelle="Clé d'API Wordfence" aide="Elle est chiffrée et ne sera plus jamais affichée." />
        </div>
      </Carte>
    </div>
  );
}
