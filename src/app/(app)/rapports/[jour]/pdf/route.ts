import { sessionCourante } from "@/lib/auth/requete";
import { db } from "@/lib/db";
import { lireCoordonnees } from "@/lib/metier/entreprise";
import { lireRapport } from "@/lib/metier/rapport";
import { genererRapportQuotidien } from "@/lib/rapports/rapport-pdf";

export const dynamic = "force-dynamic";

/** Rapport quotidien en PDF, réservé à une session connectée. */
export async function GET(_: Request, { params }: { params: Promise<{ jour: string }> }) {
  const session = await sessionCourante();
  if (!session || session.etape !== "complete") return new Response("Connexion requise.", { status: 401, headers: { "Cache-Control": "no-store" } });
  const { jour } = await params;
  const rapport = await lireRapport(db(), jour);
  if (!rapport) return new Response("Rapport introuvable.", { status: 404, headers: { "Cache-Control": "no-store" } });
  const pdf = await genererRapportQuotidien(rapport.contenu, await lireCoordonnees(db()));
  return new Response(new Uint8Array(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="rapport-${rapport.jour}.pdf"`,
      "Content-Length": String(pdf.length),
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
