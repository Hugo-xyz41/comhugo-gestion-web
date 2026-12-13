/** Prospection sur base réelle : RGPD, doublons, relances, opposition (blocage des envois), conversion en client, suppression. */
import { randomUUID } from "node:crypto";
import type { Pool } from "mysql2/promise";
import nodemailer, { type Transporter } from "nodemailer";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { executer, lignes } from "@/lib/db";
import { creerClient } from "@/lib/metier/clients";
import { creerBrouillon, envoyerEmail, lireEmail, listerEmails, modifierReglagesSmtp, preparerRelance, renvoyerEmail } from "@/lib/metier/emails";
import { ajouterJours, aujourdhuiParis } from "@/lib/metier/dates";
import {
  ajouterOpposition,
  creerProspect,
  historiqueProspect,
  inscrireOpposition,
  lireProspect,
  listerProspects,
  oppositionPour,
  passerRelance,
  supprimerProspect,
  transformerEnClient,
} from "@/lib/metier/prospects";
import { listerContactsClient } from "@/lib/metier/contacts";
import { listerSitesClient } from "@/lib/metier/sites";
import { preparerBase, URL_TEST } from "./base";

const auteur = { userId: randomUUID(), contexte: { ip: "203.0.113.42", userAgent: "vitest" } };
const prod = { environnement: "production" };
const auj = aujourdhuiParis();

function transportSimule() {
  const envois: { subject: string; html: string; text: string }[] = [];
  const transport: Transporter = nodemailer.createTransport({
    name: "simule", version: "1",
    send(c: { data: { subject: string; html: string; text: string } }, rappel: (e: Error | null, i?: unknown) => void) {
      envois.push(c.data);
      rappel(null, { messageId: "<x@comhugo.xyz>", response: "250 Ok", accepted: [], rejected: [] });
    },
  } as never);
  return { transport, envois };
}

function idDe(r: { ok: boolean } & ({ id: string } | { erreur: string; champs?: unknown })): string {
  if (!r.ok || !("id" in r)) throw new Error(JSON.stringify(r));
  return r.id;
}

let n = 0;
const fiche = (r: Partial<Record<string, string>> = {}) => {
  n += 1;
  return {
    entreprise: `Entreprise ${n}`, prenom: "Paul", nom: `Martin${n}`, fonction: "Gérant", email: `paul${n}@entreprise${n}.example`, telephone: "",
    site: `entreprise${n}.example`, activite: "Garage", technologie: "Wix", ville: "Tours", statut: "a_contacter", provenance: "Site de l'entreprise",
    collecte: auj, base_legale: "interet_legitime", premier_contact: "", notes: "", ...r,
  };
};

describe.skipIf(!URL_TEST)("prospection sur base réelle", () => {
  let pool: Pool;

  beforeAll(async () => {
    pool = await preparerBase();
    await modifierReglagesSmtp(pool, {
      hote: "mail.comhugo.xyz", port: "465", chiffrement: "ssl", utilisateur: "contact@comhugo.xyz", mot_de_passe: "secret-de-test",
      nom_expediteur: "Com'Hugo", email_expediteur: "contact@comhugo.xyz", repondre_a: "", copie_cachee: "",
    }, auteur);
  });
  afterAll(async () => {
    await pool?.end();
  });

  it("RGPD obligatoire : provenance, date de collecte (pas dans le futur), base légale", async () => {
    const r = await creerProspect(pool, fiche({ provenance: "", collecte: ajouterJours(auj, 1), base_legale: "autre" }), auteur);
    expect(!r.ok && Object.keys(r.champs).sort()).toEqual(["base_legale", "collecte", "provenance"]);
    const p = await lireProspect(pool, idDe(await creerProspect(pool, fiche(), auteur)));
    expect(p).toMatchObject({ statut: "a_contacter", provenance: "Site de l'entreprise", collecte: auj, baseLegale: "interet_legitime", site: expect.stringContaining("https://") });
  });

  it("doublons refusés : nom, e-mail, site d'un prospect ou d'un client", async () => {
    const f = fiche({ entreprise: "Garage Dupont & Fils" });
    idDe(await creerProspect(pool, f, auteur));
    expect((await creerProspect(pool, { ...fiche(), entreprise: "garage dupont et fils" }, auteur)).ok).toBe(false);
    const memeEmail = await creerProspect(pool, { ...fiche(), email: f.email.toUpperCase() }, auteur);
    expect(!memeEmail.ok && memeEmail.champs.email).toBeTruthy();
    const memeSite = await creerProspect(pool, { ...fiche(), site: `https://www.${f.site}/` }, auteur);
    expect(!memeSite.ok && memeSite.champs.site).toBeTruthy();
    await creerClient(pool, { nom: "Client Existant", statut: "actif", notes: "" }, auteur);
    const dejaClient = await creerProspect(pool, fiche({ entreprise: "Client existant" }), auteur);
    expect(!dejaClient.ok && dejaClient.champs.entreprise).toContain("déjà un client");
  });

  it("premier e-mail : phrase STOP ajoutée d'office, statut « contacté », relances calculées depuis ce jour", async () => {
    const id = idDe(await creerProspect(pool, fiche(), auteur));
    const p = (await lireProspect(pool, id))!;
    const brouillon = idDe(await creerBrouillon(pool, { client: "", destinataire: p.email!, objet: "Bonjour", message: "Votre site." }, auteur, { prospectId: id }));
    const e = (await lireEmail(pool, brouillon))!;
    expect(e).toMatchObject({ type: "prospection", prospectId: id, nomDestinataire: `Paul ${p.nom}` });
    expect(e.html).toContain("répondre « STOP »");
    expect(e.texte).toContain("répondre « STOP »");
    expect(e.texte.indexOf("STOP")).toBeLessThan(e.texte.indexOf("-- \n")); // la phrase STOP avant la signature
    const serveur = transportSimule();
    expect((await envoyerEmail(pool, brouillon, auteur, { ...prod, transport: serveur.transport })).ok).toBe(true);
    expect(serveur.envois[0].text).toContain("STOP");
    const apres = (await lireProspect(pool, id))!;
    expect(apres).toMatchObject({ statut: "contacte", premierContact: auj, dernierContact: auj });
    const [liste] = (await listerProspects(pool, { recherche: p.entreprise })).filter((x) => x.id === id);
    expect(liste.relance).toMatchObject({ etat: "prevue", rang: 1, date: ajouterJours(auj, 7) });
    expect((await listerEmails(pool, { prospectId: id })).map((x) => x.id)).toEqual([brouillon]);
    // Pas encore de relance à faire : rien à préparer.
    expect((await preparerRelance(pool, id, auteur)).ok).toBe(false);
  });

  it("relance due : un seul brouillon, comptée une seule fois à l'envoi, puis la suivante ; « passer » fonctionne", async () => {
    const id = idDe(await creerProspect(pool, fiche({ statut: "contacte", premier_contact: ajouterJours(auj, -8), collecte: ajouterJours(auj, -9) }), auteur));
    const b1 = idDe(await preparerRelance(pool, id, auteur));
    expect(idDe(await preparerRelance(pool, id, auteur))).toBe(b1);
    const e = (await lireEmail(pool, b1))!;
    expect(e).toMatchObject({ type: "relance", rangRelance: 1 });
    expect(e.source).toContain("Bonjour Paul,");
    expect(e.html).toContain("STOP");
    await envoyerEmail(pool, b1, auteur, { ...prod, transport: transportSimule().transport });
    expect((await lireProspect(pool, id))!.relancesFaites).toBe(1);
    // Renvoyer la relance ne compte pas une deuxième relance.
    await renvoyerEmail(pool, b1, { destinataire: e.destinataire }, auteur, { ...prod, transport: transportSimule().transport });
    expect((await lireProspect(pool, id))!.relancesFaites).toBe(1);
    // La n° 2 (J+15) n'est pas encore due.
    expect((await passerRelance(pool, id, auteur)).ok).toBe(false);
    await executer(pool, "UPDATE prospects SET first_contacted_on = ? WHERE id = ?", [ajouterJours(auj, -16), id]);
    expect((await passerRelance(pool, id, auteur)).ok).toBe(true);
    const [followups] = await lignes<{ n: number }>(pool, "SELECT COUNT(*) AS n FROM prospect_followups WHERE prospect_id = ?", [id]);
    expect(Number(followups.n)).toBe(2);
  });

  it("opposition : adresse (et domaine) bloquée pour TOUT envoi, brouillons annulés, nouvelle fiche refusée", async () => {
    const f = fiche();
    const id = idDe(await creerProspect(pool, f, auteur));
    const brouillon = idDe(await creerBrouillon(pool, { client: "", destinataire: f.email, objet: "o", message: "m" }, auteur, { prospectId: id }));
    expect((await inscrireOpposition(pool, id, { raison: "reponse_stop", domaine: "oui", note: "a répondu STOP" }, auteur)).ok).toBe(true);
    expect((await lireProspect(pool, id))!.statut).toBe("opposition");
    expect((await lireEmail(pool, brouillon))!.statut).toBe("annule");
    expect(await oppositionPour(pool, f.email)).toMatchObject({ kind: "email" });
    expect(await oppositionPour(pool, `autre@${f.email.split("@")[1]}`)).toMatchObject({ kind: "domaine" });
    // Même hors prospection : un e-mail libre vers cette adresse est refusé.
    const libre = await creerBrouillon(pool, { client: "", destinataire: f.email, objet: "o", message: "m" }, auteur);
    expect(!libre.ok && libre.champs.destinataire).toContain("opposition");
    // Ajoutée après coup sur un brouillon existant : l'envoi est bloqué au dernier moment.
    const autre = idDe(await creerBrouillon(pool, { client: "", destinataire: "tardif@ailleurs.example", objet: "o", message: "m" }, auteur));
    await ajouterOpposition(pool, { valeur: "tardif@ailleurs.example", raison: "demande" }, auteur);
    const serveur = transportSimule();
    expect((await envoyerEmail(pool, autre, auteur, { ...prod, transport: serveur.transport })).ok).toBe(false);
    expect(serveur.envois).toHaveLength(0);
    expect((await creerProspect(pool, { ...fiche(), email: f.email }, auteur)).ok).toBe(false);
    expect((await ajouterOpposition(pool, { valeur: "pas une adresse", raison: "manuel" }, auteur)).ok).toBe(false);
    expect(await ajouterOpposition(pool, { valeur: "@domaine-bloque.example", raison: "manuel" }, auteur)).toMatchObject({ ok: true, deja: false });
    expect(await ajouterOpposition(pool, { valeur: "domaine-bloque.example", raison: "manuel" }, auteur)).toMatchObject({ ok: true, deja: true });
  });

  it("transformer en client : client, contact, site créés ; e-mails visibles sur la fiche client", async () => {
    const f = fiche();
    const id = idDe(await creerProspect(pool, f, auteur));
    const b = idDe(await creerBrouillon(pool, { client: "", destinataire: f.email, objet: "o", message: "m" }, auteur, { prospectId: id }));
    await envoyerEmail(pool, b, auteur, { ...prod, transport: transportSimule().transport });
    expect((await transformerEnClient(pool, id, {}, auteur)).ok).toBe(false); // type de site à choisir
    const r = await transformerEnClient(pool, id, { type_site: "vitrine" }, auteur);
    expect(r.ok).toBe(true);
    const clientId = (r as { clientId: string }).clientId;
    expect((await lireProspect(pool, id))).toMatchObject({ statut: "gagne", clientId });
    expect((await listerContactsClient(pool, clientId)).map((c) => c.email)).toEqual([f.email]);
    expect((await listerSitesClient(pool, clientId))[0]).toMatchObject({ type_site: "vitrine" });
    expect((await listerEmails(pool, { clientId })).map((e) => e.id)).toEqual([b]);
    expect((await transformerEnClient(pool, id, { type_site: "vitrine" }, auteur)).ok).toBe(false);
  });

  it("conversion impossible (nom déjà pris entre-temps) : rien n'est créé", async () => {
    const f = fiche();
    const id = idDe(await creerProspect(pool, f, auteur));
    await creerClient(pool, { nom: f.entreprise, statut: "actif", notes: "" }, auteur);
    const r = await transformerEnClient(pool, id, { type_site: "vitrine" }, auteur);
    expect(r.ok).toBe(false);
    expect((await lireProspect(pool, id))!.statut).toBe("a_contacter");
    const [sites] = await lignes<{ n: number }>(pool, "SELECT COUNT(*) AS n FROM sites WHERE url LIKE ?", [`%${f.site}%`]);
    expect(Number(sites.n)).toBe(0);
  });

  it("suppression RGPD : fiche, e-mails et historique effacés ; l'opposition reste", async () => {
    const f = fiche();
    const id = idDe(await creerProspect(pool, f, auteur));
    const b = idDe(await creerBrouillon(pool, { client: "", destinataire: f.email, objet: "o", message: "m" }, auteur, { prospectId: id }));
    await envoyerEmail(pool, b, auteur, { ...prod, transport: transportSimule().transport });
    await renvoyerEmail(pool, b, { destinataire: f.email }, auteur, { ...prod, transport: transportSimule().transport });
    await inscrireOpposition(pool, id, { raison: "demande" }, auteur);
    expect((await historiqueProspect(pool, id)).length).toBeGreaterThan(2);
    expect((await supprimerProspect(pool, id, auteur)).ok).toBe(true);
    expect(await lireProspect(pool, id)).toBeNull();
    const [emails] = await lignes<{ n: number }>(pool, "SELECT COUNT(*) AS n FROM outbound_emails WHERE to_email = ?", [f.email]);
    expect(Number(emails.n)).toBe(0);
    const [traces] = await lignes<{ n: number }>(pool, "SELECT COUNT(*) AS n FROM activity_log WHERE details LIKE ? AND action <> 'opposition_ajoutee'", [`%${f.email}%`]);
    expect(Number(traces.n)).toBe(0);
    expect(await oppositionPour(pool, f.email)).toMatchObject({ kind: "email" });
  });
});
