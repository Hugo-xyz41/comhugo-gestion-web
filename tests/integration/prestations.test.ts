/** Prestations, périodes, renouvellements, devis et calendrier sur une vraie base MariaDB (voir base.ts). */
import { randomUUID } from "node:crypto";
import { mkdtempSync, readdirSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import type { Pool } from "mysql2/promise";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { lignes } from "@/lib/db";
import { archiverClient, creerClient, restaurerClient } from "@/lib/metier/clients";
import { creerDevis, listerDevisPrestation, modifierDevis } from "@/lib/metier/devis";
import { listerEcheances } from "@/lib/metier/echeances";
import { lirePieceJointe } from "@/lib/metier/fichiers";
import { listerFormules, modifierFormule } from "@/lib/metier/formules";
import { historiqueClient, historiquePrestation } from "@/lib/metier/historique";
import {
  archiverPrestation,
  changerEtape,
  compterRenouvellements,
  creerPrestation,
  lirePrestation,
  listerPeriodes,
  listerPrestations,
  listerPrestationsSite,
  modifierPeriode,
  modifierPrestation,
  renouveler,
  restaurerPrestation,
} from "@/lib/metier/prestations";
import { creerSite, lireSite } from "@/lib/metier/sites";
import { preparerBase, URL_TEST } from "./base";

const auteur = { userId: randomUUID(), contexte: { ip: "203.0.113.30", userAgent: "vitest" } };

const prestation = (p: Partial<Record<string, string>>) => ({
  type: "",
  intitule: "",
  formule: "",
  description: "",
  debut_contrat: "",
  statut: "",
  notes: "",
  debut: "",
  echeance: "",
  limite_devis: "",
  ht: "",
  tva: "",
  notes_periode: "",
  etape: "",
  ...p,
});
const periode = (p: Partial<Record<string, string>>) => ({ debut: "", echeance: "", limite_devis: "", ht: "", tva: "20", notes_periode: "", ...p });
const devis = (d: Partial<Record<string, string>>) => ({ numero: "", ht: "", envoye_le: "", signe_le: "", notes: "", ...d });

function idDe(r: { ok: boolean } & ({ id: string } | { erreur: string; champs?: unknown })): string {
  if (!r.ok || !("id" in r)) throw new Error(JSON.stringify(r));
  return r.id;
}

const pdf = (nom = "devis-signe.pdf", contenu = "%PDF-1.4\n% devis de test\n%%EOF\n") => new File([contenu], nom, { type: "application/pdf" });

describe.skipIf(!URL_TEST)("prestations et renouvellements sur base réelle", () => {
  let pool: Pool;
  let client = "";
  let vitrine = "";
  let boutique = "";
  let hebergement = "";
  let maintenance = "";
  let dossier = "";
  const formules: Record<string, string> = {};

  beforeAll(async () => {
    pool = await preparerBase();
    dossier = mkdtempSync(path.join(tmpdir(), "comhugo-fichiers-"));
    process.env.FICHIERS_DIR = dossier;
    client = idDe(await creerClient(pool, { nom: "Boulangerie Martin", statut: "actif", notes: "" }, auteur));
    const site = (nom: string, url: string, type_site: string) => ({ nom, url, type_site, contact_principal: "", date_debut: "", type_debut: "", notes: "" });
    vitrine = idDe(await creerSite(pool, client, site("Vitrine", "boulangerie-martin.example", "vitrine"), auteur));
    boutique = idDe(await creerSite(pool, client, site("Boutique", "boutique.boulangerie-martin.example", "ecommerce"), auteur));
    for (const f of await listerFormules(pool)) formules[f.code] = f.id;
  });
  afterAll(async () => {
    await pool?.end();
    if (dossier) rmSync(dossier, { recursive: true, force: true });
  });

  it("propose les 12 formules de la grille de Hugo, avec ses tarifs, et permet de les modifier", async () => {
    const liste = await listerFormules(pool);
    expect(liste).toHaveLength(12);
    expect(liste.slice(0, 3).map((f) => [f.nom, f.prix])).toEqual([
      ["Maintenance Essentielle – Vitrine standard", 36000],
      ["Maintenance Classique – Vitrine standard", 72000],
      ["Maintenance Premium – Vitrine standard", 144000],
    ]);
    expect(liste.map((f) => f.prix)).toEqual([36000, 72000, 144000, 48000, 96000, 180000, 84000, 144000, 264000, 108000, 192000, 360000]);
    expect(liste.map((f) => f.taille)).toEqual([...Array(3).fill("standard"), ...Array(3).fill("importante"), ...Array(3).fill("petite"), ...Array(3).fill("grosse")]);
    // Textes de Hugo : « vitrine » sur les deux tailles de vitrine, « boutique en ligne » sur les deux tailles de boutique.
    expect(liste[0].description).toContain("Offerte la 1ʳᵉ année pour tout site créé par Com'Hugo");
    expect(liste[3].inclus).toBe(liste[0].inclus);
    expect(liste[5].inclus).toContain("Limite d'intervention : 4h/mois");
    expect(liste[2].conditions).toContain("Gestion de boutique en ligne");
    expect(liste[6].inclus).toContain("Test de commande après chaque mise à jour majeure");
    expect(liste[9].inclus).toBe(liste[6].inclus);
    expect(liste[8].description).toContain("Pour une boutique à fort volume ou à enjeux commerciaux.");
    expect(liste[11].inclus).toContain("Limite d'intervention : 8h/mois");
    expect(liste[7].conditions).toBe("Non inclus :\n- Gestion quotidienne des commandes et du catalogue\n- Développement de nouvelles fonctionnalités\n- Rédaction de contenu\n- Licences et extensions payantes");
    expect(liste[10].resume).toContain("💳 Contrôle mensuel des paiements");
    expect(liste.every((f) => f.resume)).toBe(true);
    expect(await modifierFormule(pool, formules.vitrine_standard_1, { description: "", prix: "abc", inclus: "", conditions: "" }, auteur)).toMatchObject({
      ok: false,
      champs: { prix: expect.stringContaining("Montant invalide") },
    });
    expect(await modifierFormule(pool, formules.vitrine_standard_1, { description: "Essentiel", prix: "480", inclus: "Mises à jour", conditions: "" }, auteur)).toEqual({ ok: true });
    expect((await listerFormules(pool))[0]).toMatchObject({ prix: 48000, description: "Essentiel", conditions: null });
  });

  it("crée une prestation avec sa première période, dates et TTC calculés", async () => {
    hebergement = idDe(
      await creerPrestation(pool, vitrine, prestation({ type: "hebergement_domaine", intitule: "boulangerie-martin.fr", debut: "2026-05-01", ht: "180" }), auteur),
    );
    const p = await lirePrestation(pool, hebergement, "2027-01-15");
    expect(p).toMatchObject({ statut: "actif", debutContrat: "2026-05-01", libelle: "boulangerie-martin.fr", siteType: "vitrine" });
    // Échéance un an après, date limite 30 jours avant, TVA 20 % par défaut.
    expect(p?.periode).toMatchObject({ debut: "2026-05-01", echeance: "2027-04-30", limiteDevis: "2027-03-31", ht: 18000, taux: 2000, ttc: 21600, etape: "en_cours" });
    expect(p?.etat).toMatchObject({ code: "en_cours", joursAvantEcheance: 105 });
    // Le site porte maintenant le repère vert « hébergement / domaine ».
    expect((await lireSite(pool, vitrine))?.heberge).toBe(true);
    expect((await lireSite(pool, boutique))?.heberge).toBe(false);
  });

  it("garde les deux dates indépendantes, comme dans l'exemple du cahier des charges", async () => {
    const id = idDe(
      await creerPrestation(
        pool,
        boutique,
        prestation({ type: "hebergement", debut: "2026-05-01", echeance: "2027-04-30", limite_devis: "2027-04-15", ht: "120,50", tva: "5,5" }),
        auteur,
      ),
    );
    expect((await lirePrestation(pool, id))?.periode).toMatchObject({ echeance: "2027-04-30", limiteDevis: "2027-04-15", ht: 12050, taux: 550, ttc: 12713 });
  });

  it("contrôle les saisies et refuse les doublons", async () => {
    const r = await creerPrestation(pool, vitrine, prestation({ type: "", debut: "2026-02-30", tva: "300" }), auteur);
    expect(r).toMatchObject({ ok: false, champs: { type: expect.any(String), debut: expect.any(String), tva: expect.any(String) } });
    expect(await creerPrestation(pool, vitrine, prestation({ type: "autre", debut: "2026-01-01", ht: "10" }), auteur)).toMatchObject({
      ok: false,
      champs: { intitule: "Donnez un intitulé à cette prestation." },
    });
    expect(await creerPrestation(pool, vitrine, prestation({ type: "maintenance", debut: "2026-01-01" }), auteur)).toMatchObject({
      ok: false,
      champs: { ht: "Indiquez le tarif annuel HT." },
    });
    expect(
      await creerPrestation(pool, vitrine, prestation({ type: "hebergement", debut: "2026-01-01", echeance: "2025-12-31", ht: "10" }), auteur),
    ).toMatchObject({ ok: false, champs: { echeance: "L'échéance doit être après le début." } });
    expect(
      await creerPrestation(pool, vitrine, prestation({ type: "hebergement", debut: "2026-01-01", echeance: "2026-12-31", limite_devis: "2027-01-10", ht: "10" }), auteur),
    ).toMatchObject({ ok: false, champs: { limite_devis: "La date limite de signature doit précéder l'échéance." } });
    // Même type, même intitulé (accents et majuscules ignorés) sur le même site : doublon.
    expect(
      await creerPrestation(pool, vitrine, prestation({ type: "hebergement_domaine", intitule: "BOULANGERIE-MARTIN.FR", debut: "2026-01-01", ht: "10" }), auteur),
    ).toMatchObject({ ok: false, champs: { intitule: expect.stringContaining("déjà cette prestation") } });
    // Une formule e-commerce ne va pas sur un site vitrine ; une formule n'a pas de sens sans maintenance.
    expect(
      await creerPrestation(pool, vitrine, prestation({ type: "maintenance", formule: formules.ecommerce_petite_1, debut: "2026-01-01", ht: "10" }), auteur),
    ).toMatchObject({ ok: false, champs: { formule: "Cette formule est prévue pour les sites e-commerce." } });
    expect(
      await creerPrestation(pool, vitrine, prestation({ type: "hebergement", formule: formules.vitrine_standard_1, debut: "2026-01-01", ht: "10" }), auteur),
    ).toMatchObject({ ok: false, champs: { formule: expect.stringContaining("maintenance") } });
  });

  it("reprend le tarif de la formule quand il n'est pas saisi", async () => {
    maintenance = idDe(
      await creerPrestation(pool, vitrine, prestation({ type: "maintenance", formule: formules.vitrine_standard_1, debut: "2026-09-01", etape: "a_preparer" }), auteur),
    );
    const p = await lirePrestation(pool, maintenance);
    expect(p).toMatchObject({ formuleNom: "Maintenance Essentielle – Vitrine standard", formuleNiveau: 1 });
    expect(p?.periode).toMatchObject({ ht: 48000, ttc: 57600, echeance: "2027-08-31", etape: "a_preparer" });
    // Remise client : le prix saisi prime sur le catalogue (1 440 €) ; changer le catalogue ne touche pas la prestation.
    const remise = idDe(
      await creerPrestation(pool, boutique, prestation({ type: "maintenance", formule: formules.ecommerce_petite_2, debut: "2026-09-01", ht: "1000" }), auteur),
    );
    await modifierFormule(pool, formules.ecommerce_petite_2, { description: "", prix: "1500", inclus: "", conditions: "" }, auteur);
    expect((await lirePrestation(pool, remise))?.periode).toMatchObject({ ht: 100000, ttc: 120000 });
    await archiverPrestation(pool, remise, auteur);
    // Fiche du site : seulement les prestations de ce site, l'archivée en dernier.
    const duSite = await listerPrestationsSite(pool, boutique);
    expect(duSite.every((x) => x.siteId === boutique)).toBe(true);
    expect(duSite.at(-1)).toMatchObject({ id: remise });
    expect(duSite.at(-1)?.archiveLe).not.toBeNull();
    expect((await listerPrestationsSite(pool, vitrine)).map((x) => x.id)).toContain(maintenance);
    expect(await listerPrestationsSite(pool, "pas-un-identifiant")).toEqual([]);
  });

  it("suit les étapes du renouvellement avec les devis, sans jamais reculer", async () => {
    const [actuelle] = await listerPeriodes(pool, hebergement);
    expect((await creerDevis(pool, actuelle.id, devis({ numero: "" }), null, auteur)).ok).toBe(false);
    expect(await creerDevis(pool, actuelle.id, devis({ numero: "D-1", envoye_le: "2027-03-10", signe_le: "2027-03-01" }), null, auteur)).toMatchObject({
      ok: false,
      champs: { signe_le: "La signature ne peut pas précéder l'envoi." },
    });
    const d1 = idDe(await creerDevis(pool, actuelle.id, devis({ numero: "D-2027-014", ht: "180", envoye_le: "2027-03-10" }), null, auteur));
    expect((await lirePrestation(pool, hebergement))?.periode?.etape).toBe("devis_envoye");
    expect((await creerDevis(pool, actuelle.id, devis({ numero: "d-2027-014" }), null, auteur)).ok).toBe(false);

    // Un faux PDF est refusé ; le vrai est stocké hors du dossier public, en lecture seule pour le propriétaire.
    const faux = new File(["<html>pas un pdf</html>"], "devis.pdf", { type: "application/pdf" });
    expect(await modifierDevis(pool, d1, devis({ numero: "D-2027-014", envoye_le: "2027-03-10", signe_le: "2027-03-20" }), faux, auteur)).toMatchObject({
      ok: false,
      champs: { piece: "Seuls les fichiers PDF sont acceptés." },
    });
    expect((await lirePrestation(pool, hebergement))?.periode?.etape).toBe("devis_envoye");
    expect(await modifierDevis(pool, d1, devis({ numero: "D-2027-014", envoye_le: "2027-03-10", signe_le: "2027-03-20" }), pdf("../../Devis signé.pdf"), auteur)).toEqual({ ok: true });
    const [enregistre] = await listerDevisPrestation(pool, hebergement);
    expect(enregistre).toMatchObject({ signeLe: "2027-03-20", pieceNom: "Devis signé.pdf" });
    const fichiers = readdirSync(dossier);
    expect(fichiers).toHaveLength(1);
    expect(statSync(path.join(dossier, fichiers[0])).mode & 0o777).toBe(0o600);
    expect((await lirePieceJointe(pool, enregistre.pieceId!))?.contenu.toString()).toContain("%PDF-");
    expect((await lirePrestation(pool, hebergement))?.periode?.etape).toBe("devis_signe");

    // Retirer la date d'envoi ne fait pas reculer l'étape.
    await modifierDevis(pool, d1, devis({ numero: "D-2027-014", signe_le: "2027-03-20" }), null, auteur);
    expect((await lirePrestation(pool, hebergement))?.periode?.etape).toBe("devis_signe");
    expect(await changerEtape(pool, actuelle.id, "inconnue", auteur)).toMatchObject({ ok: false });
  });

  it("renouvelle pour un an : nouvelle période, précédente confirmée, sans doublon", async () => {
    const [precedente] = await listerPeriodes(pool, hebergement);
    expect(await renouveler(pool, hebergement, periode({ debut: "2027-04-30", ht: "190" }), auteur)).toMatchObject({
      ok: false,
      champs: { debut: expect.stringContaining("30 avril 2027") },
    });
    idDe(await renouveler(pool, hebergement, periode({ debut: "2027-05-01", ht: "190" }), auteur));
    const [nouvelle, ancienne] = await listerPeriodes(pool, hebergement);
    expect(nouvelle).toMatchObject({ debut: "2027-05-01", echeance: "2028-04-30", limiteDevis: "2028-03-31", ht: 19000, ttc: 22800, etape: "en_cours" });
    expect(ancienne).toMatchObject({ id: precedente.id, etape: "confirme" });
    // Une seconde demande identique (double clic) est refusée : la période existe déjà.
    expect((await renouveler(pool, hebergement, periode({ debut: "2027-05-01", ht: "190" }), auteur)).ok).toBe(false);
    expect(await listerPeriodes(pool, hebergement)).toHaveLength(2);
    // Une période qui en chevauche une autre est refusée.
    expect(await modifierPeriode(pool, nouvelle.id, periode({ debut: "2027-04-01", ht: "190" }), auteur)).toMatchObject({
      ok: false,
      erreur: expect.stringContaining("chevauchent"),
    });
  });

  it("modifie la date limite de signature et le note dans l'historique du contrat", async () => {
    const [actuelle] = await listerPeriodes(pool, hebergement);
    expect(
      await modifierPeriode(pool, actuelle.id, periode({ debut: "2027-05-01", echeance: "2028-04-30", limite_devis: "2028-04-15", ht: "190" }), auteur),
    ).toEqual({ ok: true });
    const [ligne] = await lignes<{ details: string | object }>(
      pool,
      "SELECT details FROM activity_log WHERE action = 'periode_modifiee' ORDER BY id DESC LIMIT 1",
    );
    const details = typeof ligne.details === "string" ? JSON.parse(ligne.details) : ligne.details;
    expect(details).toMatchObject({ ancienne_limite: "2028-03-31", limite: "2028-04-15", champs: ["limite_devis"] });
    const textes = (await historiquePrestation(pool, hebergement)).map((e) => e.texte);
    expect(textes[0]).toBe("Période modifiée : boulangerie-martin.fr (date limite de signature)");
    expect(textes).toEqual(expect.arrayContaining(["Renouvellement enregistré : boulangerie-martin.fr", "Prestation ajoutée : boulangerie-martin.fr"]));
    expect((await historiqueClient(pool, client)).map((e) => e.texte)).toContain("Devis modifié : D-2027-014 (boulangerie-martin.fr) (tarif HT, date de signature, devis signé (PDF))");
  });

  it("place les échéances sur le calendrier et compte les renouvellements", async () => {
    const autre = idDe(
      await creerPrestation(pool, boutique, prestation({ type: "autre", intitule: "Option sauvegardes", debut: "2026-02-01", ht: "60" }), auteur),
    );
    // Au 15 février 2027, l'option sauvegardes (échéance 31 janvier) a expiré.
    const aujourdhui = "2027-02-15";
    const avril = await listerEcheances(pool, "2027-04-01", "2027-04-30", {}, aujourdhui);
    expect(avril.map((e) => [e.libelle, e.echeance, e.heberge, e.siteType])).toEqual([
      ["Hébergement", "2027-04-30", true, "ecommerce"],
      ["boulangerie-martin.fr", "2027-04-30", true, "vitrine"],
    ]);
    expect(avril[1].etat.code).toBe("confirme");
    const janvier = await listerEcheances(pool, "2027-01-01", "2027-01-31", {}, aujourdhui);
    expect(janvier.map((e) => [e.prestationId, e.etat.code])).toEqual([[autre, "expire"]]);

    expect(await compterRenouvellements(pool, aujourdhui)).toEqual({
      aVenir60: 0,
      devisEnAttente: 0,
      signatureDepassee: 0,
      expires: 1,
      hebergements: 2,
    });
    expect(await compterRenouvellements(pool, "2027-04-10")).toMatchObject({ aVenir60: 1, signatureDepassee: 0 });
    expect(await compterRenouvellements(pool, "2027-04-20")).toMatchObject({ aVenir60: 1, signatureDepassee: 1 });

    // Résiliée : disparaît du calendrier et des comptes (sauf demande).
    const p = (await lirePrestation(pool, autre))!;
    await modifierPrestation(pool, autre, { type: "autre", intitule: "Option sauvegardes", formule: "", description: "", debut_contrat: p.debutContrat!, statut: "resilie", notes: "" }, auteur);
    expect(await listerEcheances(pool, "2027-01-01", "2027-01-31", {}, aujourdhui)).toEqual([]);
    expect(await listerEcheances(pool, "2027-01-01", "2027-01-31", { resiliees: true }, aujourdhui)).toHaveLength(1);
    expect((await compterRenouvellements(pool, aujourdhui)).expires).toBe(0);
    expect(await renouveler(pool, autre, periode({ debut: "2027-02-01", ht: "60" }), auteur)).toMatchObject({ ok: false, erreur: expect.stringContaining("résiliée") });
  });

  it("archive sans rien supprimer et bloque les modifications des clients archivés", async () => {
    expect(await archiverPrestation(pool, maintenance, auteur)).toEqual({ ok: true });
    expect((await listerPrestations(pool, {}, "2027-01-15")).map((p) => p.id)).not.toContain(maintenance);
    expect((await listerPrestations(pool, { toutes: true, archives: true }, "2027-01-15")).map((p) => p.id)).toContain(maintenance);
    expect((await renouveler(pool, maintenance, periode({ debut: "2027-09-01", ht: "480" }), auteur)).ok).toBe(false);
    expect(await restaurerPrestation(pool, maintenance, auteur)).toEqual({ ok: true });

    await archiverClient(pool, client, auteur);
    const [actuelle] = await listerPeriodes(pool, maintenance);
    expect(await changerEtape(pool, actuelle.id, "devis_envoye", auteur)).toMatchObject({ ok: false, erreur: expect.stringContaining("client est archivé") });
    expect(await listerEcheances(pool, "2027-01-01", "2028-12-31", {}, "2027-01-15")).toEqual([]);
    await restaurerClient(pool, client, auteur);
    expect(await changerEtape(pool, actuelle.id, "devis_envoye", auteur)).toEqual({ ok: true });
    const [etape] = (await historiquePrestation(pool, maintenance)).map((e) => e.texte);
    expect(etape).toBe("Étape du renouvellement modifiée : Maintenance : à préparer → devis envoyé");
  });
});
