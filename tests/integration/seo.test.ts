/** Audits SEO sur base réelle : file d'attente, audit complet (site et Google simulés), historique, campagne, clé chiffrée. */
import { randomUUID } from "node:crypto";
import type { Pool } from "mysql2/promise";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { executer, lignes } from "@/lib/db";
import { creerClient } from "@/lib/metier/clients";
import { ligneCoordonnees, lireCoordonnees, modifierCoordonnees } from "@/lib/metier/entreprise";
import { modifierReglagesSeo } from "@/lib/metier/reglages";
import {
  auditsDuSite,
  campagneAFaire,
  demanderAudit,
  enregistrerClePagespeed,
  etatClePagespeed,
  lancerTachesSeo,
  lireAudit,
  listerSitesSeo,
  retirerClePagespeed,
  traiterFile,
  type Outils,
} from "@/lib/metier/seo";
import { creerSite } from "@/lib/metier/sites";
import { lirePagespeed } from "@/lib/seo/pagespeed";
import { genererRapport } from "@/lib/seo/rapport-pdf";
import { outilsSimules, REPONSE_PAGESPEED } from "../exemples/site-simule";
import { preparerBase, URL_TEST } from "./base";

const auteur = { userId: randomUUID(), contexte: { ip: "203.0.113.42", userAgent: "vitest" } };
const CLE = "AIza" + "SyTEST-cle-factice-pour-les-tests-0123"; // clé factice, coupée pour ne pas ressembler à une vraie

function idDe(r: { ok: boolean } & ({ id: string } | { erreur: string })): string {
  if (!r.ok || !("id" in r)) throw new Error(JSON.stringify(r));
  return r.id;
}

function outils(clesRecues: string[]): Outils {
  return {
    robot: outilsSimules().outils,
    pagespeed: async (adresse, cle) => {
      clesRecues.push(cle);
      return { ok: true, mesures: lirePagespeed(REPONSE_PAGESPEED, adresse)! };
    },
  };
}

describe.skipIf(!URL_TEST)("audits SEO sur base réelle", () => {
  let pool: Pool;
  let site: string;
  let archive: string;

  beforeAll(async () => {
    pool = await preparerBase();
    const client = idDe(await creerClient(pool, { nom: "Boulangerie Martin", statut: "actif", notes: "" }, auteur));
    const champs = { type_site: "vitrine", contact_principal: "", date_debut: "", type_debut: "", notes: "" };
    site = idDe(await creerSite(pool, client, { nom: "Vitrine", url: "https://boulangerie-martin.example/", ...champs }, auteur));
    archive = idDe(await creerSite(pool, client, { nom: "Ancien", url: "https://ancien.example/", ...champs }, auteur));
    await executer(pool, "UPDATE sites SET archived_at = UTC_TIMESTAMP(3) WHERE id = ?", [archive]);
  });
  afterAll(async () => pool?.end());

  it("coordonnées de Com'Hugo : contrôlées, enregistrées, mises en forme pour le PDF", async () => {
    expect((await lireCoordonnees(pool)).nom).toBe("Com'Hugo");
    expect(await modifierCoordonnees(pool, { nom: "", email: "pas-un-mail", siret: "123", telephone: "abc" }, auteur)).toMatchObject({
      ok: false, champs: { nom: expect.any(String), email: expect.any(String), siret: expect.any(String), telephone: expect.any(String) },
    });
    const saisie = { nom: "Com'Hugo", responsable: "Responsable Test", adresse: "1 rue Test\n00000 Ville", telephone: "01 23 45 67 89", email: "test@example.fr", site: "example.fr", siret: "123 456 789 01234" };
    expect(await modifierCoordonnees(pool, saisie, auteur)).toMatchObject({ ok: true, modifies: expect.arrayContaining(["site", "siret"]) });
    const c = await lireCoordonnees(pool);
    expect(c).toMatchObject({ site: "https://example.fr", siret: "12345678901234" });
    expect(ligneCoordonnees(c)).toBe("Com'Hugo  ·  Responsable Test  ·  1 rue Test, 00000 Ville  ·  01 23 45 67 89  ·  test@example.fr  ·  example.fr  ·  SIRET 123 456 789 01234");
    expect(await modifierCoordonnees(pool, saisie, auteur)).toMatchObject({ ok: true, modifies: [] });
  });

  it("clé Google chiffrée en base, jamais en clair", async () => {
    expect(await enregistrerClePagespeed(pool, "pas une clé", auteur)).toMatchObject({ ok: false });
    expect(await enregistrerClePagespeed(pool, CLE, auteur)).toEqual({ ok: true });
    const [l] = await lignes<{ value: string }>(pool, "SELECT value FROM app_settings WHERE setting_key = 'seo.pagespeed_cle'");
    expect(l.value.startsWith("v1:")).toBe(true);
    expect(l.value).not.toContain(CLE);
    expect((await etatClePagespeed(pool)).configuree).toBe(true);
  });

  it("demande : une seule à la fois par site ; site archivé refusé", async () => {
    expect(await demanderAudit(pool, archive, auteur)).toMatchObject({ ok: false });
    idDe(await demanderAudit(pool, site, auteur));
    expect(await demanderAudit(pool, site, auteur)).toMatchObject({ ok: false, erreur: expect.stringContaining("déjà en attente") });
    expect((await listerSitesSeo(pool)).find((s) => s.siteId === site)?.enFile).toBe("en_attente");
  });

  it("traitement : audit complet enregistré (pages, constats, notes, mesures Google), clé transmise à Google", async () => {
    const cles: string[] = [];
    expect(await traiterFile(pool, { outils: outils(cles) })).toEqual({ traites: 1, echecs: 0 });
    expect(cles).toEqual([CLE]);
    const [resume] = await auditsDuSite(pool, site);
    expect(resume.statut).toBe("termine");
    const a = (await lireAudit(pool, resume.id))!;
    expect(a.pages).toBe(6);
    expect(a.pagesLues).toHaveLength(6);
    expect(a.constats).toHaveLength(26);
    expect(a.notes.performance).not.toBeNull();
    expect(a.pagespeed?.note).toBe(62);
    expect(a.constats.find((k) => k.code === "erreurs_http")).toMatchObject({ niveau: "critique", pages: ["https://boulangerie-martin.example/cassee/"] });
    expect(a.precedent).toBeNull();
    expect(a.constats.find((k) => k.code === "h1")?.elements).toContainEqual(expect.objectContaining({ page: "https://boulangerie-martin.example/pains/", correctif: "Passer « Pains » en H1." }));
    expect(a.constructeur).toBeNull(); // ni fiche technique, ni Divi / Elementor dans le code du site simulé
    const pdf = await genererRapport(a);
    expect(pdf.subarray(0, 5).toString()).toBe("%PDF-");
  }, 60_000);

  it("deuxième audit sans clé : performance « non vérifiée » sauf l'affichage mobile, comparaison avec le précédent", async () => {
    await retirerClePagespeed(pool, auteur);
    idDe(await demanderAudit(pool, site, auteur));
    const cles: string[] = [];
    await traiterFile(pool, { outils: outils(cles) });
    expect(cles).toEqual([]);
    const [dernier, premier] = await auditsDuSite(pool, site);
    const a = (await lireAudit(pool, dernier.id))!;
    expect(a.precedent?.id).toBe(premier.id);
    expect(a.niveauxPrecedents.performance_generale).toBe("a_ameliorer");
    expect(a.constats.find((k) => k.code === "performance_generale")?.niveau).toBe("non_verifie");
    expect(a.pagespeed).toBeNull();
    expect((await listerSitesSeo(pool)).find((s) => s.siteId === site)?.precedent?.id).toBe(premier.id);
  }, 60_000);

  it("constructeur pris dans la fiche technique du site", async () => {
    await executer(pool, "INSERT INTO tech_profiles (site_id, builder, created_at, updated_at) VALUES (?, 'Divi Builder', UTC_TIMESTAMP(3), UTC_TIMESTAMP(3))", [site]);
    idDe(await demanderAudit(pool, site, auteur));
    await traiterFile(pool, { outils: outils([]) });
    const [dernier] = await auditsDuSite(pool, site);
    expect((await lireAudit(pool, dernier.id))?.constructeur).toBe("Divi");
  }, 60_000);

  it("audit interrompu par un redémarrage : marqué en échec au passage suivant", async () => {
    const id = idDe(await demanderAudit(pool, site, auteur));
    await executer(pool, "UPDATE seo_audits SET status = 'en_cours' WHERE id = ?", [id]);
    await traiterFile(pool, { outils: outils([]) });
    expect((await lireAudit(pool, id))).toMatchObject({ statut: "echec", erreur: expect.stringContaining("interrompu") });
  });

  it("campagne : une fois par mois, sites actifs seulement ; « jamais » la désactive", async () => {
    const maintenant = new Date("2027-03-10T08:00:00Z");
    expect(await campagneAFaire(pool, maintenant)).toBe(true);
    const r = await lancerTachesSeo(pool, { outils: outils([]), maintenant });
    expect(r.campagne).toBe(1);
    expect(r.bilan).toEqual({ traites: 1, echecs: 0 });
    expect(await campagneAFaire(pool, maintenant)).toBe(false);
    expect(await campagneAFaire(pool, new Date("2027-04-02T08:00:00Z"))).toBe(true);
    await modifierReglagesSeo(pool, { campagne: "aucune" }, auteur);
    expect(await campagneAFaire(pool, new Date("2027-04-02T08:00:00Z"))).toBe(false);
    const [campagne] = await auditsDuSite(pool, site);
    expect(campagne.declenchement).toBe("campagne");
    expect(await auditsDuSite(pool, archive)).toEqual([]);
  }, 60_000);
});
