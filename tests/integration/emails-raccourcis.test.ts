/** « Envoyer un e-mail » depuis la fiche du site, « Envoyer » depuis les modèles, aperçu du client, modèles de Hugo — base réelle. */
import { randomUUID } from "node:crypto";
import type { Pool } from "mysql2/promise";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { lignes } from "@/lib/db";
import { apercuClient, contratsDuClient } from "@/lib/metier/apercu-client";
import { creerClient } from "@/lib/metier/clients";
import { creerContact } from "@/lib/metier/contacts";
import { ajouterJours, aujourdhuiParis } from "@/lib/metier/dates";
import { appliquerModele, libelleContrat, listerModeles, lireEmail, preparerEmailModele } from "@/lib/metier/emails";
import { creerPrestation } from "@/lib/metier/prestations";
import { creerSite } from "@/lib/metier/sites";
import { preparerBase, URL_TEST } from "./base";

const auteur = { userId: randomUUID(), contexte: { ip: "203.0.113.48", userAgent: "vitest" } };
function idDe(r: { ok: boolean } & ({ id: string } | { erreur: string; champs?: unknown })): string {
  if (!r.ok || !("id" in r)) throw new Error(JSON.stringify(r));
  return r.id;
}
const vide = { prenom: "", nom: "", fonction: "", email: "", email_secondaire: "", telephone: "", adresse: "", code_postal: "", ville: "", pays: "", notes: "" };
const prestation = (p: Record<string, string>) => ({
  type: "", intitule: "", formule: "", description: "", debut_contrat: "", statut: "", notes: "",
  debut: "", echeance: "", limite_devis: "", ht: "", tva: "", notes_periode: "", etape: "", ...p,
});

describe("libellé du contrat", () => {
  it("la bonne préposition selon la prestation", () => {
    expect(libelleContrat("maintenance", null)).toBe("de maintenance");
    expect(libelleContrat("hebergement", null)).toBe("d'hébergement");
    expect(libelleContrat("hebergement_domaine", null)).toBe("d'hébergement et de nom de domaine");
    expect(libelleContrat("hebergement_domaine_maintenance", null)).toBe("d'hébergement, de nom de domaine et de maintenance");
    expect(libelleContrat("autre", "Référencement")).toBe("« Référencement »");
    expect(libelleContrat("autre", null)).toBe("");
  });
});

describe.skipIf(!URL_TEST)("e-mails depuis la fiche du site et les modèles", () => {
  let pool: Pool;
  let client: string;
  let site: string;
  let periode: string;
  const aujourdhui = aujourdhuiParis();
  const echeance = ajouterJours(aujourdhui, 50);

  beforeAll(async () => {
    pool = await preparerBase();
    client = idDe(await creerClient(pool, { nom: "Garage Durand", statut: "actif", notes: "" }, auteur));
    const contact = idDe(await creerContact(pool, client, { ...vide, prenom: "Luc", nom: "Durand", email: "luc@garage.example", telephone: "02 54 00 00 00" }, auteur));
    site = idDe(await creerSite(pool, client, { nom: "Garage Durand", url: "https://garage.example", type_site: "vitrine", contact_principal: contact, date_debut: "2019-06-01", type_debut: "creation", notes: "" }, auteur));
    const service = idDe(await creerPrestation(pool, site, prestation({ type: "hebergement", debut: ajouterJours(echeance, -364), echeance, ht: "120" }), auteur));
    [{ id: periode }] = await lignes<{ id: string }>(pool, "SELECT id FROM service_periods WHERE service_id = ?", [service]);
  });
  afterAll(async () => pool?.end());

  it("les modèles de Hugo sont en place, dont « Suite Antirouille »", async () => {
    const modeles = await listerModeles(pool);
    const par = (code: string) => modeles.find((m) => m.code === code)!;
    expect(par("rappel_renouvellement").objet).toBe("Votre contrat {{contrat}} arrive à échéance");
    expect(par("rappel_renouvellement").corps).toMatch(/^Bonjour {{prenom}},\n\nJ.espère que vous allez bien !/);
    expect(par("prospection_contact").objet).toBe("Une prise de contact - Com'Hugo");
    expect(par("prospection_relance").objet).toBe("Suite à mon précédent message");
    expect(par("relance_fin_contrat").corps).toContain("indésirables 😉");
    const antirouille = par("antirouille_webmaster");
    expect(antirouille).toMatchObject({ format: "texte", nom: "Suite Antirouille — webmaster" });
    expect(antirouille.corps).toContain("🛡️ Sécurité, sauvegardes");
  });

  it("modèle rempli pour le contrat : site, date, « contrat d'hébergement » ; sans contrat : les sites du client", async () => {
    const modeles = await listerModeles(pool);
    const rappel = modeles.find((m) => m.code === "rappel_renouvellement")!;
    const r = (await appliquerModele(pool, rappel.id, client, null, periode))!;
    expect(r.objet).toBe("Votre contrat d'hébergement arrive à échéance");
    expect(r.message).toContain("votre contrat d'hébergement pour le site Garage Durand arrive à échéance le");
    expect(r.message).not.toContain("{{");
    // Contrat d'un autre client : ignoré.
    const autre = idDe(await creerClient(pool, { nom: "Autre", statut: "actif", notes: "" }, auteur));
    expect((await appliquerModele(pool, rappel.id, autre, null, periode))!.message).toContain("votre contrat pour le site arrive à échéance le.");
    const antirouille = modeles.find((m) => m.code === "antirouille_webmaster")!;
    const a = (await appliquerModele(pool, antirouille.id, client))!;
    expect(a.message).toMatch(/^Bonjour Luc,/);
    expect(a.message).toContain("qui avait créé votre site internet Garage Durand.");
  });

  it("« Envoyer » d'un modèle HTML ou texte : brouillon rattaché au contrat, au contact du site, rien n'est envoyé", async () => {
    const modeles = await listerModeles(pool);
    const html = modeles.find((m) => m.code === "maintenance_fin_html")!;
    const id = idDe(await preparerEmailModele(pool, periode, html.id, auteur));
    const e = (await lireEmail(pool, id))!;
    expect(e).toMatchObject({ statut: "brouillon", format: "html", periodeId: periode, modeleId: html.id, destinataire: "luc@garage.example", type: "libre" });
    expect(e.html).toContain("dans 50 jours");
    expect(e.html).not.toContain("{{");
    const texte = modeles.find((m) => m.code === "relance_fin_contrat")!;
    const t = (await lireEmail(pool, idDe(await preparerEmailModele(pool, periode, texte.id, auteur))))!;
    expect(t.objet).toBe("Petit suivi pour le renouvellement de votre contrat");
    expect(t.source).toContain("renouvellement de votre contrat d'hébergement, qui arrive à échéance le");
    expect(await preparerEmailModele(pool, randomUUID(), texte.id, auteur)).toMatchObject({ ok: false, erreur: "Contrat introuvable." });
    expect(await preparerEmailModele(pool, periode, randomUUID(), auteur)).toMatchObject({ ok: false, erreur: "Modèle introuvable." });
    const envoyes = await lignes(pool, "SELECT id FROM outbound_emails WHERE status <> 'brouillon'");
    expect(envoyes).toEqual([]);
  });

  it("aperçu du client : sites, contrat et fin, contacts", async () => {
    const a = (await apercuClient(pool, client, aujourdhui))!;
    expect(a.nom).toBe("Garage Durand");
    expect(a.contacts).toEqual([{ nom: "Luc Durand", email: "luc@garage.example", telephone: "02 54 00 00 00" }]);
    expect(a.sites).toHaveLength(1);
    expect(a.sites[0]).toMatchObject({ nom: "Garage Durand", debut: "2019-06-01", typeDebut: "creation", derniereMaj: null });
    expect(contratsDuClient(a)).toMatchObject([{ periodeId: periode, libelle: "Hébergement", echeance, joursAvantEcheance: 50, siteNom: "Garage Durand", ttc: 14400 }]);
    expect(await apercuClient(pool, randomUUID())).toBeNull();
  });

  it("modèle « llms.txt et Schema.org » (texte simple, tutoiement) ; depuis la fiche d'un site : ce site seulement", async () => {
    const llms = (await listerModeles(pool)).find((m) => m.code === "llms_schema")!;
    expect(llms).toMatchObject({ format: "texte", nom: "llms.txt et Schema.org — site mis à jour" });
    const m = (await appliquerModele(pool, llms.id, client))!;
    expect(m.message).toMatch(/^Salut Luc, j'espère que tu vas bien \?/);
    expect(m.message).toContain("ajout du fichier llms.txt et la mise à jour de son Schema.org");
    expect(m.message).toMatch(/À bientôt, je reste à dispo au besoin !$/);
    const second = idDe(await creerSite(pool, client, { nom: "Garage Durand Pièces", url: "pieces.example", type_site: "vitrine", contact_principal: "", date_debut: "", type_debut: "", notes: "" }, auteur));
    const antirouille = (await listerModeles(pool)).find((x) => x.code === "antirouille_webmaster")!;
    expect((await appliquerModele(pool, antirouille.id, client))!.message).toContain("Garage Durand et Garage Durand Pièces");
    const s = (await appliquerModele(pool, antirouille.id, client, null, null, second))!;
    expect(s.message).toContain("votre site internet Garage Durand Pièces.");
    // Site d'un autre client : ignoré (les sites du client).
    const autre = idDe(await creerClient(pool, { nom: "Autre bis", statut: "actif", notes: "" }, auteur));
    const etranger = idDe(await creerSite(pool, autre, { nom: "Étranger", url: "etranger.example", type_site: "vitrine", contact_principal: "", date_debut: "", type_debut: "", notes: "" }, auteur));
    expect((await appliquerModele(pool, antirouille.id, client, null, null, etranger))!.message).not.toContain("Étranger");
  });
});
