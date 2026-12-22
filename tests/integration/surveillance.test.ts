/** Surveillance des sites sur base réelle : incidents, une seule alerte par incident, retour en ligne, sécurité, règles d'envoi. */
import { randomUUID } from "node:crypto";
import type { Pool } from "mysql2/promise";
import nodemailer, { type Transporter } from "nodemailer";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { lignes } from "@/lib/db";
import { creerClient } from "@/lib/metier/clients";
import { compterEmails, modifierReglagesSmtp } from "@/lib/metier/emails";
import { lancerRapport, lireRapport } from "@/lib/metier/rapport";
import { modifierReglagesSurveillance } from "@/lib/metier/reglages";
import { creerSite } from "@/lib/metier/sites";
import { compterSurveillance, lancerAnalyseSecurite, lancerSurveillance, listerIncidents, listerSurveillance, marquerSiteVerifie } from "@/lib/metier/surveillance";
import type { Lecteur, Visite } from "@/lib/surveillance/lecture";
import { preparerBase, URL_TEST } from "./base";

const auteur = { userId: randomUUID(), contexte: { ip: "203.0.113.44", userAgent: "vitest" } };

type Envoye = { to: unknown; bcc: unknown; subject: string; text: string };
function serveurSimule() {
  const envois: Envoye[] = [];
  const transport: Transporter = nodemailer.createTransport({
    name: "simule",
    version: "1",
    send(courrier: { data: Envoye }, rappel: (e: Error | null, info?: unknown) => void) {
      setTimeout(() => {
        envois.push(courrier.data);
        rappel(null, { messageId: "<simule@comhugo.xyz>", response: "250 2.0.0 Ok: queued", accepted: [], rejected: [] });
      }, 5);
    },
  } as never);
  return { transport, envois };
}

function idDe(r: { ok: boolean } & ({ id: string } | { erreur: string; champs?: unknown })): string {
  if (!r.ok || !("id" in r)) throw new Error(JSON.stringify(r));
  return r.id;
}

const PAGE = "<html><head><title>Boulangerie</title></head><body><h1>Boulangerie Martin</h1><p>Pains et viennoiseries faits maison depuis 1987.</p></body></html>";

/** Lecteur simulé : chaque site répond ce que le test a prévu ; les visites sont comptées (jamais de réseau). */
function lecteurSimule() {
  const reponses = new Map<string, Visite>();
  const visites: string[] = [];
  const lecteur: Lecteur = async (adresse, { agent }) => {
    visites.push(`${agent}:${adresse}`);
    return reponses.get(`${agent}:${adresse}`) ?? reponses.get(adresse) ?? { ok: false, erreur: "nom de domaine introuvable", duree: 5, urlFinale: adresse, redirections: [] };
  };
  const enLigne = (adresse: string, corps = PAGE, agent?: "google") =>
    reponses.set(agent ? `${agent}:${adresse}` : adresse, { ok: true, statut: 200, urlFinale: `${adresse}/`, redirections: [], duree: 300, corps });
  const enPanne = (adresse: string) => reponses.set(adresse, { ok: true, statut: 503, urlFinale: `${adresse}/`, redirections: [], duree: 300, corps: "Service Unavailable" });
  return { lecteur, visites, enLigne, enPanne };
}

describe.skipIf(!URL_TEST)("surveillance des sites sur base réelle", () => {
  let pool: Pool;
  let siteA: string;
  const A = "https://boulangerie-martin.fr";
  const B = "https://garage-durand.fr";
  const prod = { environnement: "production", adresseApp: "https://gestor.wf", pauseMs: 0 };
  const sim = lecteurSimule();
  let serveur = serveurSimule();
  const opts = () => ({ ...prod, lecteur: sim.lecteur, transport: serveur.transport });
  /** Panne installée : 4 vérifications en échec étalées sur 45 minutes, la dernière maintenant. */
  const panneInstallee = async (plus: object = {}) => {
    let r;
    for (const minutes of [45, 30, 15, 0]) r = await lancerSurveillance(pool, { declenchement: "manuel", ...opts(), ...plus, maintenant: new Date(Date.now() - minutes * 60_000) });
    return r;
  };
  const emailsAlerte = async () => lignes<{ subject: string; to_email: string; status: string }>(pool, "SELECT subject, to_email, status FROM outbound_emails WHERE kind = 'alerte' ORDER BY created_at");

  beforeAll(async () => {
    pool = await preparerBase();
    const client = idDe(await creerClient(pool, { nom: "Boulangerie Martin", statut: "actif", notes: "" }, auteur));
    siteA = idDe(await creerSite(pool, client, { nom: "Boulangerie", url: A, type_site: "vitrine", contact_principal: "", date_debut: "", type_debut: "", notes: "" }, auteur));
    idDe(await creerSite(pool, client, { nom: "Garage", url: B, type_site: "vitrine", contact_principal: "", date_debut: "", type_debut: "", notes: "" }, auteur));
    idDe(await creerSite(pool, client, { nom: "Essai", url: "https://essai.example", type_site: "vitrine", contact_principal: "", date_debut: "", type_debut: "", notes: "" }, auteur));
    await modifierReglagesSmtp(pool, {
      hote: "mail.comhugo.xyz", port: "465", chiffrement: "ssl", utilisateur: "contact@comhugo.xyz", mot_de_passe: "Secret-SMTP-Tres-Long-42",
      nom_expediteur: "Com'Hugo", email_expediteur: "contact@comhugo.xyz", repondre_a: "", copie_cachee: "copie@comhugo.xyz",
    }, auteur);
  });
  afterAll(async () => pool?.end());

  it("sites en ligne : aucun incident ; l'adresse d'essai n'est jamais visitée", async () => {
    sim.enLigne(A);
    sim.enLigne(B);
    const r = await lancerSurveillance(pool, { declenchement: "manuel", ...opts() });
    expect(r).toEqual({ lance: true, bilan: { sites: 2, enLigne: 2, lents: 0, horsLigne: 0, nouveauxIncidents: 0, retablis: 0 } });
    expect(sim.visites.some((v) => v.includes("essai.example"))).toBe(false);
    expect(await listerIncidents(pool)).toEqual([]);
  });

  it("verrous propres à chaque base : une autre base (préproduction / production) ne bloque pas, la même base oui", async () => {
    const autre = await pool.getConnection();
    try {
      await autre.query("SELECT GET_LOCK('comhugo_surveillance', 0), GET_LOCK('autre_base:comhugo_surveillance', 0)");
      expect((await lancerSurveillance(pool, { declenchement: "manuel", ...opts() })).lance).toBe(true);
      await autre.query("SELECT GET_LOCK(CONCAT(DATABASE(), ':comhugo_surveillance'), 0)");
      expect(await lancerSurveillance(pool, { declenchement: "manuel", ...opts() })).toEqual({ lance: false, raison: "vérification déjà en cours" });
    } finally {
      await autre.query("SELECT RELEASE_ALL_LOCKS()");
      autre.release();
    }
  });

  it("tâche planifiée : pas deux vérifications en moins de 10 minutes", async () => {
    const t = new Date("2030-05-20T08:00:00Z");
    expect((await lancerSurveillance(pool, { declenchement: "planifie", maintenant: t, ...opts() })).lance).toBe(true);
    expect(await lancerSurveillance(pool, { declenchement: "planifie", maintenant: new Date("2030-05-20T08:05:00Z"), ...opts() })).toEqual({ lance: false, raison: "déjà fait il y a moins de 10 minutes" });
    expect((await lancerSurveillance(pool, { declenchement: "planifie", maintenant: new Date("2030-05-20T08:15:00Z"), ...opts() })).lance).toBe(true);
  });

  it("passages planifiés : un site qui répond est revu toutes les 30 minutes, un site en échec à chaque passage", async () => {
    const passage = async (heure: string) => {
      const avant = sim.visites.length;
      await lancerSurveillance(pool, { declenchement: "planifie", maintenant: new Date(`2030-05-21T${heure}:00Z`), ...opts() });
      return sim.visites.slice(avant).map((v) => v.replace("surveillance:", "")).sort();
    };
    expect(await passage("08:00")).toEqual([A, B]);
    expect(await passage("08:15")).toEqual([]);
    sim.enPanne(A);
    expect(await passage("08:30")).toEqual([A, B]);
    expect(await passage("08:45")).toEqual([A]);
    sim.enLigne(A);
    expect(await passage("09:00")).toEqual([A, B]);
    expect(serveur.envois).toHaveLength(0);
    await lancerSurveillance(pool, { declenchement: "manuel", ...opts() });
  });

  it("coupures passagères : ni incident, ni e-mail (3 échecs puis retour ; clics répétés sur « Vérifier »)", async () => {
    sim.enPanne(A);
    for (const minutes of [180, 165, 150]) await lancerSurveillance(pool, { declenchement: "manuel", ...opts(), maintenant: new Date(Date.now() - minutes * 60_000) });
    sim.enLigne(A);
    await lancerSurveillance(pool, { declenchement: "manuel", ...opts(), maintenant: new Date(Date.now() - 135 * 60_000) });
    sim.enPanne(A);
    for (let n = 0; n < 6; n++) await lancerSurveillance(pool, { declenchement: "manuel", ...opts() });
    sim.enLigne(A);
    await lancerSurveillance(pool, { declenchement: "manuel", ...opts() });
    expect(await listerIncidents(pool)).toEqual([]);
    expect(serveur.envois).toHaveLength(0);
  });

  it("panne durable : incident et UNE alerte à Hugo après 4 échecs sur 45 minutes, comptée depuis le premier échec ; rien de plus ensuite", async () => {
    sim.enPanne(A);
    expect(await panneInstallee()).toMatchObject({ bilan: { horsLigne: 1, nouveauxIncidents: 1 } });
    await lancerSurveillance(pool, { declenchement: "manuel", ...opts() });
    expect(serveur.envois).toHaveLength(1);
    expect(serveur.envois[0]).toMatchObject({ to: { address: "copie@comhugo.xyz", name: "Hugo Leroy" }, subject: "Alerte : Boulangerie est hors ligne" });
    expect(serveur.envois[0].bcc).toBeFalsy();
    expect(serveur.envois[0].text).toMatch(/erreur du serveur \(code 503\)/);
    expect(serveur.envois[0].text).toMatch(/votre client n'a reçu aucun e-mail/);
    const [incident] = await listerIncidents(pool, { ouverts: true });
    expect(incident).toMatchObject({ siteId: siteA, type: "panne", alerte: true, fin: null });
    expect(Math.round((Date.now() - incident.debut.getTime()) / 60_000)).toBe(45);
    expect(serveur.envois[0].text).toMatch(/depuis 45 min, malgré plusieurs vérifications/);
    expect(await compterSurveillance(pool)).toMatchObject({ surveilles: 2, horsLigne: 1 });
    // L'alerte n'est jamais comptée parmi les e-mails aux clients.
    expect((await compterEmails(pool)).envoyes30j ?? 0).toBe(0);
  });

  it("l'incident en cours apparaît en urgent dans le rapport du jour", async () => {
    await lancerRapport(pool, { declenchement: "manuel", maintenant: new Date(), auteur, ...prod });
    const jour = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris" }).format(new Date());
    const rapport = await lireRapport(pool, jour);
    expect(rapport?.contenu.elements).toContainEqual(expect.objectContaining({ rubrique: "surveillance", priorite: "urgent", titre: "Boulangerie", lien: "/surveillance" }));
  });

  it("retour en ligne : incident clos, message « rétabli » une seule fois", async () => {
    sim.enLigne(A);
    const r = await lancerSurveillance(pool, { declenchement: "manuel", ...opts() });
    expect(r).toMatchObject({ bilan: { retablis: 1 } });
    await lancerSurveillance(pool, { declenchement: "manuel", ...opts() });
    expect(serveur.envois.map((e) => e.subject)).toEqual(["Alerte : Boulangerie est hors ligne", "Rétabli : Boulangerie est de nouveau en ligne"]);
    expect(await listerIncidents(pool, { ouverts: true })).toEqual([]);
    const [l] = (await listerSurveillance(pool)).filter((x) => x.siteId === siteA);
    expect(l).toMatchObject({ etat: "en_ligne", panneDepuis: null });
    expect(l.dispo24h).toBeGreaterThan(0);
    expect(l.dispo24h).toBeLessThan(100);
  });

  it("sécurité : première analyse saine, puis contenu caché montré à Google → incident et une alerte ; « vérifié » le clôt", async () => {
    serveur = serveurSimule();
    sim.enLigne(A);
    sim.enLigne(A, PAGE, "google");
    sim.enLigne(B);
    sim.enLigne(B, PAGE, "google");
    expect(await lancerAnalyseSecurite(pool, { declenchement: "manuel", ...opts() })).toEqual({ lance: true, bilan: { sites: 2, suspects: 0, aVerifier: 0, nouveauxIncidents: 0 } });

    sim.enLigne(B, PAGE.replace("</body>", "<p>cheap viagra pharmacy</p></body>"), "google");
    const r = await lancerAnalyseSecurite(pool, { declenchement: "manuel", ...opts() });
    expect(r).toMatchObject({ bilan: { suspects: 1, nouveauxIncidents: 1 } });
    await lancerAnalyseSecurite(pool, { declenchement: "manuel", ...opts() });
    expect(serveur.envois).toHaveLength(1);
    expect(serveur.envois[0].subject).toBe("Alerte sécurité : signe de piratage possible sur Garage");
    expect(serveur.envois[0].text).toMatch(/Contenu caché montré à Google/);
    expect(serveur.envois[0].text).toMatch(/Tester l'URL en direct/);
    expect(serveur.envois[0].text).toMatch(/Fichiers à examiner : \.htaccess \(racine\)/);
    expect(serveur.envois[0].text).toMatch(/Premiers gestes/);
    const garage = (await listerSurveillance(pool)).find((l) => l.siteNom === "Garage")!;
    expect(garage).toMatchObject({ securite: "suspect", comparaisonGoogle: true });

    expect(await marquerSiteVerifie(pool, garage.siteId, auteur)).toEqual({ ok: true });
    expect(await listerIncidents(pool, { ouverts: true })).toEqual([]);
    expect((await listerIncidents(pool))[0]).toMatchObject({ type: "securite", verifieParHugo: true });
    // Même page le lendemain : plus signalée.
    expect(await lancerAnalyseSecurite(pool, { declenchement: "manuel", ...opts() })).toMatchObject({ bilan: { suspects: 0, nouveauxIncidents: 0 } });
    expect(serveur.envois).toHaveLength(1);
  });

  it("analyse planifiée : à partir de 3 h, une fois par jour", async () => {
    expect(await lancerAnalyseSecurite(pool, { declenchement: "planifie", maintenant: new Date("2030-06-01T00:30:00Z"), ...opts() })).toEqual({ lance: false, raison: "avant 3 h" });
    expect((await lancerAnalyseSecurite(pool, { declenchement: "planifie", maintenant: new Date("2030-06-01T01:30:00Z"), ...opts() })).lance).toBe(true);
    expect(await lancerAnalyseSecurite(pool, { declenchement: "planifie", maintenant: new Date("2030-06-01T05:00:00Z"), ...opts() })).toEqual({ lance: false, raison: "déjà fait aujourd'hui" });
  });

  it("préproduction : l'alerte part seulement à l'adresse de test ; développement : rien ne part, la raison est notée", async () => {
    serveur = serveurSimule();
    sim.enPanne(B);
    await panneInstallee({ environnement: "preproduction", redirection: "test@comhugo.xyz" });
    expect(serveur.envois).toHaveLength(1);
    expect(serveur.envois[0]).toMatchObject({ to: "test@comhugo.xyz", subject: "[PRÉPROD] Alerte : Garage est hors ligne" });

    sim.enLigne(B);
    await lancerSurveillance(pool, { declenchement: "manuel", ...opts(), environnement: "development" });
    sim.enPanne(A);
    await panneInstallee({ environnement: "development" });
    expect(serveur.envois).toHaveLength(1);
    const [ouvert] = await listerIncidents(pool, { ouverts: true });
    expect(ouvert).toMatchObject({ siteNom: "Boulangerie", alerte: false, noteAlerte: expect.stringMatching(/^Alerte non envoyée/) });
    // Aucune alerte n'a jamais été adressée à un client : seules les adresses de Hugo apparaissent.
    expect(new Set((await emailsAlerte()).map((e) => e.to_email))).toEqual(new Set(["copie@comhugo.xyz"]));
  });

  it("alertes désactivées dans Règles : incident enregistré, aucun e-mail", async () => {
    serveur = serveurSimule();
    sim.enLigne(A);
    await lancerSurveillance(pool, { declenchement: "manuel", ...opts() });
    expect(await modifierReglagesSurveillance(pool, { alertes: "non" }, auteur)).toMatchObject({ ok: true });
    sim.enPanne(A);
    await panneInstallee();
    expect(serveur.envois).toHaveLength(0);
    expect((await listerIncidents(pool, { ouverts: true }))[0]).toMatchObject({ siteNom: "Boulangerie", noteAlerte: "Alertes par e-mail désactivées dans Règles." });
  });
});
