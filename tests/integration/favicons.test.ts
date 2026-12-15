/** Vignettes automatiques sur base réelle : sites sans logo à traiter, un essai par mois au plus. */
import { randomUUID } from "node:crypto";
import type { Pool } from "mysql2/promise";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { executer } from "@/lib/db";
import { creerClient } from "@/lib/metier/clients";
import { enregistrerLogo, faviconsAChercher, noterEssaiFavicon } from "@/lib/metier/logos";
import { creerSite } from "@/lib/metier/sites";
import { preparerBase, URL_TEST } from "./base";

const auteur = { userId: randomUUID(), contexte: { ip: "203.0.113.48", userAgent: "vitest" } };
function idDe(r: { ok: boolean } & ({ id: string } | { erreur: string; champs?: unknown })): string {
  if (!r.ok || !("id" in r)) throw new Error(JSON.stringify(r));
  return r.id;
}
/** PNG de 256 × 256 (en-tête seulement, suffisant pour le contrôle du serveur). */
function png256(): Buffer {
  const b = Buffer.alloc(40);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(b, 0);
  b.write("IHDR", 12, "latin1");
  b.writeUInt32BE(256, 16);
  b.writeUInt32BE(256, 20);
  return b;
}

describe.skipIf(!URL_TEST)("vignettes automatiques (favicons) sur base réelle", () => {
  let pool: Pool;
  let a: string;
  let b: string;
  let c: string;
  beforeAll(async () => {
    pool = await preparerBase();
    const client = idDe(await creerClient(pool, { nom: "Martin SARL", statut: "actif", notes: "" }, auteur));
    const site = (nom: string) => creerSite(pool, client, { nom, url: `https://${nom.toLowerCase()}.fr`, type_site: "vitrine", contact_principal: "", date_debut: "", type_debut: "", notes: "" }, auteur).then(idDe);
    a = await site("Alpha");
    b = await site("Bravo");
    c = await site("Charlie");
  });
  afterAll(async () => pool?.end());

  it("seulement les sites sans logo, pas essayés depuis un mois ; un site précis sur demande", async () => {
    expect((await faviconsAChercher(pool)).map((s) => s.id)).toEqual([a, b, c]);
    expect((await enregistrerLogo(pool, a, png256(), auteur)).ok).toBe(true);
    await noterEssaiFavicon(pool, b);
    expect((await faviconsAChercher(pool)).map((s) => s.id)).toEqual([c]);
    expect(await faviconsAChercher(pool, b)).toEqual([]);
    // Un mois plus tard, nouvel essai.
    await executer(pool, "UPDATE sites SET favicon_checked_at = UTC_TIMESTAMP(3) - INTERVAL 31 DAY WHERE id = ?", [b]);
    expect((await faviconsAChercher(pool, b)).map((s) => s.id)).toEqual([b]);
    // Site archivé : jamais.
    await executer(pool, "UPDATE sites SET archived_at = UTC_TIMESTAMP(3) WHERE id = ?", [c]);
    expect((await faviconsAChercher(pool)).map((s) => s.id)).toEqual([b]);
  });
});
