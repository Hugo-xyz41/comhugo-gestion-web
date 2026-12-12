/** Clients, contacts et sites sur une vraie base MariaDB (voir base.ts). */
import { randomUUID } from "node:crypto";
import type { Pool } from "mysql2/promise";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { lignes } from "@/lib/db";
import {
  archiverClient,
  compterFiches,
  creerClient,
  lireClient,
  listerClients,
  modifierClient,
  restaurerClient,
} from "@/lib/metier/clients";
import { archiverContact, creerContact, lireContact, modifierContact } from "@/lib/metier/contacts";
import { historiqueClient } from "@/lib/metier/historique";
import { archiverSite, creerSite, lireSite, listerSites, modifierSite } from "@/lib/metier/sites";
import { preparerBase, URL_TEST } from "./base";

const auteur = { userId: randomUUID(), contexte: { ip: "203.0.113.20", userAgent: "vitest" } };

const client = (nom: string, statut = "actif", notes = "") => ({ nom, statut, notes });
const contact = (c: Partial<Record<string, string>>) => ({
  prenom: "",
  nom: "",
  fonction: "",
  email: "",
  email_secondaire: "",
  telephone: "",
  adresse: "",
  code_postal: "",
  ville: "",
  pays: "",
  notes: "",
  ...c,
});
const site = (s: Partial<Record<string, string>>) => ({
  nom: "",
  url: "",
  type_site: "vitrine",
  contact_principal: "",
  date_debut: "",
  type_debut: "",
  notes: "",
  ...s,
});

function idDe(r: { ok: boolean } & ({ id: string } | { erreur: string })): string {
  if (!r.ok || !("id" in r)) throw new Error("erreur" in r ? r.erreur : "échec");
  return r.id;
}

describe.skipIf(!URL_TEST)("fiches clients, contacts et sites sur base réelle", () => {
  let pool: Pool;
  let martin = "";
  let durand = "";
  let claire = "";

  beforeAll(async () => {
    pool = await preparerBase();
  });
  afterAll(async () => {
    await pool?.end();
  });

  it("crée un client et contrôle la saisie", async () => {
    martin = idDe(await creerClient(pool, client("  Boulangerie Martin  ", "actif", "Notes\nsur deux lignes"), auteur));
    expect(await lireClient(pool, martin)).toMatchObject({ nom: "Boulangerie Martin", statut: "actif", notes: "Notes\nsur deux lignes" });

    const vide = await creerClient(pool, client("   "), auteur);
    expect(vide).toMatchObject({ ok: false, champs: { nom: "Indiquez le nom du client." } });
    const statut = await creerClient(pool, client("X", "inconnu"), auteur);
    expect(statut).toMatchObject({ ok: false, champs: { statut: "Choisissez un statut." } });
    expect(await lireClient(pool, "pas-un-identifiant")).toBeNull();
  });

  it("refuse les doublons de noms", async () => {
    expect(await creerClient(pool, client("boulangerie   MARTIN"), auteur)).toMatchObject({ ok: false, champs: { nom: expect.stringContaining("Boulangerie Martin") } });
    idDe(await creerClient(pool, client("Martin & Fils"), auteur));
    expect((await creerClient(pool, client("martin et fils"), auteur)).ok).toBe(false);
    durand = idDe(await creerClient(pool, client("Cabinet Durand", "prospect"), auteur));
    expect((await modifierClient(pool, durand, client("Boulangerie Martin", "prospect"), auteur)).ok).toBe(false);
  });

  it("modifie un client et l'inscrit à l'historique", async () => {
    expect(await modifierClient(pool, durand, client("Cabinet Durand", "actif"), auteur)).toEqual({ ok: true });
    expect((await lireClient(pool, durand))?.statut).toBe("actif");
    // Sans changement : rien de nouveau dans l'historique.
    await modifierClient(pool, durand, client("Cabinet Durand", "actif"), auteur);
    const historique = await historiqueClient(pool, durand);
    expect(historique.map((e) => e.texte)).toEqual(["Fiche client modifiée (statut)", "Client créé"]);
  });

  it("contrôle les contacts", async () => {
    const sansNom = await creerContact(pool, martin, contact({ prenom: "Claire" }), auteur);
    expect(sansNom).toMatchObject({ ok: false, champs: { nom: "Indiquez le nom du contact." } });
    const mauvais = await creerContact(pool, martin, contact({ nom: "Martin", email: "claire@", telephone: "abc" }), auteur);
    expect(mauvais).toMatchObject({ ok: false, champs: { email: "Adresse e-mail invalide.", telephone: "Numéro de téléphone invalide." } });
    const identiques = await creerContact(pool, martin, contact({ nom: "Martin", email: "a@b.fr", email_secondaire: "A@B.fr" }), auteur);
    expect(identiques).toMatchObject({ ok: false, champs: { email_secondaire: "Identique à l'e-mail principal." } });

    claire = idDe(
      await creerContact(pool, martin, contact({ prenom: "Claire", nom: "Martin", email: " Claire@Boulangerie.EXAMPLE ", telephone: "01  99 00 12 34" }), auteur),
    );
    expect(await lireContact(pool, claire)).toMatchObject({ email: "claire@boulangerie.example", telephone: "01 99 00 12 34", prenom: "Claire" });

    // Même e-mail : refusé chez le même client, accepté chez un autre.
    expect(await creerContact(pool, martin, contact({ nom: "Autre", email: "claire@boulangerie.example" }), auteur)).toMatchObject({
      ok: false,
      champs: { email: expect.stringContaining("Claire Martin") },
    });
    idDe(await creerContact(pool, durand, contact({ nom: "Durand", email: "claire@boulangerie.example" }), auteur));

    expect(await modifierContact(pool, claire, contact({ prenom: "Claire", nom: "Martin", email: "claire@boulangerie.example", telephone: "01 99 00 12 34", fonction: "Gérante" }), auteur)).toEqual({ ok: true });
    const [dernier] = await historiqueClient(pool, martin);
    expect(dernier.texte).toBe("Contact modifié : Claire Martin (fonction)");
  });

  it("contrôle les sites, leurs adresses et leurs dates", async () => {
    const invalide = await creerSite(pool, martin, site({ nom: "Vitrine", url: "pas une adresse" }), auteur);
    expect(invalide).toMatchObject({ ok: false, champs: { url: expect.stringContaining("Adresse invalide") } });
    const sansType = await creerSite(pool, martin, site({ nom: "Vitrine", url: "exemple.fr", type_site: "" }), auteur);
    expect(sansType).toMatchObject({ ok: false, champs: { type_site: "Choisissez le type de site." } });
    const script = await creerSite(pool, martin, site({ nom: "Vitrine", url: "javascript:alert(1)" }), auteur);
    expect(script.ok).toBe(false);
    const fevrier = await creerSite(pool, martin, site({ nom: "Vitrine", url: "exemple.fr", date_debut: "2024-02-30", type_debut: "creation" }), auteur);
    expect(fevrier).toMatchObject({ ok: false, champs: { date_debut: "Date invalide." } });
    const sansDebut = await creerSite(pool, martin, site({ nom: "Vitrine", url: "exemple.fr", date_debut: "2024-03-01" }), auteur);
    expect(sansDebut).toMatchObject({ ok: false, champs: { type_debut: expect.any(String) } });

    const [autreContact] = await lignes<{ id: string }>(pool, "SELECT id FROM contacts WHERE client_id = ?", [durand]);
    const mauvaisContact = await creerSite(pool, martin, site({ nom: "Vitrine", url: "exemple.fr", contact_principal: autreContact.id }), auteur);
    expect(mauvaisContact).toMatchObject({ ok: false, champs: { contact_principal: "Ce contact n'appartient pas à ce client." } });

    const vitrine = idDe(
      await creerSite(pool, martin, site({ nom: "Vitrine", url: "WWW.Boulangerie-Martin.example/", contact_principal: claire, date_debut: "2024-03-01", type_debut: "creation" }), auteur),
    );
    const lu = await lireSite(pool, vitrine);
    expect(lu).toMatchObject({ type_site: "vitrine", url: "https://www.boulangerie-martin.example", date_debut: "2024-03-01", type_debut: "creation", contactNom: "Claire Martin", clientNom: "Boulangerie Martin" });
    // La date revient exactement telle quelle (type DATE, sans fuseau).
    const [brut] = await lignes<{ d: string }>(pool, "SELECT DATE_FORMAT(started_on, '%Y-%m-%d') AS d FROM sites WHERE id = ?", [vitrine]);
    expect(brut.d).toBe("2024-03-01");

    const doublon = await creerSite(pool, durand, site({ nom: "Copie", url: "http://boulangerie-martin.example" }), auteur);
    expect(doublon).toMatchObject({ ok: false, champs: { url: expect.stringContaining("« Vitrine » (Boulangerie Martin)") } });
    expect(await modifierSite(pool, vitrine, site({ nom: "Site vitrine", url: "https://www.boulangerie-martin.example", contact_principal: claire, date_debut: "2024-03-01", type_debut: "creation" }), auteur)).toEqual({ ok: true });
  });

  it("archive et restaure sans rien supprimer", async () => {
    const jardins = idDe(await creerClient(pool, client("Les Jardins", "inactif"), auteur));
    const k = idDe(await creerContact(pool, jardins, contact({ nom: "Benali" }), auteur));
    const s = idDe(await creerSite(pool, jardins, site({ nom: "Site", url: "les-jardins.example" }), auteur));

    expect(await archiverClient(pool, jardins, auteur)).toEqual({ ok: true });
    expect((await listerClients(pool)).map((c) => c.nom)).not.toContain("Les Jardins");
    expect((await listerClients(pool, { archives: true })).map((c) => c.nom)).toContain("Les Jardins");
    expect((await listerSites(pool)).map((x) => x.id)).not.toContain(s);
    expect((await listerSites(pool, { archives: true })).map((x) => x.id)).toContain(s);
    expect(await modifierClient(pool, jardins, client("Les Jardins", "actif"), auteur)).toMatchObject({ ok: false, erreur: expect.stringContaining("archivé") });
    expect((await creerContact(pool, jardins, contact({ nom: "Nouveau" }), auteur)).ok).toBe(false);
    expect((await archiverContact(pool, k, auteur)).ok).toBe(false);

    // Un nouveau client peut reprendre le nom ; la restauration de l'ancien est alors refusée.
    const remplacant = idDe(await creerClient(pool, client("Les Jardins"), auteur));
    expect(await restaurerClient(pool, jardins, auteur)).toMatchObject({ ok: false, erreur: expect.stringContaining("Impossible de restaurer") });
    await archiverClient(pool, remplacant, auteur);
    expect(await restaurerClient(pool, jardins, auteur)).toEqual({ ok: true });
    expect(await lireClient(pool, jardins)).toMatchObject({ archiveLe: null });

    expect(await archiverSite(pool, s, auteur)).toEqual({ ok: true });
    expect(await modifierSite(pool, s, site({ nom: "Site", url: "les-jardins.example" }), auteur)).toMatchObject({ ok: false });
    const [compte] = await lignes<{ n: number }>(pool, "SELECT COUNT(*) AS n FROM sites WHERE id = ?", [s]);
    expect(Number(compte.n)).toBe(1);
    const textes = (await historiqueClient(pool, jardins)).map((e) => e.texte);
    expect(textes).toEqual(expect.arrayContaining(["Client archivé", "Client restauré", "Site archivé : Site", "Contact ajouté : Benali"]));
  });

  it("recherche par client, contact, e-mail ou site, sans tenir compte des accents", async () => {
    idDe(await creerClient(pool, client("Atelier Lefèvre", "ancien"), auteur));
    const noms = async (recherche: string) => (await listerClients(pool, { recherche })).map((c) => c.nom).sort();
    expect(await noms("lefevre")).toEqual(["Atelier Lefèvre"]);
    expect(await noms("claire martin")).toEqual(["Boulangerie Martin"]);
    // « claire » figure aussi dans l'e-mail du contact du cabinet Durand.
    expect(await noms("claire")).toEqual(["Boulangerie Martin", "Cabinet Durand"]);
    expect(await noms("boulangerie.example")).toEqual(["Boulangerie Martin", "Cabinet Durand"]);
    expect(await noms("boulangerie-martin")).toEqual(["Boulangerie Martin"]);
    expect(await noms("%")).toEqual([]);
    expect((await listerClients(pool, { statut: "prospect" })).length).toBe(0);
    expect((await listerClients(pool, { statut: "ancien" })).map((c) => c.nom)).toEqual(["Atelier Lefèvre"]);
    expect((await listerSites(pool, { recherche: "martin" })).map((s) => s.nom)).toEqual(["Site vitrine"]);
    expect((await listerSites(pool, { type: "vitrine" })).map((s) => s.nom)).toEqual(["Site vitrine"]);
    expect(await listerSites(pool, { type: "ecommerce" })).toEqual([]);
  });

  it("compte les fiches de l'accueil", async () => {
    expect(await compterFiches(pool)).toEqual({ actifs: 3, prospects: 0, clients: 5, sites: 1, vitrines: 1, ecommerce: 0, autres: 0 });
  });
});
