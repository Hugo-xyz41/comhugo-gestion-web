import Link from "next/link";
import { BadgeEnvironnement } from "@/components/badge-environnement";
import { exigerSession } from "@/lib/auth/requete";
import { actionDeconnexion } from "./actions";

// Pages calculées à chaque visite (session, base de données) : jamais précalculées à la compilation.
export const dynamic = "force-dynamic";

/** Espace connecté : toute page placée ici exige une session complète (mot de passe + code). */
export default async function MiseEnPageApplication({ children }: { children: React.ReactNode }) {
  const session = await exigerSession();
  return (
    <div className="min-h-dvh">
      <header className="border-b border-filet bg-surface">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-x-6 gap-y-3 px-5 py-4 sm:px-8">
          <div className="flex items-center gap-4">
            <Link href="/" className="text-sm font-semibold tracking-[0.18em] text-encre">
              COM&apos;HUGO <span className="text-signal">·</span> GESTION WEB
            </Link>
            <BadgeEnvironnement />
          </div>
          <nav className="flex items-center gap-1 text-sm">
            <Link href="/" className="rounded-md px-3 py-2 font-medium text-encre-70 hover:bg-fond hover:text-encre">
              Accueil
            </Link>
            <Link href="/securite" className="rounded-md px-3 py-2 font-medium text-encre-70 hover:bg-fond hover:text-encre">
              Sécurité
            </Link>
            <form action={actionDeconnexion}>
              <button
                type="submit"
                title={`Connecté : ${session.email}`}
                className="rounded-md px-3 py-2 font-medium text-encre-70 hover:bg-fond hover:text-signal"
              >
                Se déconnecter
              </button>
            </form>
          </nav>
        </div>
      </header>
      <main className="mx-auto max-w-5xl px-5 py-10 sm:px-8 sm:py-14">{children}</main>
    </div>
  );
}
