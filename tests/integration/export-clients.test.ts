/** Export « Clients et contacts » sur base réelle : une ligne par contact, filtres de la page Clients, archives, journal. */
import { randomUUID } from "node:crypto";
import type { Pool } from "mysql2/promise";
import { inflateRawSync } from "node:zlib";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { executer, lignes } from "@/lib/db";
import { archiverClient, creerClient } from "@/lib/metier/clients";
import { creerContact } from "@/lib/metier/contacts";
import { COLONNES_EXPORT_CLIENTS, exporterClients, tableauClients } from "@/lib/metier/export-clients";
import { creerSite } from "@/lib/metier/sites";
import { preparerBase, URL_TEST } from "./base";

const auteur = { userId: randomUUID(), contexte: { ip: "203.0.113.45", userAgent: "vitest" } };
const contactVide = { prenom: "", nom: "", fonction: "", email: "", email_secondaire: "", telephone: "", adresse: "", code_postal: "", ville: "", pays: "", notes: "" };
const siteVide = { type_site: "vitrine", contact_principal: "", date_debut: "", type_debut: "", notes: "" };

function idDe(r: { ok: boolean } & ({ id: string } | { erreur: string; champs?: unknown })): string {
  if (!r.ok || !("id" in r)) throw new Error(JSON.stringify(r));
  return r.id;
}
const col = (nom: (typeof COLONNES_EXPORT_CLIENTS)[number]) => COLONNES_EXPORT_CLIENTS.indexOf(nom);

describe.skipIf(!URL_TEST)("export clients et contacts sur base réelle", () => {
  let pool: Pool;
  let anne: string;

  beforeAll(async () => {
    pool = await preparerBase();
    const martin = idDe(await creerClient(pool, { nom: "Boulangerie Martin", statut: "actif", notes: "" }, auteur));
    anne = idDe(await creerContact(pool, martin, { ...contactVide, prenom: "Anne", nom: "Martin", fonction: "Gérante", email: "anne@boulangerie.example", telephone: "06 12 34 56 78", ville: "Tours" }, auteur));
    idDe(await creerContact(pool, martin, { ...contactVide, prenom: "Paul", nom: "Martin", email: "paul@boulangerie.example" }, auteur));
    const ancien = idDe(await creerContact(pool, martin, { ...contactVide, prenom: "Zoé", nom: "Ancienne" }, auteur));
    await executer(pool, "UPDATE contacts SET archived_at = UTC_TIMESTAMP(3) WHERE id = ?", [ancien]);
    idDe(await creerSite(pool, martin, { ...siteVide, nom: "Boulangerie", url: "https://boulangerie.example", contact_principal: anne }, auteur));
    idDe(await creerSite(pool, martin, { ...siteVide, nom: "Boutique", url: "https://boutique.example" }, auteur));
    idDe(await creerClient(pool, { nom: "Garage Durand", statut: "prospect", notes: "" }, auteur));
    const vieux = idDe(await creerClient(pool, { nom: "Ancien client", statut: "ancien", notes: "" }, auteur));
    expect((await archiverClient(pool, vieux, auteur)).ok).toBe(true);
  });
  afterAll(async () => pool?.end());

  it("une ligne par contact actif, client sans contact sur une ligne ; sites et contact principal", async () => {
    const { tableau, clients, contacts } = await tableauClients(pool, {});
    expect({ clients, contacts }).toEqual({ clients: 2, contacts: 2 });
    expect(tableau.entetes).toEqual([...COLONNES_EXPORT_CLIENTS]);
    expect(tableau.lignes.map((l) => [l[col("Client")], l[col("Prénom")]])).toEqual([
      ["Boulangerie Martin", "Anne"],
      ["Boulangerie Martin", "Paul"],
      ["Garage Durand", null],
    ]);
    const [a, p, g] = tableau.lignes;
    expect(a[col("Statut")]).toBe("Actif");
    expect(a[col("Fonction")]).toBe("Gérante");
    expect(a[col("Ville")]).toBe("Tours");
    expect(a[col("Contact principal des sites")]).toBe("Boulangerie");
    expect(p[col("Contact principal des sites")]).toBeNull();
    expect(a[col("Sites du client")]).toBe("Boulangerie (https://boulangerie.example), Boutique (https://boutique.example)");
    expect(a[col("Client créé le")]).toMatch(/^\d{2}\/\d{2}\/\d{4}$/);
    expect(g[col("Contact archivé")]).toBeNull();
    expect(g[col("Sites du client")]).toBeNull();
  });

  it("mêmes filtres que la page Clients : statut, recherche (contact, e-mail, site)", async () => {
    expect((await tableauClients(pool, { statut: "prospect" })).tableau.lignes.map((l) => l[col("Client")])).toEqual(["Garage Durand"]);
    expect((await tableauClients(pool, { recherche: "paul@boulangerie" })).clients).toBe(1);
    expect((await tableauClients(pool, { recherche: "boutique.example" })).clients).toBe(1);
    expect((await tableauClients(pool, { recherche: "introuvable" })).tableau.lignes).toEqual([]);
  });

  it("archives incluses seulement sur demande, et signalées", async () => {
    const { tableau } = await tableauClients(pool, { archives: true });
    const zoe = tableau.lignes.find((l) => l[col("Prénom")] === "Zoé")!;
    expect(zoe[col("Contact archivé")]).toBe("oui");
    const ancien = tableau.lignes.find((l) => l[col("Client")] === "Ancien client")!;
    expect(ancien[col("Client archivé")]).toBe("oui");
    expect(tableau.lignes).toHaveLength(5);
  });

  it("fichiers CSV et Excel nommés à la date de Paris ; chaque export est inscrit au journal", async () => {
    const minuitParis = new Date("2030-05-20T22:30:00Z"); // 21 mai, 0 h 30 à Paris
    const csv = await exporterClients(pool, "csv", {}, auteur, minuitParis);
    expect(csv).toMatchObject({ nom: "clients-et-contacts-2030-05-21.csv", type: "text/csv; charset=utf-8", clients: 2, contacts: 2 });
    expect(csv.fichier.toString("utf8")).toContain("Boulangerie Martin;Actif;non;Anne;Martin;Gérante;anne@boulangerie.example;;06 12 34 56 78;");
    const xlsx = await exporterClients(pool, "xlsx", { statut: "actif" }, auteur, minuitParis);
    expect(xlsx.nom).toBe("clients-et-contacts-2030-05-21.xlsx");
    expect(xlsx.fichier.subarray(0, 4)).toEqual(Buffer.from([0x50, 0x4b, 0x03, 0x04]));
    // Le contenu de la feuille est lisible (premier fichier de l'archive : [Content_Types].xml).
    const longNom = xlsx.fichier.readUInt16LE(26);
    expect(inflateRawSync(xlsx.fichier.subarray(30 + longNom, 30 + longNom + xlsx.fichier.readUInt32LE(18))).toString("utf8")).toContain("spreadsheetml");
    const journal = await lignes<{ details: string | Record<string, unknown>; user_id: string }>(pool, "SELECT details, user_id FROM activity_log WHERE action = 'export_clients' ORDER BY id");
    expect(journal).toHaveLength(2);
    expect(journal[0].user_id).toBe(auteur.userId);
    const d = (v: string | Record<string, unknown>) => (typeof v === "string" ? JSON.parse(v) : v);
    expect(d(journal[1].details)).toMatchObject({ format: "xlsx", filtres: { statut: "actif" }, libelle: "Export clients et contacts (XLSX) : 1 client, 2 contacts" });
  });
});
