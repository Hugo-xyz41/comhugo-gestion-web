import { BadgeEnvironnement } from "@/components/badge-environnement";

// Pages calculées à chaque visite (session, base de données) : jamais précalculées à la compilation.
export const dynamic = "force-dynamic";

/** Pages accessibles sans être connecté : connexion et création du compte. */
export default function MiseEnPagePublique({ children }: { children: React.ReactNode }) {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center px-5 py-12">
      <div className="w-full max-w-md">
        <div className="mb-8 flex items-center justify-between gap-4">
          <p className="flex items-center gap-3 text-sm font-semibold tracking-[0.18em] text-encre">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/logo-comhugo.png" alt="Com'Hugo" width={56} height={56} className="size-14 rounded-xl" />
            <span>COM&apos;HUGO <span className="text-signal">·</span> GESTION WEB</span>
          </p>
          <BadgeEnvironnement />
        </div>
        <div className="rounded-2xl border border-filet bg-surface p-7 shadow-[0_1px_2px_rgb(17_0_32/0.04),0_12px_32px_-12px_rgb(17_0_32/0.12)] sm:p-9">
          {children}
        </div>
      </div>
    </main>
  );
}
