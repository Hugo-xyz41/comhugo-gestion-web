import { contexteRequete, sessionCourante } from "@/lib/auth/requete";
import { db } from "@/lib/db";
import { lireCoordonnees } from "@/lib/metier/entreprise";
import { donneesRapport, lirePeriode, noterGeneration } from "@/lib/metier/rapport-maintenance";
import { genererRapportMaintenance } from "@/lib/rapports/maintenance-pdf";

export const dynamic = "force-dynamic";

const refus = (texte: string, status: number) => new Response(texte, { status, headers: { "Cache-Control": "no-store", "Content-Type": "text/plain; charset=utf-8" } });

/**
 * Rapport de maintenance d'un site en PDF (pour le client), sur la période demandée (?periode=m-2026-11, t-2026-4, a-2026).
 * Réservé à une session connectée ; chaque génération est notée (date du dernier rapport). Rien n'est envoyé.
 */
export async function GET(requete: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await sessionCourante();
  if (!session || session.etape !== "complete") return refus("Connexion requise.", 401);
  const { id } = await params;
  const periode = lirePeriode(new URL(requete.url).searchParams.get("periode"));
  if (!periode) return refus("Période invalide.", 400);
  const donnees = await donneesRapport(db(), id, periode);
  if (!donnees) return refus("Site introuvable.", 404);
  const pdf = await genererRapportMaintenance(donnees, await lireCoordonnees(db()));
  await noterGeneration(db(), id, periode, { userId: session.userId, contexte: await contexteRequete() });
  const slug = donnees.site.nom.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "site";
  const nom = `rapport-maintenance-${slug}-${periode.code.slice(2)}.pdf`;
  return new Response(new Uint8Array(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${nom}"`,
      "Content-Length": String(pdf.length),
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
