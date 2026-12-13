import { createHash, timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { lireConfiguration } from "@/lib/env";
import { lancerCalcul } from "@/lib/metier/rappels";

export const dynamic = "force-dynamic";

/** Compare deux secrets sans révéler, par le temps de réponse, combien de caractères sont justes. */
function secretValide(recu: string, attendu: string): boolean {
  const empreinte = (v: string) => createHash("sha256").update(v).digest();
  return timingSafeEqual(empreinte(recu), empreinte(attendu));
}

/**
 * Tâches planifiées, appelées par le cron du serveur (bin/taches.sh) avec le secret CRON_SECRET.
 * Aujourd'hui : calcul des rappels de renouvellement (une fois par jour, à partir de l'heure réglée).
 * N'envoie aucun e-mail.
 */
export async function POST(requete: Request) {
  const entete = requete.headers.get("authorization") ?? "";
  const recu = entete.startsWith("Bearer ") ? entete.slice(7) : "";
  if (!recu || !secretValide(recu, lireConfiguration().CRON_SECRET)) {
    return NextResponse.json({ erreur: "Accès refusé." }, { status: 401, headers: { "Cache-Control": "no-store" } });
  }
  const rappels = await lancerCalcul(db(), { declenchement: "planifie" });
  return NextResponse.json({ rappels }, { headers: { "Cache-Control": "no-store" } });
}
