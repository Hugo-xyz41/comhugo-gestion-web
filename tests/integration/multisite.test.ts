/** Réseaux WordPress multisite sur base réelle : maintenance commune, sécurité / SEO / surveillance propres à chaque site. */
import { randomUUID } from "node:crypto";
import type { Pool } from "mysql2/promise";
import nodemailer, { type Transporter } from "nodemailer";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { executer, lignes } from "@/lib/db";
import { compterAccueil } from "@/lib/metier/accueil";
import { apercuClient } from "@/lib/metier/apercu-client";
import { creerClient } from "@/lib/metier/clients";
import { creerContact } from "@/lib/metier/contacts";
import { ajouterJours, aujourdhuiParis } from "@/lib/metier/dates";
import { modifierReglagesSmtp } from "@/lib/metier/emails";
import { modifierHebergement } from "@/lib/metier/hebergement";
import { apercuEmailMiseAJour, dernieresMisesAJour, enregistrerMiseAJour, listerMisesAJour, miseAJourAvecEmail } from "@/lib/metier/mises-a-jour";
import { creerPrestation, listerPrestationsSite } from "@/lib/metier/prestations";
import { donneesRapport, lirePeriode } from "@/lib/metier/rapport-maintenance";
import { rechercher } from "@/lib/metier/recherche";
import { lireReseau, perimetreDuSite, sitePrincipal } from "@/lib/metier/reseau";
import { archiverSite, creerSite, lireSite, modifierSite, restaurerSite } from "@/lib/metier/sites";
import { lancerSurveillance } from "@/lib/metier/surveillance";
import { lireTableau } from "@/lib/metier/tableau";
import { enregistrerExtension, lireFicheTechnique, listerInterventions, modifierProfil } from "@/lib/metier/technique";
import { tourneeMaintenance } from "@/lib/metier/tournee";
import type { Lecteur } from "@/lib/surveillance/lecture";
import { preparerBase, URL_TEST } from "./base";

const auteur = { userId: randomUUID(), contexte: { ip: "203.0.113.51", userAgent: "vitest" } };
function idDe(r: { ok: boolean } & ({ id: string } | { erreur: string; champs?: unknown })): string {
  if (!r.ok || !("id" in r)) throw new Error(JSON.stringify(r));
  return r.id;
}
const contact = { prenom: "Luc", nom: "Durand", fonction: "", email: "luc@durand.fr", email_secondaire: "", telephone: "", adresse: "", code_postal: "", ville: "", pays: "", notes: "" };
const champs = (nom: string, url: string, reseau = "") => ({ nom, url, type_site: "vitrine", contact_principal: "", date_debut: "", type_debut: "", notes: "", reseau });
const prestation = (p: Record<string, string>) => ({
  type: "", intitule: "", formule: "", description: "", debut_contrat: "", statut: "", notes: "",
  debut: "", echeance: "", limite_devis: "", ht: "", tva: "", notes_periode: "", etape: "", ...p,
});

describe.skipIf(!URL_TEST)("réseaux multisite", () => {
  let pool: Pool;
  let client: string;
  let principal: string;
  let paris: string;
  let lyon: string;
  let independant: string;
  const aujourdhui = aujourdhuiParis();
  const echeance = ajouterJours(aujourdhui, 120);
  const maintenance = prestation({ type: "maintenance", debut: ajouterJours(echeance, -364), echeance, ht: "360" });
  const envois: { subject: string; text: string }[] = [];
  const transport: Transporter = nodemailer.createTransport({
    name: "simule",
    version: "1",
    send(courrier: { data: { subject: string; text: string } }, rappel: (e: Error | null, info?: unknown) => void) {
      envois.push(courrier.data);
      rappel(null, { messageId: "<simule@comhugo.xyz>", response: "250 2.0.0 Ok: queued", accepted: [], rejected: [] });
    },
  } as never);

  beforeAll(async () => {
    pool = await preparerBase();
    client = idDe(await creerClient(pool, { nom: "Durand", statut: "actif", notes: "" }, auteur));
    await creerContact(pool, client, contact, auteur);
    principal = idDe(await creerSite(pool, client, champs("Durand", "https://durand.fr"), auteur));
    paris = idDe(await creerSite(pool, client, champs("Durand Paris", "https://durand.fr/paris", principal), auteur));
    lyon = idDe(await creerSite(pool, client, champs("Durand Lyon", "https://lyon.durand.fr"), auteur));
    independant = idDe(await creerSite(pool, client, champs("Autre site", "https://autre.fr"), auteur));
    idDe(await creerPrestation(pool, principal, maintenance, auteur));
    await modifierReglagesSmtp(pool, {
      hote: "mail.comhugo.xyz", port: "465", chiffrement: "ssl", utilisateur: "contact@comhugo.xyz", mot_de_passe: "Secret-SMTP-Tres-Long-42",
      nom_expediteur: "Com'Hugo", email_expediteur: "contact@comhugo.xyz", repondre_a: "", copie_cachee: "copie@comhugo.xyz",
    }, auteur);
  });
  afterAll(async () => pool?.end());

  it("rattacher un site existant ; refus des réseaux impossibles", async () => {
    expect(await modifierSite(pool, lyon, champs("Durand Lyon", "https://lyon.durand.fr", principal), auteur)).toEqual({ ok: true });
    expect(await lireSite(pool, lyon)).toMatchObject({ reseau: principal, reseauNom: "Durand", nbRattaches: 0 });
    expect(await lireSite(pool, principal)).toMatchObject({ reseau: null, nbRattaches: 2 });
    const refus = async (id: string, reseau: string) => {
      const s = (await lireSite(pool, id))!;
      const r = await modifierSite(pool, id, champs(s.nom, s.url, reseau), auteur);
      return r.ok ? "accepté" : r.champs?.reseau;
    };
    expect(await refus(principal, principal)).toMatch(/lui-même/);
    expect(await refus(principal, independant)).toMatch(/site principal d'un réseau/);
    expect(await refus(independant, paris)).toMatch(/Choisissez le site principal/);
    const autreClient = idDe(await creerClient(pool, { nom: "Martin", statut: "actif", notes: "" }, auteur));
    expect(await creerSite(pool, autreClient, champs("Martin", "https://martin.fr", principal), auteur)).toMatchObject({ ok: false, champs: { reseau: expect.stringMatching(/n'appartient pas à ce client/) } });
    // Une modification qui ne parle pas du réseau garde le rattachement.
    const { reseau: _r, ...sans } = champs("Durand Lyon", "https://lyon.durand.fr");
    await modifierSite(pool, lyon, { ...sans, notes: "x" }, auteur);
    expect((await lireSite(pool, lyon))!.reseau).toBe(principal);
  });

  it("un seul contrat de maintenance, sur le site principal", async () => {
    expect(await creerPrestation(pool, paris, maintenance, auteur)).toMatchObject({ ok: false, champs: { type: expect.stringMatching(/sur le site principal \(« Durand »\)/) } });
    expect(await listerPrestationsSite(pool, paris)).toEqual([]);
    const seul = idDe(await creerSite(pool, client, champs("Avec contrat", "https://contrat.fr"), auteur));
    idDe(await creerPrestation(pool, seul, maintenance, auteur));
    expect(await modifierSite(pool, seul, champs("Avec contrat", "https://contrat.fr", principal), auteur)).toMatchObject({ ok: false, champs: { reseau: expect.stringMatching(/son propre contrat/) } });
    await archiverSite(pool, seul, auteur);
    // Accueil : seul le site indépendant est « sans maintenance ».
    expect((await compterAccueil(pool)).sitesSansMaintenance).toBe(1);
    const t = await tourneeMaintenance(pool);
    expect(t.sites.map((s) => [s.nom, s.rattaches])).toEqual([["Durand", ["Durand Lyon", "Durand Paris"]]]);
    const fiches = (await lireTableau(pool)).flatMap((c) => c.fiches.map((f) => [c.cle === "hors-suivi", f.site.nom]));
    expect(fiches).toEqual([[false, "Durand"], [true, "Autre site"]]);
    expect((await rechercher(pool, "Durand Paris")).find((r) => r.id === paris)?.detail).toMatch(/Maintenance jusqu'au/);
    expect((await apercuClient(pool, client))!.sites.find((s) => s.id === paris)).toMatchObject({ reseauNom: "Durand", contrats: [] });
  });

  it("mise à jour notée une fois pour tout le réseau, depuis n'importe quel site ; un seul e-mail", async () => {
    idDe(await enregistrerMiseAJour(pool, paris, { confirme: "oui", date: ajouterJours(aujourdhui, -1), note: "WordPress" }, auteur));
    const [l] = await lignes<{ site_id: string }>(pool, "SELECT site_id FROM site_updates");
    expect(l.site_id).toBe(principal);
    const r = await miseAJourAvecEmail(pool, lyon, auteur, { environnement: "production", transport });
    expect(r).toMatchObject({ ok: true, envoye: true, destinataire: "luc@durand.fr" });
    expect(envois).toHaveLength(1);
    for (const s of [principal, paris, lyon]) {
      expect(await listerMisesAJour(pool, s)).toHaveLength(2);
      expect((await dernieresMisesAJour(pool)).get(s)).toBe(aujourdhui);
      expect((await apercuEmailMiseAJour(pool, s)).dejaAujourdhui).toBe(true);
      expect(await miseAJourAvecEmail(pool, s, auteur, { environnement: "production", transport })).toMatchObject({ ok: false, erreur: expect.stringMatching(/déjà parti/) });
    }
    expect((await dernieresMisesAJour(pool)).get(independant)).toBeUndefined();
    expect(envois.splice(0)).toHaveLength(1);
  });

  it("fiche technique héritée, alertes communes non répétées ; hébergement identique non recopié", async () => {
    await modifierProfil(pool, principal, { cms: "WordPress", wp_version: "6.0" }, auteur);
    idDe(await enregistrerExtension(pool, principal, null, { nom: "Yoast SEO", version: "25.0", active: "oui", verifiee_le: "", commentaires: "", identifiant: "wordpress-seo" }, auteur));
    const heb = { registrar: "", registrar_titulaire: "", hebergeur: "o2switch", hebergeur_titulaire: "hugo", serveur: "travers", lune: "abc" };
    expect(await modifierHebergement(pool, principal, heb, auteur)).toEqual({ ok: true });
    expect(await modifierHebergement(pool, paris, heb, auteur)).toEqual({ ok: true });
    expect(await lignes(pool, "SELECT host, host_lune FROM tech_profiles WHERE site_id = ?", [paris])).toEqual([{ host: null, host_lune: null }]);
    const f = await lireFicheTechnique(pool, paris);
    expect(f).toMatchObject({ profil: { wpVersion: "6.0", hebergeur: "o2switch", lune: "abc" }, heriteDe: { profil: true, extensions: true }, alertes: [] });
    expect(f.extensions.map((e) => [e.nom, e.siteId])).toEqual([["Yoast SEO", principal]]);
    const alertes = (await listerInterventions(pool, { avecFichesVides: true })).map((i) => i.siteNom);
    expect(alertes).toContain("Durand");
    expect(alertes).not.toContain("Durand Paris");
    expect(alertes).not.toContain("Durand Lyon");
  });

  it("sécurité et SEO propres à chaque site, vus côte à côte", async () => {
    for (const [s, note] of [[principal, "B"], [paris, "F"]])
      await executer(pool, "INSERT INTO site_observatory (site_id, grade, score, checked_at) VALUES (?, ?, 50, UTC_TIMESTAMP(3))", [s, note]);
    await executer(pool, "INSERT INTO seo_audits (id, site_id, trigger_kind, status, start_url, pages_limit, score_global, requested_at, finished_at) VALUES (?, ?, 'manuel', 'termine', 'https://lyon.durand.fr', 10, 82, UTC_TIMESTAMP(3), UTC_TIMESTAMP(3))", [randomUUID(), lyon]);
    const r = (await lireReseau(pool, lyon))!;
    expect(r.principal.nom).toBe("Durand");
    expect(r.sites.map((s) => [s.nom, s.principal, s.securite, s.seo])).toEqual([["Durand", true, "B", null], ["Durand Lyon", false, null, 82], ["Durand Paris", false, "F", null]]);
    expect(await lireReseau(pool, independant)).toBeNull();
    expect(await perimetreDuSite(pool, independant)).toBeNull();
    expect(await perimetreDuSite(pool, paris)).toMatchObject({ site: "https://durand.fr/paris", membre: true });
    expect(await sitePrincipal(pool, paris)).toBe(principal);
  });

  it("rapport client d'un site rattaché : contrat et mises à jour du réseau", async () => {
    const [a, m] = aujourdhui.split("-");
    const d = (await donneesRapport(pool, paris, lirePeriode(`m-${a}-${m}`, aujourdhui)!))!;
    expect(d.site.nom).toBe("Durand Paris");
    expect(d.misesAJour).toContain(aujourdhui);
    expect(d.contrat).toMatchObject({ echeance, sitesCouverts: 3 });
    expect((await donneesRapport(pool, principal, lirePeriode(`m-${a}-${m}`, aujourdhui)!))!.contrat).toMatchObject({ sitesCouverts: 3 });
  });

  it("panne du serveur : une seule alerte et un seul retour pour tout le réseau ; panne d'un seul site : alerte à son nom", async () => {
    const enPanne = new Set<string>();
    const lecteur: Lecteur = async (adresse) => ({ ok: true, statut: enPanne.has(adresse) ? 503 : 200, urlFinale: adresse, redirections: [], duree: 200, corps: "<html><head><title>Durand</title></head><body><h1>Durand</h1><p>Électricité générale, dépannage et rénovation depuis 1987.</p></body></html>" });
    const passer = async () => {
      let r;
      for (const min of [45, 30, 15, 0])
        r = await lancerSurveillance(pool, { declenchement: "manuel", environnement: "production", adresseApp: "https://gestor.wf", lecteur, transport, maintenant: new Date(Date.now() - min * 60_000) });
      return r;
    };
    for (const u of ["https://durand.fr", "https://durand.fr/paris", "https://lyon.durand.fr"]) enPanne.add(u);
    expect(await passer()).toMatchObject({ bilan: { sites: 4, horsLigne: 3, nouveauxIncidents: 3 } });
    expect(envois.map((e) => e.subject)).toEqual(["Alerte : 3 sites du même réseau sont hors ligne"]);
    expect(envois[0].text).toContain("Durand Lyon");
    const ids = await lignes<{ alert_email_id: string | null }>(pool, "SELECT DISTINCT alert_email_id FROM monitoring_incidents");
    expect(ids).toHaveLength(1);
    expect(ids[0].alert_email_id).not.toBeNull();
    envois.length = 0;
    enPanne.clear();
    await passer();
    expect(envois.map((e) => e.subject)).toEqual(["Rétabli : 3 sites du même réseau sont de nouveau en ligne"]);
    envois.length = 0;
    enPanne.add("https://lyon.durand.fr");
    await passer();
    expect(envois.map((e) => e.subject)).toEqual(["Alerte : Durand Lyon est hors ligne"]);
  });

  it("archivage : le site principal ne s'archive pas tant que des sites y sont rattachés ; détacher rend le site indépendant", async () => {
    expect(await archiverSite(pool, principal, auteur)).toMatchObject({ ok: false, erreur: expect.stringMatching(/porte la maintenance/) });
    expect(await archiverSite(pool, paris, auteur)).toEqual({ ok: true });
    expect(await modifierSite(pool, lyon, champs("Durand Lyon", "https://lyon.durand.fr"), auteur)).toEqual({ ok: true });
    expect(await lireReseau(pool, lyon)).toBeNull();
    expect(await archiverSite(pool, principal, auteur)).toEqual({ ok: true });
    expect(await restaurerSite(pool, paris, auteur)).toMatchObject({ ok: false, erreur: expect.stringMatching(/Restaurez d'abord le site principal/) });
  });
});
