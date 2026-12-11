import { libelleEnvironnement, ENVIRONNEMENTS, type Environnement } from "@/lib/env";

export const dynamic = "force-dynamic";

function environnementCourant(): Environnement | null {
  const valeur = process.env.APP_ENV;
  return (ENVIRONNEMENTS as readonly string[]).includes(valeur ?? "") ? (valeur as Environnement) : null;
}

/**
 * Page d'attente de l'étape 0 : aucune donnée, aucun bouton.
 * Elle sera remplacée par l'écran de connexion à la phase 1.
 */
export default function Accueil() {
  const env = environnementCourant();
  return (
    <main className="mx-auto flex min-h-dvh max-w-3xl flex-col justify-between px-6 py-10 sm:px-10 sm:py-16">
      <header className="flex items-center justify-between gap-4">
        <p className="text-sm font-semibold tracking-[0.18em] text-encre">
          COM&apos;HUGO <span className="text-signal">·</span> GESTION WEB
        </p>
        {env && env !== "production" && (
          <span className="rounded-full border border-signal px-3 py-1 text-xs font-medium text-signal">
            {libelleEnvironnement(env)}
          </span>
        )}
      </header>

      <section className="py-16">
        <span className="mb-8 block h-1 w-12 bg-signal" aria-hidden="true" />
        <h1 className="text-4xl font-semibold leading-tight tracking-tight sm:text-5xl">
          Les fondations sont en place.
        </h1>
        <p className="mt-6 max-w-xl text-lg leading-relaxed text-encre-70">
          L&apos;application est en cours de construction. L&apos;espace de gestion des sites, des prestations et
          des renouvellements ouvrira avec la phase 1, derrière une connexion sécurisée.
        </p>
      </section>

      <footer className="border-t border-filet pt-6 text-sm text-encre-45">
        Com&apos;Hugo — Hugo Leroy
      </footer>
    </main>
  );
}
