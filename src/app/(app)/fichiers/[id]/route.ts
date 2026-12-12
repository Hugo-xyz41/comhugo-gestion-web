import { sessionCourante } from "@/lib/auth/requete";
import { db } from "@/lib/db";
import { lirePieceJointe } from "@/lib/metier/fichiers";

/** Téléchargement d'une pièce jointe, réservé à une session connectée (double authentification faite). */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await sessionCourante();
  if (!session || session.etape !== "complete") return new Response("Connexion requise.", { status: 401, headers: { "Cache-Control": "no-store" } });
  const { id } = await params;
  const piece = await lirePieceJointe(db(), id);
  if (!piece) return new Response("Fichier introuvable.", { status: 404, headers: { "Cache-Control": "no-store" } });
  return new Response(new Uint8Array(piece.contenu), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Length": String(piece.contenu.length),
      "Content-Disposition": `inline; filename*=UTF-8''${encodeURIComponent(piece.nom)}`,
      "Cache-Control": "private, no-store",
      "Content-Security-Policy": "sandbox",
    },
  });
}
