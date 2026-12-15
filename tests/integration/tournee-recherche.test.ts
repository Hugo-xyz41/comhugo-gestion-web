/** Tournée de maintenance, failles connues (relevé de nuit), recherche rapide — base réelle. */
import { randomUUID } from "node:crypto";
import type { Pool } from "mysql2/promise";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { lignes } from "@/lib/db";
import { creerClient } from "@/lib/metier/clients";
import { creerContact } from "@/lib/metier/contacts";
import { ajouterJours, aujourdhuiParis } from "@/lib/metier/dates";
import { enregistrerMiseAJour } from "@/lib/metier/mises-a-jour";
import { creerPrestation } from "@/lib/metier/prestations";
import { rechercher } from "@/lib/metier/recherche";
import { creerSite } from "@/lib/metier/sites";
import {
  enregistrerCleWordfence, enregistrerExtension, etatFailles, lancerControles, lireFicheTechnique, modifierProfil, retirerCleWordfence,
} from "@/lib/metier/technique";
import { tourneeMaintenance } from "@/lib/metier/tournee";
import type { FailleConnue } from "@/lib/technique/failles";
import type { Outils } from "@/lib/technique/sources";
import { preparerBase, URL_TEST } from "./base";

const auteur = { userId: randomUUID(), contexte: { ip: "203.0.113.49", userAgent: "vitest" } };
function idDe(r: { ok: boolean } & ({ id: string } | { erreur: string; champs?: unknown })): string {
  if (!r.ok || !("id" in r)) throw new Error(JSON.stringify(r));
  return r.id;
}
const vide = { prenom: "", nom: "", fonction: "", email: "", email_secondaire: "", telephone: "", adresse: "", code_postal: "", ville: "", pays: "", notes: "" };
const champsSite = { type_site: "vitrine", contact_principal: "", date_debut: "", type_debut: "", notes: "" };
const prestation = (p: Record<string, string>) => ({
  type: "", intitule: "", formule: "", description: "", debut_contrat: "", statut: "", notes: "",
  debut: "", echeance: "", limite_devis: "", ht: "", tva: "", notes_periode: "", etape: "", ...p,
});
const extension = (nom: string, version: string, identifiant: string) => ({ nom, version, active: "oui", verifiee_le: "", commentaires: "", identifiant });

const FAILLE: FailleConnue = {
  id: "wf-1", slug: "contact-form-7", titre: "Contact Form 7 <= 6.0.5 - Unauthenticated Arbitrary File Upload", gravite: 9.8, niveau: "Critical",
  cve: "CVE-2026-0001", plages: [{ de: "*", deInclus: true, a: "6.0.5", aInclus: true }], corrigeeEn: ["6.0.6"],
  lien: "https://www.wordfence.com/threat-intel/vulnerabilities/id/wf-1", publieeLe: "2026-10-02",
};

describe.skipIf(!URL_TEST)("tournée, failles et recherche", () => {
  let pool: Pool;
  let garage: string;
  let boulangerie: string;
  let sansContrat: string;
  const aujourdhui = aujourdhuiParis();

  beforeAll(async () => {
    pool = await preparerBase();
    const client = idDe(await creerClient(pool, { nom: "Électricité Durand", statut: "actif", notes: "" }, auteur));
    await creerContact(pool, client, { ...vide, prenom: "Luc", nom: "Durand", email: "luc@durand.example", telephone: "06 12 34 56 78" }, auteur);
    garage = idDe(await creerSite(pool, client, { nom: "Durand Élec", url: "https://durand-elec.example", ...champsSite }, auteur));
    boulangerie = idDe(await creerSite(pool, client, { nom: "Boulangerie Durand", url: "https://boulangerie-durand.example", ...champsSite }, auteur));
    sansContrat = idDe(await creerSite(pool, client, { nom: "Vieux site", url: "https://vieux-durand.example", ...champsSite }, auteur));
    const echeance = ajouterJours(aujourdhui, 120);
    for (const s of [garage, boulangerie])
      idDe(await creerPrestation(pool, s, prestation({ type: "maintenance", debut: ajouterJours(echeance, -364), echeance, ht: "360" }), auteur));
    idDe(await creerPrestation(pool, sansContrat, prestation({ type: "hebergement", debut: ajouterJours(echeance, -364), echeance, ht: "90" }), auteur));
    await modifierProfil(pool, garage, { cms: "WordPress" }, auteur);
    idDe(await enregistrerExtension(pool, garage, null, extension("Contact Form 7", "6.0.1", "contact-form-7"), auteur));
    idDe(await enregistrerExtension(pool, garage, null, extension("Yoast SEO", "25.0", "wordpress-seo"), auteur));
    idDe(await enregistrerExtension(pool, boulangerie, null, extension("Contact Form 7", "6.0.6", "contact-form-7"), auteur));
  });
  afterAll(async () => pool?.end());

  it("failles : rien sans clé ; avec la clé, relevé de nuit, alerte urgente seulement sur la version touchée ; Wordfence en panne : liste gardée", async () => {
    const demandes: string[][] = [];
    const outils = (resultat: FailleConnue[] | { erreur: string }): Outils => ({
      json: async () => null,
      certificat: async () => ({ erreur: "pas de réponse du site" }),
      failles: async (cle, slugs) => {
        demandes.push([cle, ...[...slugs].sort()]);
        return resultat;
      },
    });
    expect(await lancerControles(pool, { declenchement: "manuel", outils: outils([FAILLE]) })).toMatchObject({ lance: true, bilan: { failles: null } });
    expect(demandes).toEqual([]);
    expect(await enregistrerCleWordfence(pool, "trop court", auteur)).toMatchObject({ ok: false });
    expect(await enregistrerCleWordfence(pool, "wf_cle_de_test_0123456789abcdef", auteur)).toEqual({ ok: true });
    const [stockee] = await lignes<{ value: string }>(pool, "SELECT value FROM app_settings WHERE setting_key = 'technique.wordfence_cle'");
    expect(stockee.value).not.toContain("wf_cle_de_test"); // chiffrée

    expect(await lancerControles(pool, { declenchement: "manuel", outils: outils([FAILLE]) })).toMatchObject({ lance: true, bilan: { failles: 1 } });
    expect(demandes).toEqual([["wf_cle_de_test_0123456789abcdef", "contact-form-7", "wordpress-seo"]]);
    expect(await etatFailles(pool)).toMatchObject({ configuree: true, nombre: 1, erreur: null });
    const touche = (await lireFicheTechnique(pool, garage)).alertes.find((a) => a.code === "extension_faille")!;
    expect(touche).toMatchObject({ niveau: "urgent" });
    expect(touche.message).toContain("corrigée en 6.0.6");
    expect((await lireFicheTechnique(pool, boulangerie)).alertes.map((a) => a.code)).not.toContain("extension_faille");

    // Contrôle d'un seul site : pas de relevé (le flux est lu une fois par nuit).
    expect(await lancerControles(pool, { declenchement: "manuel", siteId: garage, outils: outils([]) })).toMatchObject({ bilan: { failles: null } });
    // Wordfence en panne : la liste précédente est gardée, l'erreur est affichée.
    expect(await lancerControles(pool, { declenchement: "manuel", outils: outils({ erreur: "Wordfence injoignable" }) })).toMatchObject({ bilan: { failles: "erreur" } });
    expect(await etatFailles(pool)).toMatchObject({ erreur: "Wordfence injoignable", nombre: 1 });
    expect((await lireFicheTechnique(pool, garage)).alertes.map((a) => a.code)).toContain("extension_faille");
  });

  it("tournée : sites sous maintenance seulement, jamais mis à jour d'abord, extensions et failles listées, faits du mois à la fin", async () => {
    let t = await tourneeMaintenance(pool, aujourdhui);
    expect(t.sites.map((s) => s.nom)).toEqual(["Boulangerie Durand", "Durand Élec"]); // le site sans maintenance n'y est pas
    expect(t).toMatchObject({ total: 2, faits: 0 });
    const g = t.sites.find((s) => s.id === garage)!;
    expect(g.extensions).toEqual([{ nom: "Contact Form 7", version: "6.0.1", derniere: null, faille: true }]);
    expect(g.email).toMatchObject({ pret: true, destinataire: "luc@durand.example" });
    expect(g.alertes.map((a) => a.code)).toContain("extension_faille");

    // Une mise à jour ancienne pour la boulangerie : le garage (jamais fait) passe devant.
    await enregistrerMiseAJour(pool, boulangerie, { confirme: "oui", date: ajouterJours(aujourdhui, -200), note: "" }, auteur);
    t = await tourneeMaintenance(pool, aujourdhui);
    expect(t.sites.map((s) => s.nom)).toEqual(["Durand Élec", "Boulangerie Durand"]);
    // Fait aujourd'hui : compté et rangé à la fin.
    await enregistrerMiseAJour(pool, garage, { confirme: "oui", date: "", note: "" }, auteur);
    t = await tourneeMaintenance(pool, aujourdhui);
    expect(t.sites.map((s) => [s.nom, s.faitCeMois])).toEqual([["Boulangerie Durand", false], ["Durand Élec", true]]);
    expect(t.faits).toBe(1);
  });

  it("recherche rapide : sans accents ni majuscules, par contact, téléphone, site ; contrats en cours ; 2 lettres au moins", async () => {
    expect(await rechercher(pool, "d")).toEqual([]);
    const r = await rechercher(pool, "electricite");
    expect(r.filter((x) => x.type === "client").map((x) => x.titre)).toEqual(["Électricité Durand"]);
    const parTel = await rechercher(pool, "06 12 34");
    expect(parTel.find((x) => x.type === "client")).toMatchObject({ titre: "Électricité Durand", href: expect.stringMatching(/^\/clients\//) });
    expect(parTel.find((x) => x.type === "client")!.detail).toContain("Luc Durand");
    const sites = (await rechercher(pool, "DURAND ELEC")).filter((x) => x.type === "site");
    expect(sites).toHaveLength(1);
    expect(sites[0].detail).toMatch(/^Électricité Durand · Maintenance jusqu'au \d{2}\/\d{2}\/\d{4}$/);
    const tous = (await rechercher(pool, "durand")).filter((x) => x.type === "site").map((x) => x.titre);
    expect(tous).toEqual(["Boulangerie Durand", "Durand Élec", "Vieux site"]);
    expect(await rechercher(pool, "%_")).toEqual([]);
  });

  it("clé Wordfence retirée : plus de relevé", async () => {
    await retirerCleWordfence(pool, auteur);
    expect(await etatFailles(pool)).toMatchObject({ configuree: false });
  });
});
