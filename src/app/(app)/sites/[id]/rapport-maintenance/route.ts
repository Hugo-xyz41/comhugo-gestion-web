import { contexteRequete, sessionCourante } from "@/lib/auth/requete";
import { db } from "@/lib/db";
import { lireCoordonnees } from "@/lib/metier/entreprise";
import { lireObservatory } from "@/lib/metier/observatory";
import { donneesRapport, lirePeriode, noterGeneration } from "@/lib/metier/rapport-maintenance";
import { libellePoint } from "@/lib/securite/observatory";
import { genererRapportMaintenance } from "@/lib/rapports/maintenance-pdf";
import { pourNomFichier } from "@/lib/texte";

export const dynamic = "force-dynamic";

const refus = (texte: string, status: number) => new Response(texte, { status, headers: { "Cache-Control": "no-store", "Content-Type": "text/plain; charset=utf-8" } });

/**
 * Rapport de maintenance d'un site en PDF (pour le client), sur la période demandée (?periode=m-2026-11, t-2026-4, a-2026).
 * « &securite=1 » : ajoute la note de sécurité Mozilla Observatory (case cochée par Hugo), si le site a été analysé.
 * Réservé à une session connectée ; chaque génération est notée (date du dernier rapport). Rien n'est envoyé.
 */
export async function GET(requete: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await sessionCourante();
  if (!session || session.etape !== "complete") return refus("Connexion requise.", 401);
  const { id } = await params;
  const demande = new URL(requete.url).searchParams;
  const periode = lirePeriode(demande.get("periode"));
  if (!periode) return refus("Période invalide.", 400);
  const donnees = await donneesRapport(db(), id, periode);
  if (!donnees) return refus("Site introuvable.", 404);
  if (demande.get("securite") === "1") {
    const o = await lireObservatory(db(), id);
    if (o?.note && o.score !== null)
      donnees.securite = { note: o.note, score: o.score, reussis: o.reussis ?? 0, total: o.total ?? 0, points: o.points.map((p) => libellePoint(p.cle)), analyseLe: (o.analyseLe ?? o.demandeLe).toISOString().slice(0, 10) };
  }
  const pdf = await genererRapportMaintenance(donnees, await lireCoordonnees(db()));
  await noterGeneration(db(), id, periode, { userId: session.userId, contexte: await contexteRequete() });
  const nom = `rapport-maintenance-${pourNomFichier(donnees.site.nom)}-${periode.code.slice(2)}.pdf`;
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
