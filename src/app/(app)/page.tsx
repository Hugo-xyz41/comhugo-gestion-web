import Link from "next/link";
import { LienBouton } from "@/components/page";
import { etatCompte } from "@/lib/auth/compte";
import { exigerSession } from "@/lib/auth/requete";
import { db } from "@/lib/db";
import { compterFiches } from "@/lib/metier/clients";

function Chiffre({ valeur, libelle, href, children }: { valeur: number; libelle: string; href: string; children?: React.ReactNode }) {
  return (
    <Link href={href} className="rounded-2xl border border-filet bg-surface p-5 transition hover:border-encre/30">
      <p className="text-3xl font-semibold tracking-tight">{valeur}</p>
      <p className="mt-1 text-sm text-encre-70">{libelle}</p>
      {children}
    </Link>
  );
}

/** Barre de répartition des sites par type (aux couleurs du code site). */
function Repartition({ vitrines, ecommerce, autres }: { vitrines: number; ecommerce: number; autres: number }) {
  const total = vitrines + ecommerce + autres;
  if (total === 0) return null;
  const parts = [
    { n: vitrines, classe: "bg-vitrine", libelle: "vitrine" },
    { n: ecommerce, classe: "bg-ecommerce", libelle: "e-commerce" },
    { n: autres, classe: "bg-encre/25", libelle: "autre" },
  ].filter((p) => p.n > 0);
  return (
    <div className="mt-3 space-y-1.5">
      <div className="flex h-2 overflow-hidden rounded-full bg-fond" aria-hidden="true">
        {parts.map((p) => (
          <span key={p.libelle} className={p.classe} style={{ width: `${(p.n / total) * 100}%` }} />
        ))}
      </div>
      <p className="text-[13px] text-encre-45">{parts.map((p) => `${p.n} ${p.libelle}`).join(" · ")}</p>
    </div>
  );
}

export default async function Accueil() {
  const session = await exigerSession();
  const [compte, fiches] = await Promise.all([etatCompte(db(), session), compterFiches(db())]);
  const pluriel = (n: number) => (n > 1 ? "s" : "");
  return (
    <div className="space-y-10">
      <section className="flex flex-wrap items-end justify-between gap-6">
        <div>
          <span className="mb-6 block h-1 w-12 bg-signal" aria-hidden="true" />
          <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">Bonjour.</h1>
          <p className="mt-4 max-w-2xl text-lg leading-relaxed text-encre-70">
            Les prestations, devis et formules de maintenance arriveront avec la partie 1c.
          </p>
        </div>
        <LienBouton href="/clients/nouveau">Nouveau client</LienBouton>
      </section>

      <section className="grid gap-4 sm:grid-cols-3">
        <Chiffre valeur={fiches.actifs} libelle={`client${pluriel(fiches.actifs)} actif${pluriel(fiches.actifs)}`} href="/clients?statut=actif" />
        <Chiffre valeur={fiches.prospects} libelle={`prospect${pluriel(fiches.prospects)}`} href="/clients?statut=prospect" />
        <Chiffre valeur={fiches.sites} libelle={`site${pluriel(fiches.sites)} suivi${pluriel(fiches.sites)}`} href="/sites">
          <Repartition vitrines={fiches.vitrines} ecommerce={fiches.ecommerce} autres={fiches.autres} />
        </Chiffre>
      </section>

      <section className="max-w-2xl rounded-2xl border border-filet bg-surface p-6 sm:p-7">
        <h2 className="text-base font-semibold">Sécurité du compte</h2>
        <p className="mt-2 text-sm leading-relaxed text-encre-70">
          Double authentification active · {compte.codesRestants} code{pluriel(compte.codesRestants)} de secours restant
          {pluriel(compte.codesRestants)}
          {compte.autresSessions > 0 &&
            ` · ${compte.autresSessions} autre${pluriel(compte.autresSessions)} session${pluriel(compte.autresSessions)} ouverte${pluriel(compte.autresSessions)}`}
        </p>
        {compte.codesRestants < 3 && (
          <p className="mt-3 text-sm font-medium text-signal">Il vous reste peu de codes de secours : générez-en de nouveaux.</p>
        )}
        <Link href="/securite" className="mt-4 inline-block text-sm font-semibold text-encre underline decoration-signal underline-offset-4">
          Gérer la sécurité
        </Link>
      </section>
    </div>
  );
}
