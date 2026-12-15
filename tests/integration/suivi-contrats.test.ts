/** Fil du contrat (relances cochées), rapport de maintenance et prévisionnel sur base réelle. */
import { randomUUID } from "node:crypto";
import type { Pool } from "mysql2/promise";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { executer, lignes } from "@/lib/db";
import { creerClient } from "@/lib/metier/clients";
import { ajouterJours, aujourdhuiParis } from "@/lib/metier/dates";
import { cocherRelance, filsDesPrestations } from "@/lib/metier/fil-contrat";
import { lirePrevisionnel, vuesPrevisionnel } from "@/lib/metier/previsionnel";
import { creerPrestation, listerPrestationsSite } from "@/lib/metier/prestations";
import { donneesRapport, generationsDuSite, lirePeriode, noterGeneration } from "@/lib/metier/rapport-maintenance";
import { creerSite } from "@/lib/metier/sites";
import { preparerBase, URL_TEST } from "./base";

const auteur = { userId: randomUUID(), contexte: { ip: "203.0.113.47", userAgent: "vitest" } };

function idDe(r: { ok: boolean } & ({ id: string } | { erreur: string; champs?: unknown })): string {
  if (!r.ok || !("id" in r)) throw new Error(JSON.stringify(r));
  return r.id;
}

const prestation = (p: Record<string, string>) => ({
  type: "", intitule: "", formule: "", description: "", debut_contrat: "", statut: "", notes: "",
  debut: "", echeance: "", limite_devis: "", ht: "", tva: "", notes_periode: "", etape: "", ...p,
});

describe.skipIf(!URL_TEST)("suivi des contrats sur base réelle", () => {
  let pool: Pool;
  let site: string;
  let service: string;
  let periode: string;
  const aujourdhui = aujourdhuiParis();
  // Contrat qui se termine dans 40 jours : date limite de signature 30 jours avant (réglage par défaut), soit dans 10 jours.
  const echeance = ajouterJours(aujourdhui, 40);

  beforeAll(async () => {
    pool = await preparerBase();
    const client = idDe(await creerClient(pool, { nom: "Fleuriste Rose", statut: "actif", notes: "" }, auteur));
    site = idDe(await creerSite(pool, client, { nom: "Fleuriste", url: "https://fleuriste.example", type_site: "vitrine", contact_principal: "", date_debut: "2020-03-01", type_debut: "reprise", notes: "" }, auteur));
    service = idDe(await creerPrestation(pool, site, prestation({ type: "maintenance", debut: ajouterJours(echeance, -364), echeance, ht: "600" }), auteur));
    [{ id: periode }] = await lignes<{ id: string }>(pool, "SELECT id FROM service_periods WHERE service_id = ?", [service]);
  });
  afterAll(async () => pool?.end());

  it("relance cochée à l'avance, puis décochée (effacée) ; relance arrivée : faite puis à refaire", async () => {
    const [p] = await lignes<{ quote_deadline: string }>(pool, "SELECT quote_deadline FROM service_periods WHERE id = ?", [periode]);
    const limite = String(p.quote_deadline).slice(0, 10);
    expect(limite).toBe(ajouterJours(echeance, -30));
    expect(await cocherRelance(pool, periode, 3, true, auteur, aujourdhui)).toMatchObject({ ok: false, erreur: "Relance inconnue." });
    expect(await cocherRelance(pool, randomUUID(), 7, true, auteur, aujourdhui)).toMatchObject({ ok: false });

    // J-7 : dans 3 jours, cochée à l'avance.
    expect(await cocherRelance(pool, periode, 7, true, auteur, aujourdhui)).toEqual({ ok: true });
    // J-15 (arrivée il y a 5 jours) a déjà été créée par le calcul fait à l'enregistrement du contrat.
    const ordre = "SELECT offset_days, status FROM reminders WHERE period_id = ? ORDER BY offset_days";
    let rappels = await lignes<{ offset_days: number; status: string }>(pool, ordre, [periode]);
    expect(rappels).toEqual([{ offset_days: 7, status: "traite" }, { offset_days: 15, status: "a_traiter" }]);
    let fil = (await filsDesPrestations(pool, [{ id: service, type: "maintenance", statut: "actif", inactive: false }], aujourdhui)).get(service)!;
    expect(fil[0].evenements.filter((e) => e.type === "relance").map((e) => "etat" in e && [e.delai, e.etat])).toEqual([[15, "a_faire"], [7, "fait"], [1, "a_venir"]]);
    expect(await cocherRelance(pool, periode, 7, false, auteur, aujourdhui)).toEqual({ ok: true });
    expect(await lignes(pool, ordre, [periode])).toEqual([{ offset_days: 15, status: "a_traiter" }]);

    // J-15 : arrivée ; faite puis à refaire.
    expect(await cocherRelance(pool, periode, 15, true, auteur, aujourdhui)).toEqual({ ok: true });
    expect(await cocherRelance(pool, periode, 15, true, auteur, aujourdhui)).toEqual({ ok: true });
    expect(await cocherRelance(pool, periode, 15, false, auteur, aujourdhui)).toEqual({ ok: true });
    rappels = await lignes(pool, ordre, [periode]);
    expect(rappels).toEqual([{ offset_days: 15, status: "a_traiter" }]);
    const journal = await lignes<{ action: string }>(pool, "SELECT action FROM activity_log WHERE action IN ('rappel_traite', 'rappel_rouvert') ORDER BY id");
    expect(journal.map((j) => j.action)).toEqual(["rappel_traite", "rappel_rouvert", "rappel_traite", "rappel_rouvert"]);

    fil = (await filsDesPrestations(pool, [{ id: service, type: "maintenance", statut: "actif", inactive: false }], aujourdhui)).get(service)!;
    expect(fil[0].evenements.find((e) => e.type === "relance" && e.delai === 15)).toMatchObject({ etat: "a_faire", modifiable: true });

    // Devis signé : les relances sont arrêtées, on ne peut plus en cocher une nouvelle.
    await executer(pool, "UPDATE service_periods SET stage = 'devis_signe' WHERE id = ?", [periode]);
    expect(await cocherRelance(pool, periode, 1, true, auteur, aujourdhui)).toMatchObject({ ok: false, erreur: "Les relances sont arrêtées pour ce contrat." });
    await executer(pool, "UPDATE service_periods SET stage = 'en_cours' WHERE id = ?", [periode]);
  });

  it("rapport de maintenance : mises à jour, pannes, contrat ; génération notée", async () => {
    const avant = ajouterJours(aujourdhui, -20);
    for (const d of [aujourdhui, avant]) {
      await executer(pool, "INSERT INTO site_updates (id, site_id, done_on, created_at) VALUES (?, ?, ?, UTC_TIMESTAMP(3))", [randomUUID(), site, d]);
    }
    const maintenant = new Date();
    // Site créé 3 jours plus tôt : la panne d'il y a 90 minutes est mesurée en entier, même juste après minuit.
    await executer(pool, "UPDATE sites SET created_at = created_at - INTERVAL 3 DAY WHERE id = ?", [site]);
    await executer(pool, `INSERT INTO monitoring_incidents (id, site_id, kind, summary, started_at, ended_at, created_at, updated_at)
      VALUES (?, ?, 'panne', 'Hors ligne', ?, ?, UTC_TIMESTAMP(3), UTC_TIMESTAMP(3))`,
      [randomUUID(), site, new Date(maintenant.getTime() - 90 * 60_000), new Date(maintenant.getTime() - 30 * 60_000)]);
    const periodeRapport = lirePeriode(`a-${aujourdhui.slice(0, 4)}`, aujourdhui)!;
    const d = (await donneesRapport(pool, site, periodeRapport, maintenant))!;
    expect(d.site.nom).toBe("Fleuriste");
    expect(d.misesAJour).toEqual([avant, aujourdhui].filter((x) => x >= periodeRapport.debut));
    expect(d.misesAJour3Mois.nombre).toBe(2);
    expect(d.surveillance).toMatchObject({ pannes: 1, minutesPanne: 60 });
    expect(d.surveillance!.disponibilite).toBeLessThan(100);
    expect(d.contrat).toMatchObject({ libelle: "Maintenance", echeance });
    expect(d.seo.audit).toBeNull();
    expect(await donneesRapport(pool, randomUUID(), periodeRapport)).toBeNull();

    expect(await generationsDuSite(pool, site)).toEqual([]);
    await noterGeneration(pool, site, periodeRapport, auteur);
    const g = await generationsDuSite(pool, site);
    expect(g).toHaveLength(1);
    expect(g[0]).toMatchObject({ genre: "annee", debut: periodeRapport.debut, fin: periodeRapport.fin });
  });

  it("prévisionnel : le contrat compte dans le mois de son échéance", async () => {
    const vue = vuesPrevisionnel(aujourdhui)[0];
    const p = await lirePrevisionnel(pool, vue, aujourdhui);
    const [prest] = await listerPrestationsSite(pool, site);
    const m = p.mois.find((x) => x.cle === echeance.slice(0, 7))!;
    expect(m.renouvellements).toMatchObject([{ prestationId: service, statut: "a_renouveler", ht: 60000, siteNom: "Fleuriste" }]);
    expect(p.total).toMatchObject({ nombre: 1, ht: 60000, htMaintenance: 60000, ttc: prest.periode!.ttc });
    expect(p.pic?.cle).toBe(echeance.slice(0, 7));
  });
});
