import { sessionCourante } from "@/lib/auth/requete";
import { db } from "@/lib/db";
import { cocherRapport } from "@/lib/metier/seo";

export const dynamic = "force-dynamic";

const reponse = (status: number) => new Response(null, { status, headers: { "Cache-Control": "no-store" } });

/** Coche « fait » d'un élément du rapport complet (appelée par la page du rapport, même origine uniquement). */
export async function POST(requete: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await sessionCourante();
  if (!session || session.etape !== "complete") return reponse(401);
  // Protection contre une requête venue d'un autre site : l'origine doit être celle de l'application.
  const origine = requete.headers.get("origin");
  const hote = requete.headers.get("x-forwarded-host") ?? requete.headers.get("host");
  let memeOrigine = false;
  try {
    memeOrigine = Boolean(origine && hote && new URL(origine).host === hote);
  } catch {
    memeOrigine = false;
  }
  if (!memeOrigine) return reponse(403);
  if (!(requete.headers.get("content-type") ?? "").includes("application/json")) return reponse(415);
  let corps: { element?: unknown; fait?: unknown };
  try {
    corps = JSON.parse((await requete.text()).slice(0, 2000));
  } catch {
    return reponse(400);
  }
  const { id } = await params;
  return reponse((await cocherRapport(db(), id, corps?.element, corps?.fait)) ? 204 : 400);
}
