import { createHash, timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { lireConfiguration } from "@/lib/env";
import { lancerCalcul } from "@/lib/metier/rappels";
import { lancerRapport } from "@/lib/metier/rapport";
import { lancerFinsDeContrat } from "@/lib/metier/relances-auto";
import { lancerObservatory } from "@/lib/metier/observatory";
import { lancerTachesSeo } from "@/lib/metier/seo";
import { actualiserSearchConsole } from "@/lib/metier/search-console";
import { lancerAnalyseSecurite, lancerSurveillance } from "@/lib/metier/surveillance";
import { controlesAFaire, lancerControles } from "@/lib/metier/technique";
import { analyserJournalServeur } from "@/lib/securite/journal-acces";

export const dynamic = "force-dynamic";

/** Compare deux secrets sans révéler, par le temps de réponse, combien de caractères sont justes. */
function secretValide(recu: string, attendu: string): boolean {
  const empreinte = (v: string) => createHash("sha256").update(v).digest();
  return timingSafeEqual(empreinte(recu), empreinte(attendu));
}

/**
 * Tâches planifiées, appelées par le cron du serveur (bin/taches.sh) avec le secret CRON_SECRET.
 * - calcul des rappels de renouvellement (une fois par jour, à partir de l'heure réglée) ;
 * - contrôles techniques des sites (versions WordPress, extensions, PHP, certificats SSL), une fois par jour également ;
 * - audits SEO : campagne automatique (une fois par mois ou par trimestre, selon les Règles) et traitement de la file d'attente ;
 * - rapport quotidien (une fois par jour, à partir de l'heure réglée, 9 h par défaut), après le calcul des rappels.
 * - surveillance des sites : disponibilité toutes les 30 minutes (à chaque passage, 15 minutes, pour un site en échec), signes de piratage une fois par nuit (à partir de 3 h).
 * - Google Search Console (si reliée) : recherches et sitemaps de chaque site, une fois par jour à partir de 6 h.
 *   Contrôles, audits, surveillance et Search Console peuvent durer plusieurs minutes : ils sont lancés en arrière-plan et la réponse n'attend pas leur fin.
 * - e-mails de fin de contrat aux clients (J-90… J-7, Hugo en copie) : SEULEMENT si Hugo a activé l'envoi automatique dans Règles.
 * - rapport de sécurité : lecture du journal du serveur et relevé des requêtes suspectes, à chaque passage.
 * - note de sécurité Mozilla Observatory : chaque site une fois par semaine, quelques sites par passage.
 * Aucun autre e-mail ne part vers un client : le résumé du rapport quotidien et les alertes de surveillance vont à Hugo seul.
 */
export async function POST(requete: Request) {
  const entete = requete.headers.get("authorization") ?? "";
  const recu = entete.startsWith("Bearer ") ? entete.slice(7) : "";
  if (!recu || !secretValide(recu, lireConfiguration().CRON_SECRET)) {
    return NextResponse.json({ erreur: "Accès refusé." }, { status: 401, headers: { "Cache-Control": "no-store" } });
  }
  const rappels = await lancerCalcul(db(), { declenchement: "planifie" });
  let finContrat: Awaited<ReturnType<typeof lancerFinsDeContrat>> | { lance: false; raison: string };
  try {
    finContrat = await lancerFinsDeContrat(db());
  } catch (erreur) {
    console.error("E-mails de fin de contrat :", erreur);
    finContrat = { lance: false, raison: "erreur" };
  }
  let rapport: Awaited<ReturnType<typeof lancerRapport>> | { lance: false; raison: string };
  try {
    rapport = await lancerRapport(db(), { declenchement: "planifie" });
  } catch (erreur) {
    console.error("Rapport quotidien :", erreur);
    rapport = { lance: false, raison: "erreur" };
  }
  const technique = await controlesAFaire(db());
  if (technique)
    void lancerControles(db(), { declenchement: "planifie" }).catch((erreur) => console.error("Contrôles techniques :", erreur));
  void lancerTachesSeo(db()).catch((erreur) => console.error("Audits SEO :", erreur));
  void lancerSurveillance(db(), { declenchement: "planifie" })
    .catch((erreur) => console.error("Surveillance des sites :", erreur))
    .then(() => lancerAnalyseSecurite(db(), { declenchement: "planifie" }))
    .catch((erreur) => console.error("Analyse de sécurité des sites :", erreur));
  // Rapport de sécurité : requêtes suspectes du journal du serveur (à chaque passage, sans doublon).
  void analyserJournalServeur(db()).catch((erreur) => console.error("Journal du serveur :", erreur));
  void lancerObservatory(db()).catch((erreur) => console.error("Mozilla Observatory :", erreur));
  void actualiserSearchConsole(db(), { declenchement: "planifie" }).catch((erreur) => console.error("Search Console :", erreur));
  return NextResponse.json({ rappels, finContrat, rapport, technique: { lance: technique } }, { headers: { "Cache-Control": "no-store" } });
}
