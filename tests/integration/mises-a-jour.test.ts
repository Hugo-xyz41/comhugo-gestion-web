/** « Site entièrement mis à jour » sur base réelle : case obligatoire, date (pas dans le futur), note, historique, journal. */
import { randomUUID } from "node:crypto";
import type { Pool } from "mysql2/promise";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { executer, lignes } from "@/lib/db";
import { creerClient } from "@/lib/metier/clients";
import nodemailer, { type Transporter } from "nodemailer";
import { creerContact } from "@/lib/metier/contacts";
import { aujourdhuiParis } from "@/lib/metier/dates";
import { modifierReglagesSmtp } from "@/lib/metier/emails";
import { ancienneteMiseAJour, apercuEmailMiseAJour, dernieresMisesAJour, enregistrerMiseAJour, estFiltreFraicheur, fraicheur, listerMisesAJour, miseAJourAvecEmail } from "@/lib/metier/mises-a-jour";
import { creerSite } from "@/lib/metier/sites";
import { preparerBase, URL_TEST } from "./base";

const auteur = { userId: randomUUID(), contexte: { ip: "203.0.113.46", userAgent: "vitest" } };

function idDe(r: { ok: boolean } & ({ id: string } | { erreur: string; champs?: unknown })): string {
  if (!r.ok || !("id" in r)) throw new Error(JSON.stringify(r));
  return r.id;
}

describe.skipIf(!URL_TEST)("mises à jour des sites sur base réelle", () => {
  let pool: Pool;
  let site: string;
  const JOUR = "2030-05-20";

  beforeAll(async () => {
    pool = await preparerBase();
    const client = idDe(await creerClient(pool, { nom: "Boulangerie Martin", statut: "actif", notes: "" }, auteur));
    site = idDe(await creerSite(pool, client, { nom: "Boulangerie", url: "https://boulangerie.example", type_site: "vitrine", contact_principal: "", date_debut: "", type_debut: "", notes: "" }, auteur));
  });
  afterAll(async () => pool?.end());

  it("la case « Site entièrement mis à jour » est obligatoire ; date jamais dans le futur", async () => {
    expect(await enregistrerMiseAJour(pool, site, { confirme: "", date: "", note: "" }, auteur, JOUR)).toMatchObject({ ok: false, champs: { confirme: expect.stringMatching(/Cochez/) } });
    expect(await enregistrerMiseAJour(pool, site, { confirme: "oui", date: "2030-05-21", note: "" }, auteur, JOUR)).toMatchObject({ ok: false, champs: { date: "La date ne peut pas être dans le futur." } });
    expect(await enregistrerMiseAJour(pool, site, { confirme: "oui", date: "2030-02-30", note: "" }, auteur, JOUR)).toMatchObject({ ok: false, champs: { date: "Date invalide." } });
    expect(await enregistrerMiseAJour(pool, randomUUID(), { confirme: "oui", date: "", note: "" }, auteur, JOUR)).toMatchObject({ ok: false, erreur: "Site introuvable." });
    expect(await listerMisesAJour(pool, site)).toEqual([]);
  });

  it("date du jour (Paris) par défaut, note facultative ; la plus récente d'abord ; journal", async () => {
    idDe(await enregistrerMiseAJour(pool, site, { confirme: "oui", date: "2030-04-02", note: "  WordPress 6.7, Divi 4.27  " }, auteur, JOUR));
    idDe(await enregistrerMiseAJour(pool, site, { confirme: "oui", date: "", note: "" }, auteur, JOUR));
    const liste = await listerMisesAJour(pool, site);
    expect(liste.map((m) => [m.faiteLe, m.note])).toEqual([
      [JOUR, null],
      ["2030-04-02", "WordPress 6.7, Divi 4.27"],
    ]);
    const journal = await lignes<{ action: string; user_id: string }>(pool, "SELECT action, user_id FROM activity_log WHERE action = 'site_mis_a_jour'");
    expect(journal).toHaveLength(2);
    expect(journal[0].user_id).toBe(auteur.userId);
  });

  it("note limitée à 2 000 caractères ; site archivé refusé", async () => {
    expect(await enregistrerMiseAJour(pool, site, { confirme: "oui", date: "", note: "x".repeat(2001) }, auteur, JOUR)).toMatchObject({ ok: false, champs: { note: expect.any(String) } });
    await executer(pool, "UPDATE sites SET archived_at = UTC_TIMESTAMP(3) WHERE id = ?", [site]);
    expect(await enregistrerMiseAJour(pool, site, { confirme: "oui", date: "", note: "" }, auteur, JOUR)).toMatchObject({ ok: false, erreur: "Ce site est archivé." });
  });

  it("liste des sites : dernière mise à jour de chaque site (la plus récente, pas la dernière saisie)", async () => {
    const derniere = await dernieresMisesAJour(pool);
    expect(derniere.get(site)).toBe(JOUR);
    expect(derniere.has(randomUUID())).toBe(false);
    // Une mise à jour plus ancienne saisie après coup ne remplace pas la plus récente.
    await executer(pool, "INSERT INTO site_updates (id, site_id, done_on, note, created_by, created_at) VALUES (?, ?, '2029-01-01', NULL, ?, UTC_TIMESTAMP(3))", [randomUUID(), site, auteur.userId]);
    expect((await dernieresMisesAJour(pool)).get(site)).toBe(JOUR);
  });

  it("fraîcheur : vert jusqu'à 30 jours, orange jusqu'à 90, rouge au-delà ou jamais", () => {
    const J = "2030-05-20";
    expect(fraicheur(null, J)).toMatchObject({ jours: null, niveau: "retard", filtre: "jamais" });
    expect(fraicheur(J, J)).toMatchObject({ jours: 0, niveau: "ok", filtre: "ok" });
    expect(fraicheur("2030-04-20", J)).toMatchObject({ jours: 30, filtre: "ok" });
    expect(fraicheur("2030-04-19", J)).toMatchObject({ jours: 31, filtre: "bientot" });
    expect(fraicheur("2030-02-19", J)).toMatchObject({ jours: 90, filtre: "bientot" });
    expect(fraicheur("2030-02-18", J)).toMatchObject({ jours: 91, niveau: "retard", filtre: "retard" });
    // Passage à l'heure d'été (31/03/2030) : toujours des jours entiers.
    expect(fraicheur("2030-03-25", "2030-04-05").jours).toBe(11);
    // Date future (saisie impossible, mais par prudence) : comptée comme aujourd'hui.
    expect(fraicheur("2030-05-25", J)).toMatchObject({ jours: 0, filtre: "ok" });
    expect(["ok", "bientot", "retard", "jamais"].every(estFiltreFraicheur)).toBe(true);
    expect(estFiltreFraicheur("toString")).toBe(false);
    expect(estFiltreFraicheur("")).toBe(false);
  });

  it("ancienneté lisible", () => {
    expect(ancienneteMiseAJour("2030-05-20", "2030-05-20")).toBe("aujourd'hui");
    expect(ancienneteMiseAJour("2030-05-19", "2030-05-20")).toBe("hier");
    expect(ancienneteMiseAJour("2030-03-31", "2030-05-20")).toBe("il y a 50 jours");
  });

  it("bouton du haut : mise à jour notée + e-mail HTML au contact du site, Hugo en copie, une fois par jour", async () => {
    const envois: { subject: string; html: string; to: unknown; cc?: unknown; bcc?: unknown }[] = [];
    const transport: Transporter = nodemailer.createTransport({
      name: "simule", version: "1",
      send(c: { data: (typeof envois)[number] }, rappel: (e: Error | null, i?: unknown) => void) {
        envois.push(c.data);
        rappel(null, { messageId: "<x@comhugo.xyz>", response: "250 Ok", accepted: [], rejected: [] });
      },
    } as never);
    await modifierReglagesSmtp(pool, {
      hote: "mail.comhugo.xyz", port: "465", chiffrement: "ssl", utilisateur: "contact@comhugo.xyz", mot_de_passe: "secret-de-test",
      nom_expediteur: "Com'Hugo", email_expediteur: "contact@comhugo.xyz", repondre_a: "", copie_cachee: "copie@comhugo.xyz",
    }, auteur);
    const client = idDe(await creerClient(pool, { nom: "Garage Petit", statut: "actif", notes: "" }, auteur));
    const vide = { prenom: "", nom: "", fonction: "", email: "", email_secondaire: "", telephone: "", adresse: "", code_postal: "", ville: "", pays: "", notes: "" };
    const autreSite = idDe(await creerSite(pool, client, { nom: "Garage", url: "garage.example", type_site: "vitrine", contact_principal: "", date_debut: "", type_debut: "", notes: "" }, auteur));
    // Sans contact : bouton indisponible, rien n'est noté.
    expect(await apercuEmailMiseAJour(pool, autreSite)).toMatchObject({ pret: false, raison: expect.stringMatching(/aucun contact/) });
    expect(await miseAJourAvecEmail(pool, autreSite, auteur, { environnement: "production", transport })).toMatchObject({ ok: false });
    expect(await listerMisesAJour(pool, autreSite)).toEqual([]);

    idDe(await creerContact(pool, client, { ...vide, prenom: "Luc", nom: "Petit", email: "luc@garage.example" }, auteur));
    expect(await apercuEmailMiseAJour(pool, autreSite)).toEqual({ pret: true, destinataire: "luc@garage.example", nom: "Luc Petit", copie: "copie@comhugo.xyz", autres: [], dejaAujourdhui: false });
    const r = await miseAJourAvecEmail(pool, autreSite, auteur, { environnement: "production", transport });
    expect(r).toMatchObject({ ok: true, envoye: true, destinataire: "luc@garage.example", copie: "copie@comhugo.xyz" });
    expect(envois).toHaveLength(1);
    expect(envois[0].to).toMatchObject({ address: "luc@garage.example" });
    expect(envois[0].cc).toBe("copie@comhugo.xyz");
    expect(envois[0].subject).toBe("Votre site Garage est entièrement à jour");
    expect(envois[0].html).toContain("Votre site web a été mis à jour,");
    expect((await listerMisesAJour(pool, autreSite)).map((m) => m.faiteLe)).toEqual([aujourdhuiParis()]);
    const [e] = await lignes<{ kind: string; status: string; cc_email: string }>(pool, "SELECT kind, status, cc_email FROM outbound_emails WHERE to_email = 'luc@garage.example'");
    expect(e).toEqual({ kind: "mise_a_jour", status: "envoye", cc_email: "copie@comhugo.xyz" });
    // Deuxième clic le même jour : refusé, aucun second e-mail.
    expect((await apercuEmailMiseAJour(pool, autreSite)).dejaAujourdhui).toBe(true);
    expect(await miseAJourAvecEmail(pool, autreSite, auteur, { environnement: "production", transport })).toMatchObject({ ok: false, erreur: expect.stringMatching(/déjà parti/) });
    expect(envois).toHaveLength(1);

    // Autres adresses du même client (adresse secondaire, autre contact) : cochées par Hugo, ajoutées en copie visible.
    const fleuriste = idDe(await creerClient(pool, { nom: "Fleurs Roux", statut: "actif", notes: "" }, auteur));
    const marie = idDe(await creerContact(pool, fleuriste, { ...vide, prenom: "Marie", nom: "Roux", email: "marie@fleurs.example", email_secondaire: "boutique@fleurs.example" }, auteur));
    idDe(await creerContact(pool, fleuriste, { ...vide, prenom: "Paul", nom: "Roux", email: "paul@fleurs.example" }, auteur));
    const siteFleurs = idDe(await creerSite(pool, fleuriste, { nom: "Fleurs", url: "fleurs.example", type_site: "vitrine", contact_principal: marie, date_debut: "", type_debut: "", notes: "" }, auteur));
    expect(await apercuEmailMiseAJour(pool, siteFleurs)).toMatchObject({
      pret: true, destinataire: "marie@fleurs.example",
      autres: [{ email: "boutique@fleurs.example", libelle: "Marie Roux (adresse secondaire)" }, { email: "paul@fleurs.example", libelle: "Paul Roux" }],
    });
    // Adresse d'un autre client : refusée, rien n'est noté ni envoyé.
    expect(await miseAJourAvecEmail(pool, siteFleurs, auteur, { environnement: "production", transport, autres: ["luc@garage.example"] })).toMatchObject({ ok: false, erreur: expect.stringMatching(/n'appartient pas/) });
    expect(await listerMisesAJour(pool, siteFleurs)).toEqual([]);
    const f = await miseAJourAvecEmail(pool, siteFleurs, auteur, { environnement: "production", transport, autres: ["Boutique@fleurs.example", "paul@fleurs.example"] });
    expect(f).toMatchObject({ ok: true, envoye: true, destinataire: "marie@fleurs.example", autres: ["boutique@fleurs.example", "paul@fleurs.example"], copie: "copie@comhugo.xyz" });
    expect(envois).toHaveLength(2);
    expect(envois[1].to).toMatchObject({ address: "marie@fleurs.example" });
    expect(envois[1].cc).toBe("boutique@fleurs.example, paul@fleurs.example, copie@comhugo.xyz");
    expect(envois[1].bcc).toBeUndefined();
  });
});
