import { sessionCourante } from "@/lib/auth/requete";
import { db } from "@/lib/db";
import { rapportHtml } from "@/lib/audit/rapport-html";
import { lireAuditApprofondi } from "@/lib/metier/audit-approfondi";

export const dynamic = "force-dynamic";

const refus = (texte: string, status: number) => new Response(texte, { status, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" } });

/**
 * Rapport interactif d'un audit approfondi, réservé à une session connectée.
 * « ?fichier=1 » : le même rapport en fichier HTML autonome à télécharger (cases cochées gardées dans le navigateur).
 */
export async function GET(requete: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await sessionCourante();
  if (!session || session.etape !== "complete") return new Response(null, { status: 303, headers: { Location: "/connexion", "Cache-Control": "no-store" } });
  const { id } = await params;
  const a = await lireAuditApprofondi(db(), id);
  if (!a) return refus("Audit introuvable.", 404);
  if (!a.contenu) return refus(a.statut === "echec" ? `Audit en échec : ${a.erreur ?? "erreur inconnue"}` : "Audit pas encore terminé : revenez dans quelques minutes.", 409);
  const fichier = new URL(requete.url).searchParams.get("fichier") === "1";
  const html = fichier
    ? rapportHtml(a.contenu, { mode: "fichier", cle: `audit-${a.id}` })
    : rapportHtml(a.contenu, { mode: "application", auditId: a.id, coches: a.coches, retour: `/sites/${a.siteId}#seo` });
  const hote = (() => {
    try {
      return new URL(a.contenu.site.url).hostname.replace(/^www\./, "").replace(/[^a-z0-9.-]/gi, "");
    } catch {
      return "site";
    }
  })();
  return new Response(html, {
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "private, no-store",
      ...(fichier ? { "Content-Disposition": `attachment; filename="audit-${hote}-${a.contenu.date}.html"` } : {}),
    },
  });
}
