import { sessionCourante } from "@/lib/auth/requete";
import { db } from "@/lib/db";
import { lireLogo } from "@/lib/metier/logos";

/** Logo d'un site, réservé à une session connectée. L'adresse change à chaque nouveau logo : cache long autorisé. */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await sessionCourante();
  if (!session || session.etape !== "complete") return new Response("Connexion requise.", { status: 401, headers: { "Cache-Control": "no-store" } });
  const { id } = await params;
  const image = await lireLogo(db(), id);
  if (!image) return new Response("Logo introuvable.", { status: 404, headers: { "Cache-Control": "no-store" } });
  return new Response(new Uint8Array(image), {
    headers: {
      "Content-Type": "image/png",
      "Content-Length": String(image.length),
      "Cache-Control": "private, max-age=31536000, immutable",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "sandbox",
    },
  });
}
