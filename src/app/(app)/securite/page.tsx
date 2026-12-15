import type { Metadata } from "next";
import Link from "next/link";
import { etatCompte } from "@/lib/auth/compte";
import { exigerSession } from "@/lib/auth/requete";
import { DUREES } from "@/lib/auth/sessions";
import { db } from "@/lib/db";
import { actionDeconnecterAutres } from "../actions";
import { FormulaireCodesSecours, FormulaireMotDePasse } from "./formulaires";

export const metadata: Metadata = { title: "Sécurité — COM'HUGO GESTION WEB" };

function Section({ titre, children }: { titre: string; children: React.ReactNode }) {
  return (
    <section className="rounded-2xl border border-filet bg-surface p-6 sm:p-8">
      <h2 className="mb-4 text-lg font-semibold tracking-tight">{titre}</h2>
      {children}
    </section>
  );
}

export default async function PageSecurite() {
  const session = await exigerSession();
  const compte = await etatCompte(db(), session);
  const creeLe = new Intl.DateTimeFormat("fr-FR", { dateStyle: "long", timeZone: "Europe/Paris" }).format(compte.creeLe);

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div className="mb-8">
        <span className="mb-6 block h-1 w-12 bg-signal" aria-hidden="true" />
        <h1 className="text-3xl font-semibold tracking-tight">Sécurité</h1>
      </div>

      <Link href="/securite/rapport" className="flex items-center justify-between gap-4 rounded-2xl bg-encre px-6 py-5 text-white transition hover:bg-encre/90">
        <span>
          <span className="block text-lg font-semibold">Rapport de sécurité</span>
          <span className="block text-sm text-white/75">Connexions, tentatives refusées, requêtes suspectes sur le serveur, actions sensibles.</span>
        </span>
        <span aria-hidden="true" className="text-2xl">→</span>
      </Link>

      <Section titre="Votre compte">
        <dl className="grid gap-3 text-sm sm:grid-cols-[10rem_1fr]">
          <dt className="text-encre-45">Adresse e-mail</dt>
          <dd className="font-medium">{compte.email}</dd>
          <dt className="text-encre-45">Créé le</dt>
          <dd>{creeLe}</dd>
          <dt className="text-encre-45">Double authentification</dt>
          <dd>Active (obligatoire)</dd>
          <dt className="text-encre-45">Durée des sessions</dt>
          <dd>
            {DUREES.sessionHeures} heures au plus, fermeture après {DUREES.inactiviteMinutes / 60} heures sans activité
          </dd>
        </dl>
      </Section>

      <Section titre="Mot de passe">
        <FormulaireMotDePasse />
      </Section>

      <Section titre="Codes de secours">
        <p className="mb-5 text-sm leading-relaxed text-encre-70">
          Il vous reste <strong className="text-encre">{compte.codesRestants}</strong> code
          {compte.codesRestants > 1 ? "s" : ""} sur 10. En générer de nouveaux rend les anciens inutilisables.
        </p>
        <FormulaireCodesSecours />
      </Section>

      <Section titre="Sessions ouvertes">
        {compte.autresSessions === 0 ? (
          <p className="text-sm text-encre-70">Aucune autre session ouverte : vous n&apos;êtes connecté que sur cet appareil.</p>
        ) : (
          <form action={actionDeconnecterAutres} className="space-y-4">
            <p className="text-sm text-encre-70">
              {compte.autresSessions} autre{compte.autresSessions > 1 ? "s" : ""} session
              {compte.autresSessions > 1 ? "s" : ""} ouverte{compte.autresSessions > 1 ? "s" : ""} (autre navigateur ou
              appareil).
            </p>
            <button
              type="submit"
              className="h-10 rounded-lg border border-filet bg-surface px-4 text-sm font-semibold text-encre transition hover:border-signal hover:text-signal"
            >
              Fermer les autres sessions
            </button>
          </form>
        )}
      </Section>

      <Section titre="Téléphone perdu et plus de codes de secours ?">
        <p className="text-sm leading-relaxed text-encre-70">
          Un lien de réinitialisation à usage unique peut être créé directement sur le serveur (commande{" "}
          <code className="rounded bg-fond px-1.5 py-0.5 text-[13px]">creer-lien-admin.sh --reinitialiser</code>). Il permet
          de choisir un nouveau mot de passe et de configurer à nouveau la double authentification.
        </p>
      </Section>
    </div>
  );
}
