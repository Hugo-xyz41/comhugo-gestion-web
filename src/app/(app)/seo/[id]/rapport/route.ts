import { sessionCourante } from "@/lib/auth/requete";
import { db } from "@/lib/db";
import { rapportHtml } from "@/lib/audit/rapport-html";
import { lireRapport } from "@/lib/metier/seo";

export const dynamic = "force-dynamic";

/**
 * Rapport complet interactif d'un audit SEO, réservé à une session connectée.
 * « ?fichier=1 » : le même rapport en fichier HTML autonome à télécharger (cases cochées gardées dans le navigateur).
 */
export async function GET(requete: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await sessionCourante();
  if (!session || session.etape !== "complete") return new Response(null, { status: 303, headers: { Location: "/connexion", "Cache-Control": "no-store" } });
  const { id } = await params;
  const r = await lireRapport(db(), id);
  if (!r) return new Response("Rapport complet introuvable : relancez l'audit SEO de ce site pour l'obtenir.", { status: 404, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" } });
  const fichier = new URL(requete.url).searchParams.get("fichier") === "1";
  const html = fichier
    ? rapportHtml(r.contenu, { mode: "fichier", cle: `audit-${r.id}` })
    : rapportHtml(r.contenu, { mode: "application", auditId: r.id, coches: r.coches, retour: `/seo/${r.id}` });
  let hote = "site";
  try {
    hote = new URL(r.contenu.site.url).hostname.replace(/^www\./, "").replace(/[^a-z0-9.-]/gi, "") || "site";
  } catch {
    /* nom par défaut */
  }
  return new Response(html, {
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "private, no-store",
      ...(fichier ? { "Content-Disposition": `attachment; filename="audit-${hote}-${r.contenu.date}.html"` } : {}),
    },
  });
}
