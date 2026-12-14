import { sessionCourante } from "@/lib/auth/requete";
import { db } from "@/lib/db";
import { lireCoordonnees } from "@/lib/metier/entreprise";
import { lireAudit } from "@/lib/metier/seo";
import { genererRapport } from "@/lib/seo/rapport-pdf";
import { searchConsoleDuSite } from "@/lib/metier/search-console";

export const dynamic = "force-dynamic";

/** Rapport PDF d'un audit SEO terminé, réservé à une session connectée. */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await sessionCourante();
  if (!session || session.etape !== "complete") return new Response("Connexion requise.", { status: 401, headers: { "Cache-Control": "no-store" } });
  const { id } = await params;
  const audit = await lireAudit(db(), id);
  if (!audit || audit.statut !== "termine") return new Response("Audit introuvable ou non terminé.", { status: 404, headers: { "Cache-Control": "no-store" } });
  const gsc = await searchConsoleDuSite(db(), audit.site.id);
  const pdf = await genererRapport(audit, await lireCoordonnees(db()), gsc?.donnees ?? null);
  const jour = (audit.fin ?? audit.demandeLe).toISOString().slice(0, 10);
  const nom = `audit-seo-${audit.site.nom.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "site"}-${jour}.pdf`;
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
