import Link from "next/link";
import { etatCompte } from "@/lib/auth/compte";
import { exigerSession } from "@/lib/auth/requete";
import { db } from "@/lib/db";

export default async function Accueil() {
  const session = await exigerSession();
  const compte = await etatCompte(db(), session);
  return (
    <div className="space-y-10">
      <section>
        <span className="mb-6 block h-1 w-12 bg-signal" aria-hidden="true" />
        <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">Bonjour.</h1>
        <p className="mt-4 max-w-2xl text-lg leading-relaxed text-encre-70">
          Vous êtes connecté de façon sécurisée. Les fiches clients, contacts et sites arriveront avec la partie 1b, puis
          les prestations, devis et formules de maintenance avec la partie 1c.
        </p>
      </section>

      <section className="max-w-2xl rounded-2xl border border-filet bg-surface p-6 sm:p-7">
        <h2 className="text-base font-semibold">Sécurité du compte</h2>
        <p className="mt-2 text-sm leading-relaxed text-encre-70">
          Double authentification active · {compte.codesRestants} code{compte.codesRestants > 1 ? "s" : ""} de secours
          restant{compte.codesRestants > 1 ? "s" : ""}
          {compte.autresSessions > 0 &&
            ` · ${compte.autresSessions} autre${compte.autresSessions > 1 ? "s" : ""} session${compte.autresSessions > 1 ? "s" : ""} ouverte${compte.autresSessions > 1 ? "s" : ""}`}
        </p>
        {compte.codesRestants < 3 && (
          <p className="mt-3 text-sm font-medium text-signal">
            Il vous reste peu de codes de secours : générez-en de nouveaux.
          </p>
        )}
        <Link href="/securite" className="mt-4 inline-block text-sm font-semibold text-encre underline decoration-signal underline-offset-4">
          Gérer la sécurité
        </Link>
      </section>
    </div>
  );
}
