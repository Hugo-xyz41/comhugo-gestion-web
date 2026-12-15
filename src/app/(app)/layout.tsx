import Link from "next/link";
import { BadgeEnvironnement } from "@/components/badge-environnement";
import { ICONES, Picto } from "@/components/icones";
import { Navigation, NavigationCompte } from "@/components/navigation";
import { RechercheRapide } from "@/components/recherche-rapide";
import { exigerSession } from "@/lib/auth/requete";
import { actionDeconnexion, actionRechercher } from "./actions";

// Pages calculées à chaque visite (session, base de données) : jamais précalculées à la compilation.
export const dynamic = "force-dynamic";

/** Espace connecté : toute page placée ici exige une session complète (mot de passe + code). */
export default async function MiseEnPageApplication({ children }: { children: React.ReactNode }) {
  const session = await exigerSession();
  return (
    <div className="zone-application min-h-dvh">
      <div className="bg-encre text-[13px]">
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-(--gouttiere) py-1.5">
          <span className="truncate text-white/50" title="Compte connecté">{session.email}</span>
          <nav aria-label="Réglages et compte" className="flex flex-wrap items-center gap-1">
            <NavigationCompte />
            <span className="mx-1 h-3.5 w-px bg-white/20" aria-hidden="true" />
            <form action={actionDeconnexion}>
              <button type="submit" className="inline-flex items-center gap-1.5 rounded px-2 py-1 text-white/70 transition hover:text-white">
                <Picto icone={ICONES.deconnexion} className="size-3.5" />
                Se déconnecter
              </button>
            </form>
          </nav>
        </div>
      </div>
      <header className="border-b-2 border-encre/15 bg-surface shadow-[0_1px_3px_rgb(17_0_32/0.06)]">
        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 px-(--gouttiere) py-4">
          <div className="flex items-center gap-4">
            <Link href="/" className="flex items-center gap-3 text-sm font-semibold tracking-[0.18em] text-encre">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/logo-comhugo.png" alt="Com'Hugo" width={44} height={44} className="size-11 rounded-lg" />
              <span className="hidden sm:inline">COM&apos;HUGO <span className="text-signal">·</span> GESTION WEB</span>
            </Link>
            <BadgeEnvironnement />
            <RechercheRapide rechercher={actionRechercher} />
          </div>
          <nav aria-label="Menu principal" className="flex flex-wrap items-center gap-1 text-sm">
            <Navigation />
          </nav>
        </div>
      </header>
      <main className="px-(--gouttiere) pt-(--haut) pb-16 sm:pb-20">{children}</main>
    </div>
  );
}
