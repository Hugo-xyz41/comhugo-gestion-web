/** Rappels de renouvellement sur base réelle : anti-doublon, rattrapage, changement de date, arrêt, tâche du matin, réglages. */
import { randomUUID } from "node:crypto";
import type { Pool } from "mysql2/promise";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { executer, lignes } from "@/lib/db";
import { creerClient } from "@/lib/metier/clients";
import { ajouterJours } from "@/lib/metier/dates";
import { creerDevis } from "@/lib/metier/devis";
import { historiquePrestation } from "@/lib/metier/historique";
import { changerEtape, creerPrestation, lirePrestation, modifierPeriode, modifierPrestation } from "@/lib/metier/prestations";
import {
  actualiserRappels,
  compterRappelsATraiter,
  dernieresExecutions,
  lancerCalcul,
  listerRappels,
  listerRappelsPrestation,
  traiterRappel,
} from "@/lib/metier/rappels";
import { lireReglages, modifierReglagesDevis, modifierReglagesRappels, REGLAGES_DEFAUT } from "@/lib/metier/reglages";
import { creerSite } from "@/lib/metier/sites";
import { preparerBase, URL_TEST } from "./base";

const auteur = { userId: randomUUID(), contexte: { ip: "203.0.113.40", userAgent: "vitest" } };
const vide = { intitule: "", formule: "", description: "", debut_contrat: "", statut: "", notes: "", echeance: "", limite_devis: "", tva: "", notes_periode: "", etape: "" };
const reglagesRappels = (r: Partial<Record<string, string>>) => ({ delais: "60, 45, 30, 15, 7, 1", rattrapage: "dernier", arret: "devis_signe", heure: "7", ...r });

function idDe(r: { ok: boolean } & ({ id: string } | { erreur: string; champs?: unknown })): string {
  if (!r.ok || !("id" in r)) throw new Error(JSON.stringify(r));
  return r.id;
}

describe.skipIf(!URL_TEST)("rappels de renouvellement sur base réelle", () => {
  let pool: Pool;
  let site = "";
  let n = 0;

  /** Prestation dont la date limite de signature est le 31/05/2030 (échéance 30/06/2030), loin de la date réelle. */
  async function nouvellePrestation(limite = "2030-05-31") {
    n += 1;
    const id = idDe(
      await creerPrestation(pool, site, { ...vide, type: "hebergement", intitule: `heb-${n}.example`, debut: "2029-07-01", ht: "120", limite_devis: limite }, auteur),
    );
    const p = await lirePrestation(pool, id);
    return { id, periode: p!.periode!.id };
  }
  const etats = async (prestationId: string) =>
    (await listerRappelsPrestation(pool, prestationId)).map((r) => `J-${r.delai}@${r.limiteDevis}:${r.statut}`).sort();

  beforeAll(async () => {
    pool = await preparerBase();
    const client = idDe(await creerClient(pool, { nom: "Fleuriste Durand", statut: "actif", notes: "" }, auteur));
    site = idDe(
      await creerSite(pool, client, { nom: "Fleurs", url: "fleurs-durand.example", type_site: "vitrine", contact_principal: "", date_debut: "", type_debut: "", notes: "" }, auteur),
    );
  });
  afterAll(async () => {
    await pool?.end();
  });

  it("crée le J-60 le jour même, jamais deux fois, puis le plus récent remplace le précédent", async () => {
    const { id, periode } = await nouvellePrestation();
    expect(await listerRappelsPrestation(pool, id)).toEqual([]); // date réelle bien avant J-60
    expect((await actualiserRappels(pool, { periodeId: periode, aujourdhui: "2030-03-31" })).crees).toBe(0);
    expect((await actualiserRappels(pool, { periodeId: periode, aujourdhui: "2030-04-01" })).crees).toBe(1);
    // Relancé autant de fois qu'on veut : aucun doublon.
    for (let i = 0; i < 3; i++) expect((await actualiserRappels(pool, { periodeId: periode, aujourdhui: "2030-04-01" })).crees).toBe(0);
    expect(await etats(id)).toEqual(["J-60@2030-05-31:a_traiter"]);
    const bilan = await actualiserRappels(pool, { periodeId: periode, aujourdhui: "2030-04-16" });
    expect(bilan).toMatchObject({ crees: 1, remplaces: 1 });
    expect(await etats(id)).toEqual(["J-45@2030-05-31:a_traiter", "J-60@2030-05-31:remplace"]);
  });

  it("la base refuse elle-même un doublon (prestation, date limite, délai)", async () => {
    const { periode } = await nouvellePrestation();
    await actualiserRappels(pool, { periodeId: periode, aujourdhui: "2030-04-01" });
    await expect(
      executer(
        pool,
        `INSERT INTO reminders (id, period_id, quote_deadline, offset_days, due_on, status, created_at, updated_at)
         VALUES (UUID(), ?, '2030-05-31', 60, '2030-04-01', 'a_traiter', UTC_TIMESTAMP(3), UTC_TIMESTAMP(3))`,
        [periode],
      ),
    ).rejects.toMatchObject({ code: "ER_DUP_ENTRY" });
  });

  it("un rappel traité n'est jamais recréé et reste dans l'historique ; pas de rafale de rattrapage", async () => {
    const { id, periode } = await nouvellePrestation();
    await actualiserRappels(pool, { periodeId: periode, aujourdhui: "2030-04-16" });
    const [rappel] = await listerRappelsPrestation(pool, id);
    expect(await traiterRappel(pool, rappel.id, "autre", "", auteur)).toMatchObject({ ok: false });
    expect(await traiterRappel(pool, rappel.id, "traite", "Client appelé, devis à envoyer", auteur)).toEqual({ ok: true });
    expect(await traiterRappel(pool, rappel.id, "ignore", "", auteur)).toMatchObject({ ok: false, erreur: "Ce rappel n'est plus à traiter." });
    await actualiserRappels(pool, { periodeId: periode, aujourdhui: "2030-04-16" });
    expect(await etats(id)).toEqual(["J-45@2030-05-31:traite"]);
    // Calcul manqué plusieurs jours : seul J-15 est créé (J-30 sauté), J-45 traité intact.
    await actualiserRappels(pool, { periodeId: periode, aujourdhui: "2030-05-20" });
    expect(await etats(id)).toEqual(["J-15@2030-05-31:a_traiter", "J-45@2030-05-31:traite"]);
    expect((await historiquePrestation(pool, id)).map((e) => e.texte)).toContain("Rappel traité : J-45 · heb-3.example — « Client appelé, devis à envoyer »");
  });

  it("date limite modifiée : rappels en attente obsolètes tout de suite, nouveaux calculés, traités conservés", async () => {
    const { id, periode } = await nouvellePrestation();
    await actualiserRappels(pool, { periodeId: periode, aujourdhui: "2030-05-20" });
    expect(await etats(id)).toEqual(["J-15@2030-05-31:a_traiter"]);
    const r = await modifierPeriode(pool, periode, { debut: "2029-07-01", echeance: "", limite_devis: "2030-06-15", ht: "120", tva: "20", notes_periode: "" }, auteur);
    expect(r).toEqual({ ok: true });
    expect(await etats(id)).toEqual(["J-15@2030-05-31:obsolete"]);
    await actualiserRappels(pool, { periodeId: periode, aujourdhui: "2030-06-01" });
    expect(await etats(id)).toEqual(["J-15@2030-05-31:obsolete", "J-15@2030-06-15:a_traiter"]);
    // Retour à l'ancienne date : l'ancien rappel obsolète redevient à traiter (pas de doublon), le nouveau devient obsolète.
    await modifierPeriode(pool, periode, { debut: "2029-07-01", echeance: "", limite_devis: "2030-05-31", ht: "120", tva: "20", notes_periode: "" }, auteur);
    await actualiserRappels(pool, { periodeId: periode, aujourdhui: "2030-05-20" });
    expect(await etats(id)).toEqual(["J-15@2030-05-31:a_traiter", "J-15@2030-06-15:obsolete"]);
  });

  it("s'arrête dès le devis signé, continue pendant « devis envoyé », reprend si l'étape revient en arrière", async () => {
    const { id, periode } = await nouvellePrestation();
    await creerDevis(pool, periode, { numero: "D-2030-1", ht: "120", envoye_le: "2030-04-10", signe_le: "", notes: "" }, null, auteur);
    await actualiserRappels(pool, { periodeId: periode, aujourdhui: "2030-04-16" });
    expect(await etats(id)).toEqual(["J-45@2030-05-31:a_traiter"]);
    expect(await changerEtape(pool, periode, "devis_signe", auteur)).toEqual({ ok: true });
    expect(await etats(id)).toEqual(["J-45@2030-05-31:sans_objet"]);
    await actualiserRappels(pool, { periodeId: periode, aujourdhui: "2030-05-20" });
    expect(await etats(id)).toEqual(["J-45@2030-05-31:sans_objet"]);
    await changerEtape(pool, periode, "devis_envoye", auteur);
    await actualiserRappels(pool, { periodeId: periode, aujourdhui: "2030-05-20" });
    expect(await etats(id)).toEqual(["J-15@2030-05-31:a_traiter", "J-45@2030-05-31:sans_objet"]);
  });

  it("s'arrête pour une prestation suspendue ou résiliée", async () => {
    const { id, periode } = await nouvellePrestation();
    await actualiserRappels(pool, { periodeId: periode, aujourdhui: "2030-04-16" });
    const p = await lirePrestation(pool, id);
    const r = await modifierPrestation(pool, id, { ...vide, type: "hebergement", intitule: p!.intitule ?? "", statut: "suspendu" }, auteur);
    expect(r).toEqual({ ok: true });
    expect(await etats(id)).toEqual(["J-45@2030-05-31:sans_objet"]);
    expect((await listerRappels(pool)).some((x) => x.prestationId === id)).toBe(false);
  });

  it("tâche du matin : pas avant l'heure réglée (Paris), une seule fois par jour, jamais deux en même temps", async () => {
    await executer(pool, "DELETE FROM job_runs");
    // 2 juin 2030, heure d'été : 04:30 UTC = 6 h 30 à Paris.
    expect(await lancerCalcul(pool, { declenchement: "planifie", maintenant: new Date("2030-06-02T04:30:00Z") })).toEqual({ lance: false, raison: "avant 7 h" });
    const premier = await lancerCalcul(pool, { declenchement: "planifie", maintenant: new Date("2030-06-02T05:05:00Z") });
    expect(premier).toMatchObject({ lance: true, aujourdhui: "2030-06-02" });
    expect(await lancerCalcul(pool, { declenchement: "planifie", maintenant: new Date("2030-06-02T18:00:00Z") })).toEqual({
      lance: false,
      raison: "déjà fait aujourd'hui",
    });
    // Hiver : 06:30 UTC = 7 h 30 à Paris, nouveau jour.
    expect(await lancerCalcul(pool, { declenchement: "planifie", maintenant: new Date("2030-12-02T06:30:00Z") })).toMatchObject({ lance: true });
    // Un calcul déjà en cours (verrou pris ailleurs) : le second ne fait rien.
    const autre = await pool.getConnection();
    await lignes(autre, "SELECT GET_LOCK(CONCAT(DATABASE(), ':comhugo_calcul_rappels'), 0)");
    expect(await lancerCalcul(pool, { declenchement: "manuel" })).toEqual({ lance: false, raison: "calcul déjà en cours" });
    await lignes(autre, "SELECT RELEASE_LOCK(CONCAT(DATABASE(), ':comhugo_calcul_rappels'))");
    autre.release();
    expect(await lancerCalcul(pool, { declenchement: "manuel" })).toMatchObject({ lance: true });
    const executions = await dernieresExecutions(pool);
    expect(executions.map((e) => [e.declenchement, e.statut])).toEqual([
      ["manuel", "reussi"],
      ["planifie", "reussi"],
      ["planifie", "reussi"],
    ]);
    expect(await compterRappelsATraiter(pool)).toBeGreaterThan(0);
  });

  it("réglages : valeurs par défaut, contrôle de saisie, effet sur les rappels et les nouvelles prestations", async () => {
    expect(await lireReglages(pool)).toEqual(REGLAGES_DEFAUT);
    expect(await modifierReglagesRappels(pool, reglagesRappels({ delais: "abc", heure: "25" }), auteur)).toMatchObject({
      ok: false,
      champs: { delais: expect.any(String), heure: "Heure invalide." },
    });
    expect(await modifierReglagesRappels(pool, reglagesRappels({ delais: "J-20, 10", rattrapage: "tous", heure: "6" }), auteur)).toEqual({
      ok: true,
      modifies: ["delaisRappels", "rattrapage", "heureCalcul"],
    });
    expect(await modifierReglagesRappels(pool, reglagesRappels({ delais: "20,10", rattrapage: "tous", heure: "6" }), auteur)).toEqual({ ok: true, modifies: [] });
    expect(await lireReglages(pool)).toMatchObject({ delaisRappels: [20, 10], rattrapage: "tous", heureCalcul: 6 });

    const { id, periode } = await nouvellePrestation();
    await actualiserRappels(pool, { periodeId: periode, aujourdhui: "2030-05-25" });
    // « tous » : J-20 et J-10 créés, un seul reste à traiter.
    expect(await etats(id)).toEqual(["J-10@2030-05-31:a_traiter", "J-20@2030-05-31:remplace"]);

    expect(await modifierReglagesDevis(pool, { delai_devis: "200", tva: "x" }, auteur)).toMatchObject({ ok: false });
    expect(await modifierReglagesDevis(pool, { delai_devis: "45", tva: "5,5" }, auteur)).toMatchObject({ ok: true });
    const nouvelle = idDe(
      await creerPrestation(pool, site, { ...vide, type: "hebergement", intitule: "reglages.example", debut: "2029-07-01", ht: "100" }, auteur),
    );
    expect((await lirePrestation(pool, nouvelle))?.periode).toMatchObject({ echeance: "2030-06-30", limiteDevis: ajouterJours("2030-06-30", -45), taux: 550 });
    const journal = await lignes<{ action: string }>(pool, "SELECT action FROM activity_log WHERE action = 'reglages_modifies'");
    expect(journal).toHaveLength(2);
  });
});
