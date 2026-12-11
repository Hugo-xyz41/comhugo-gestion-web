import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { lireConfiguration } from "@/lib/env";

export const dynamic = "force-dynamic";

/** Vérification de santé utilisée après chaque mise en ligne. N'expose aucune information sensible. */
export async function GET() {
  let configuration = "ok";
  let base = "ok";
  try {
    lireConfiguration();
  } catch {
    configuration = "erreur";
  }
  if (configuration === "ok") {
    try {
      await db().query("SELECT 1");
    } catch {
      base = "erreur";
    }
  } else {
    base = "non vérifiée";
  }
  const ok = configuration === "ok" && base === "ok";
  return NextResponse.json(
    { statut: ok ? "ok" : "erreur", configuration, base, version: process.env.VERSION_APPLICATION ?? "inconnue" },
    { status: ok ? 200 : 503, headers: { "Cache-Control": "no-store" } },
  );
}
