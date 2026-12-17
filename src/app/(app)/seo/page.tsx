import type { Metadata } from "next";
import Link from "next/link";
import { Gauge, Hourglass, KeyRound, LoaderCircle } from "lucide-react";
import { BoutonSeo, FormulaireClePagespeed, FormulaireSearchConsole } from "@/components/fiches/formulaire-seo";
import { BoutonRapport } from "@/components/fiches/formulaire-rapport";
import { etatSearchConsole, HEURE_SEARCH_CONSOLE, listerSearchConsole } from "@/lib/metier/search-console";
import { LogoSite } from "@/components/logo-site";
import { Bandeau, Carte, TitrePage, Vide } from "@/components/page";
import { Evolution, Note, PastilleNote } from "@/components/seo";
import { exigerSession } from "@/lib/auth/requete";
import { db } from "@/lib/db";
import type { TypeSite } from "@/lib/metier/libelles";
import { CAMPAGNES_SEO, lireReglages } from "@/lib/metier/reglages";
import { etatClePagespeed, etatFile, LIMITE_PAGES, listerSitesSeo } from "@/lib/metier/seo";
import { etatCleIA, LIMITE_PAGES_APPROFONDI } from "@/lib/metier/audit-approfondi";
import { formaterHorodatage } from "@/lib/metier/validation";
import { actionActualiserSearchConsole, actionAuditer, actionCampagne, actionClePagespeed, actionCompteSearchConsole, actionRetirerCle, actionRetirerSearchConsole, actionCleIA, actionRetirerCleIA } from "./actions";

export const metadata: Metadata = { title: "Audits SEO — COM'HUGO GESTION WEB" };

export default async function PageSeo() {
  await exigerSession();
  const [sites, file, cle, reglages, gsc, gscSites, cleIA] = await Promise.all([listerSitesSeo(db()), etatFile(db()), etatClePagespeed(db()), lireReglages(db()), etatSearchConsole(db()), listerSearchConsole(db()), etatCleIA(db())]);
  const audites = sites.filter((s) => s.dernier?.statut === "termine");
  const notes = audites.map((s) => s.dernier!.notes.globale).filter((n): n is number => n !== null);
  const moyenne = notes.length ? Math.round(notes.reduce((t, n) => t + n, 0) / notes.length) : null;
  const bons = notes.filter((n) => n >= 80).length;
  const moyens = notes.filter((n) => n >= 50 && n < 80).length;
  const faibles = notes.filter((n) => n < 50).length;
  return (
    <div className="space-y-8">
      <TitrePage titre="Audits SEO" actions={sites.length > 0 && <BoutonSeo action={actionCampagne} enCours="Ajout à la file…">Auditer tous les sites</BoutonSeo>}>
        Chaque audit lit jusqu&apos;à {LIMITE_PAGES} pages du site, une par seconde, en respectant son fichier robots.txt, puis note la technique, l&apos;éditorial et la
        performance sur 100. Ce qui n&apos;a pas pu être contrôlé est marqué « non vérifié », jamais supposé.{" "}
        Campagne automatique : <strong className="font-semibold text-encre">{CAMPAGNES_SEO[reglages.campagneSeo].toLowerCase()}</strong>{" "}
        (<Link href="/regles#seo" className="underline decoration-signal underline-offset-4">modifier</Link>).
      </TitrePage>

      <Bandeau ton="sombre" className="-mt-8 sm:-mt-10">
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
          <div className="rounded-2xl bg-white/[0.07] p-4 ring-1 ring-white/15">
            <p className="text-[13px] font-semibold uppercase tracking-wider text-white/70">Note moyenne</p>
            <p className="mt-1 text-4xl font-bold" style={{ color: moyenne === null ? undefined : couleurClaire(moyenne) }}>{moyenne ?? "–"}<span className="text-lg text-white/60">/100</span></p>
          </div>
          <div className="rounded-2xl bg-white/[0.07] p-4 ring-1 ring-white/15">
            <p className="text-[13px] font-semibold uppercase tracking-wider text-white/70">Sites audités</p>
            <p className="mt-1 text-4xl font-bold">{audites.length}<span className="text-lg text-white/60"> / {sites.length}</span></p>
          </div>
          <div className="rounded-2xl bg-white/[0.07] p-4 ring-1 ring-white/15 sm:col-span-2 xl:col-span-1">
            <p className="text-[13px] font-semibold uppercase tracking-wider text-white/70">Répartition</p>
            <p className="mt-2 flex flex-wrap gap-2 text-sm font-bold">
              <span className="rounded-full bg-heberge px-3 py-1">{bons} bon{bons > 1 ? "s" : ""}</span>
              <span className="rounded-full bg-amber-500 px-3 py-1 text-encre">{moyens} moyen{moyens > 1 ? "s" : ""}</span>
              <span className="rounded-full bg-signal px-3 py-1">{faibles} faible{faibles > 1 ? "s" : ""}</span>
            </p>
          </div>
          <div className={`rounded-2xl p-4 ring-1 ring-white/15 ${file.enAttente > 0 || file.enCours > 0 ? "bg-white text-encre" : "bg-white/[0.07]"}`}>
            <p className={`text-[13px] font-semibold uppercase tracking-wider ${file.enAttente > 0 || file.enCours > 0 ? "text-encre-70" : "text-white/70"}`}>File d&apos;attente</p>
            {file.enAttente > 0 || file.enCours > 0 ? (
              <p className="mt-1 flex items-center gap-2 text-lg font-bold">
                <LoaderCircle aria-hidden="true" className="size-5 animate-spin text-signal" />
                {file.enCours > 0 ? "Audit en cours" : "En attente"}{file.enAttente > 0 && ` · ${file.enAttente} en attente`}
              </p>
            ) : (
              <p className="mt-1 text-lg font-bold">Rien en cours</p>
            )}
            {(file.enAttente > 0 || file.enCours > 0) && <p className="text-[12px] text-encre-70">Rechargez la page pour suivre l&apos;avancement.</p>}
          </div>
          <div className="rounded-2xl bg-white/[0.07] p-4 ring-1 ring-white/15">
            <p className="text-[13px] font-semibold uppercase tracking-wider text-white/70">Connexions Google</p>
            <p className="mt-2 flex flex-wrap gap-2 text-[13px] font-bold">
              <a href="#pagespeed" className={`rounded-full px-3 py-1 ${cle.configuree ? "bg-heberge" : "bg-amber-500 text-encre"}`}>PageSpeed {cle.configuree ? "✓" : "à régler"}</a>
              <a href="#search-console" className={`rounded-full px-3 py-1 ${gsc.configuree ? "bg-heberge" : "bg-amber-500 text-encre"}`}>Search Console {gsc.configuree ? "✓" : "à régler"}</a>
            </p>
          </div>
        </div>
      </Bandeau>

      {!cle.configuree && (
        <p className="flex items-start gap-2 rounded-2xl border border-amber-500 bg-amber-50 px-5 py-4 text-sm text-amber-950">
          <KeyRound aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
          Sans clé Google PageSpeed, la performance (vitesse, Core Web Vitals, images) reste « non vérifiée ». Ajoutez la clé en bas de page.
        </p>
      )}

      {sites.length === 0 ? (
        <Vide>Aucun site actif à auditer.</Vide>
      ) : (
        <section aria-label="Sites">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <h2 className="flex items-center gap-3 text-xl font-bold tracking-tight">
              <span className="inline-flex size-10 items-center justify-center rounded-xl bg-encre text-white" aria-hidden="true"><Gauge className="size-5" /></span>
              Sites
              <span className="rounded-full bg-surface px-2.5 py-0.5 text-sm font-bold ring-1 ring-filet">{sites.length}</span>
            </h2>
            <p className="text-[13px] text-encre-70">T : technique · É : éditorial · P : performance. Vert : 80 et plus ; orange : 50 à 79 ; rouge : moins de 50 ; « – » : non vérifié.</p>
          </div>
          <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
            {sites.map((s) => {
              const d = s.dernier;
              const fait = d?.statut === "termine";
              return (
                <li key={s.siteId} className="flex flex-col gap-4 rounded-3xl border border-filet bg-surface p-5 shadow-[0_2px_8px_rgb(17_0_32/0.06)] transition hover:shadow-[0_10px_24px_rgb(17_0_32/0.12)]">
                  <div className="flex min-w-0 items-center gap-3">
                    <LogoSite site={{ id: s.siteId, nom: s.nom, logo: s.logo, type_site: s.typeSite as TypeSite | null }} taille={48} />
                    <div className="min-w-0">
                      <Link href={`/sites/${s.siteId}#seo`} className="block truncate text-[17px] font-bold hover:underline hover:decoration-signal hover:underline-offset-4">{s.nom}</Link>
                      <p className="truncate text-sm text-encre-70">{s.clientNom}</p>
                    </div>
                  </div>
                  {fait ? (
                    <Link href={`/seo/${d!.id}`} className="flex items-center gap-4 rounded-2xl bg-fond/60 p-3 transition hover:bg-fond" aria-label={`Voir l'audit de ${s.nom}`}>
                      <Note valeur={d!.notes.globale} taille={72} />
                      <span className="space-y-1.5">
                        <Evolution avant={s.precedent?.notes.globale} apres={d!.notes.globale} />
                        <span className="flex items-center gap-1 text-xs font-semibold text-encre-70">
                          T <PastilleNote valeur={d!.notes.technique} titre="Technique" /> É <PastilleNote valeur={d!.notes.editorial} titre="Éditorial" /> P <PastilleNote valeur={d!.notes.performance} titre="Performance" />
                        </span>
                      </span>
                    </Link>
                  ) : (
                    <div className="grid place-items-center rounded-2xl border-2 border-dashed border-filet p-5 text-center text-sm font-semibold text-encre-70">
                      {s.enFile ? (
                        <span className="inline-flex items-center gap-1.5 text-encre"><Hourglass aria-hidden="true" className="size-4" />{s.enFile === "en_cours" ? "Audit en cours…" : "En attente"}</span>
                      ) : d?.statut === "echec" ? (
                        <Link href={`/seo/${d.id}`} className="text-signal underline underline-offset-4">Dernier audit en échec</Link>
                      ) : (
                        "Jamais audité"
                      )}
                    </div>
                  )}
                  <div className="mt-auto flex flex-wrap items-center justify-between gap-2 border-t border-filet pt-3">
                    <span className="text-[12px] text-encre-45">{d && fait ? `Audit du ${formaterHorodatage(d.fin ?? d.demandeLe)}` : ""}</span>
                    {!s.enFile && <BoutonSeo action={actionAuditer.bind(null, s.siteId)} enCours="Ajout…" variante="discret">{d ? "Relancer l'audit" : "Lancer l'audit"}</BoutonSeo>}
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <Bandeau ton="teinte">
        <h2 className="mb-5 flex items-center gap-3 text-xl font-bold tracking-tight">
          <span className="inline-flex size-10 items-center justify-center rounded-xl bg-encre text-white" aria-hidden="true"><KeyRound className="size-5" /></span>
          Connexions Google
        </h2>
        <div className="grid items-start gap-6 xl:grid-cols-2">
      <Carte titre="Clé Google PageSpeed Insights" id="pagespeed" icone={KeyRound}>
        <div className="mb-5 space-y-2 text-sm leading-relaxed text-encre-70">
          <p>
            {cle.configuree
              ? <>Clé enregistrée{cle.modifieeLe ? ` le ${formaterHorodatage(cle.modifieeLe)}` : ""} (chiffrée, jamais réaffichée). Elle sert aux mesures de vitesse de la page d&apos;accueil, sur mobile.</>
              : "Aucune clé : les mesures de performance ne sont pas faites."}
          </p>
          <details className="rounded-lg bg-fond px-4 py-3">
            <summary className="cursor-pointer font-semibold text-encre">Comment créer la clé (gratuit, 5 minutes)</summary>
            <ol className="mt-2 list-decimal space-y-1 pl-5">
              <li>Ouvrez console.cloud.google.com avec votre compte Google et créez un projet (par exemple « Com&apos;Hugo audits »).</li>
              <li>Menu « API et services › Bibliothèque » : cherchez « PageSpeed Insights API » et cliquez sur « Activer ».</li>
              <li>« API et services › Identifiants » : « Créer des identifiants › Clé API ».</li>
              <li>Cliquez sur la clé, « Restrictions relatives aux API » : cochez seulement « PageSpeed Insights API », puis « Enregistrer ».</li>
              <li>Copiez la clé et collez-la ci-dessous.</li>
            </ol>
          </details>
        </div>
        <FormulaireClePagespeed action={actionClePagespeed} retirer={actionRetirerCle} configuree={cle.configuree} />
      </Carte>

      <Carte titre="Clé IA Claude (audits approfondis)" id="cle-ia" icone={KeyRound}>
        <div className="mb-5 space-y-2 text-sm leading-relaxed text-encre-70">
          <p>
            {cleIA.configuree
              ? <>Clé enregistrée{cleIA.modifieeLe ? ` le ${formaterHorodatage(cleIA.modifieeLe)}` : ""} (chiffrée, jamais réaffichée). Le bouton « Lancer l&apos;audit approfondi » est sur la fiche de chaque site, carte « Audit approfondi (IA) ».</>
              : "Aucune clé : l'audit approfondi (rapport complet avec cases à cocher) n'est pas disponible."}
          </p>
          <p>
            L&apos;audit approfondi lit jusqu&apos;à {LIMITE_PAGES_APPROFONDI} pages du site, fait des contrôles automatiques, puis envoie le contenu <strong>public</strong> des pages à l&apos;IA Claude (Anthropic)
            pour repérer fautes, incohérences et pistes d&apos;amélioration. Aucune donnée client ni mot de passe n&apos;est envoyé. Coût indicatif : 0,30 à 1 $ par audit, facturé sur votre compte Anthropic.
          </p>
          <details className="rounded-lg bg-fond px-4 py-3">
            <summary className="cursor-pointer font-semibold text-encre">Comment créer la clé (10 minutes)</summary>
            <ol className="mt-2 list-decimal space-y-1 pl-5">
              <li>Ouvrez console.anthropic.com et créez un compte (distinct de claude.ai), puis activez la double authentification.</li>
              <li>« Billing » : ajoutez un moyen de paiement et un petit crédit (par exemple 10 $).</li>
              <li>« Limits » : fixez une limite de dépense mensuelle (par exemple 20 $), par sécurité.</li>
              <li>« API keys » : « Create key », nommez-la « Gestor audits », copiez-la (elle commence par « sk-ant- ») et collez-la ci-dessous.</li>
              <li>Ne la gardez nulle part ailleurs : en cas de perte, créez-en une nouvelle et supprimez l&apos;ancienne.</li>
            </ol>
          </details>
        </div>
        <FormulaireClePagespeed action={actionCleIA} retirer={actionRetirerCleIA} configuree={cleIA.configuree} libelle="Clé d'API Anthropic"
          aide="Collez la clé créée sur console.anthropic.com (elle commence par « sk-ant- »). Elle est chiffrée et ne sera plus jamais affichée." />
      </Carte>

      <Carte titre="Google Search Console" id="search-console" icone={KeyRound}
        actions={gsc.configuree && <BoutonRapport action={actionActualiserSearchConsole.bind(null, null)} enCours="Actualisation…" variante="discret">Actualiser maintenant</BoutonRapport>}>
        <div className="mb-5 space-y-3 text-sm leading-relaxed text-encre-70">
          <p>
            {gsc.configuree ? (
              <>
                Reliée par le compte de service <strong className="select-all font-semibold text-encre">{gsc.email}</strong>
                {gsc.modifieeLe ? ` depuis le ${formaterHorodatage(gsc.modifieeLe)}` : ""} (lecture seule, clé chiffrée). Recherches Google (28 jours) et sitemaps
                de chaque site, actualisés chaque jour à partir de {HEURE_SEARCH_CONSOLE} h ; visibles sur la fiche de chaque site et dans le PDF d&apos;audit.
              </>
            ) : (
              "Non reliée : les recherches Google (clics, impressions, position, requêtes) et l'état des sitemaps ne sont pas récupérés."
            )}
          </p>
          <details className="rounded-lg bg-fond px-4 py-3">
            <summary className="cursor-pointer font-semibold text-encre">Comment relier la Search Console (10 minutes)</summary>
            <ol className="mt-2 list-decimal space-y-1 pl-5">
              <li>Sur console.cloud.google.com, ouvrez le même projet que pour la clé PageSpeed.</li>
              <li>« API et services › Bibliothèque » : cherchez « Google Search Console API », puis « Activer ».</li>
              <li>« IAM et administration › Comptes de service » : « Créer un compte de service », nom « comhugo-search-console », « OK » (aucun rôle à donner).</li>
              <li>Ouvrez ce compte, onglet « Clés » : « Ajouter une clé › Créer une clé › JSON ». Un fichier .json est téléchargé.</li>
              <li>Ouvrez ce fichier avec TextEdit, copiez tout, collez-le ci-dessous et cliquez sur « Relier ». Puis supprimez le fichier du Mac (et videz la corbeille).</li>
              <li>Dans search.google.com/search-console, pour chaque site : « Paramètres › Utilisateurs et autorisations › Ajouter un utilisateur », collez l&apos;adresse du compte de service (affichée ici une fois relié), autorisation « Restreint ».</li>
            </ol>
          </details>
        </div>
        <FormulaireSearchConsole action={actionCompteSearchConsole} retirer={actionRetirerSearchConsole} configuree={gsc.configuree} />
        {gsc.configuree && gscSites.length > 0 && (
          <ul className="mt-6 divide-y divide-filet border-t border-filet text-sm">
            {gscSites.map((g) => (
              <li key={g.siteId} className="flex flex-wrap items-baseline justify-between gap-2 py-2.5">
                <Link href={`/sites/${g.siteId}#search-console`} className="font-semibold hover:underline">{g.siteNom}</Link>
                <span className={g.propriete && !g.erreur ? "text-encre-70" : "text-amber-800"}>
                  {g.actualiseLe === null ? "pas encore actualisé" : g.erreur ? g.erreur : `${g.propriete} · ${g.clics ?? 0} clic${(g.clics ?? 0) > 1 ? "s" : ""} en 28 jours`}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Carte>
        </div>
      </Bandeau>
    </div>
  );
}

/** Couleur d'une note lisible sur fond sombre. */
const couleurClaire = (n: number) => (n >= 80 ? "#4ade80" : n >= 50 ? "#fbbf24" : "#ff6b78");
