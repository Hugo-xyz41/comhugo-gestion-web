import { contexteRequete, sessionCourante } from "@/lib/auth/requete";
import { db } from "@/lib/db";
import { estStatutClient } from "@/lib/metier/clients";
import { exporterClients } from "@/lib/metier/export-clients";

export const dynamic = "force-dynamic";

/** Export « Clients et contacts » en CSV ou Excel, avec les filtres de la page Clients. Réservé à une session connectée. */
export async function GET(requete: Request) {
  const session = await sessionCourante();
  if (!session || session.etape !== "complete") return new Response("Connexion requise.", { status: 401, headers: { "Cache-Control": "no-store" } });
  const p = new URL(requete.url).searchParams;
  const format = p.get("format") === "xlsx" ? "xlsx" : p.get("format") === "csv" ? "csv" : null;
  if (!format) return new Response("Format inconnu.", { status: 400, headers: { "Cache-Control": "no-store" } });
  const statut = p.get("statut") ?? "";
  const r = await exporterClients(
    db(),
    format,
    { recherche: (p.get("q") ?? "").slice(0, 100), statut: estStatutClient(statut) ? statut : null, archives: p.get("archives") === "1" },
    { userId: session.userId, contexte: await contexteRequete() },
  );
  return new Response(new Uint8Array(r.fichier), {
    headers: {
      "Content-Type": r.type,
      "Content-Disposition": `attachment; filename="${r.nom}"`,
      "Content-Length": String(r.fichier.length),
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
