/** Fiche technique sur base réelle : saisie, « Santé du site », extensions, contrôles automatiques (sources simulées), interventions. */
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import type { Pool } from "mysql2/promise";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { executer, lignes } from "@/lib/db";
import { creerClient } from "@/lib/metier/clients";
import { aujourdhuiParis } from "@/lib/metier/dates";
import { lireReglages, modifierReglagesTechnique } from "@/lib/metier/reglages";
import { creerSite } from "@/lib/metier/sites";
import {
  apercuSante,
  appliquerSante,
  compterInterventions,
  enregistrerExtension,
  lancerControles,
  lireFicheTechnique,
  listerExtensions,
  listerInterventions,
  marquerVerifiee,
  modifierProfil,
  supprimerExtension,
  viderSante,
} from "@/lib/metier/technique";
import type { Outils } from "@/lib/technique/sources";
import { preparerBase, URL_TEST } from "./base";

const auteur = { userId: randomUUID(), contexte: { ip: "203.0.113.42", userAgent: "vitest" } };
const SANTE = readFileSync(new URL("../exemples/sante-site.txt", import.meta.url), "utf8");

function idDe(r: { ok: boolean } & ({ id: string } | { erreur: string; champs?: unknown })): string {
  if (!r.ok || !("id" in r)) throw new Error(JSON.stringify(r));
  return r.id;
}

/** Sources publiques simulées : aucun appel réseau pendant les tests. */
function outils(appels: string[] = []): Outils {
  return {
    async json(url) {
      appels.push(url);
      if (url.includes("core/version-check")) return { offers: [{ current: "7.2" }] };
      if (url.includes("endoflife.date")) return [{ cycle: "8.4", eol: "2028-12-31" }, { cycle: "8.1", eol: "2025-12-31" }];
      if (url.includes("query_plugins")) {
        const nom = decodeURIComponent(url.match(/request\[search\]=([^&]*)/)![1]);
        if (nom === "Contact Form 7") return { plugins: [{ name: "Contact Form 7", slug: "contact-form-7", version: "6.2.6" }] };
        if (nom === "Yoast SEO") return { plugins: [{ name: "Yoast SEO &#8211; Advanced SEO", slug: "wordpress-seo", version: "29.0" }] };
        if (nom === "LiteSpeed Cache") return { plugins: [{ name: "LiteSpeed Cache", slug: "litespeed-cache", version: "7.1" }] };
        if (nom === "Hello Dolly") return { plugins: [{ name: "Hello Dolly", slug: "hello-dolly", version: "1.7.2" }] };
        return { plugins: [] }; // Monarch : extension payante
      }
      if (url.includes("plugin_information")) {
        const slug = url.match(/request\[slug\]=([^&]*)/)![1];
        if (slug === "contact-form-7") return { version: "6.2.6" };
        if (slug === "wordpress-seo") return { version: "29.0" };
        if (slug === "litespeed-cache") return { version: "7.1" };
        if (slug === "hello-dolly") return { error: "closed", closed: true };
        return { error: "Plugin not found." };
      }
      return null;
    },
    async certificat(hote) {
      return hote.startsWith("expire") ? { erreur: "certificat expiré" } : { expireLe: "2027-03-01", emetteur: "Let's Encrypt" };
    },
  };
}

describe.skipIf(!URL_TEST)("fiche technique sur base réelle", () => {
  let pool: Pool;
  let site: string;
  let autre: string;

  beforeAll(async () => {
    pool = await preparerBase();
    const client = idDe(await creerClient(pool, { nom: "Boulangerie Martin", statut: "actif", notes: "" }, auteur));
    const champs = { type_site: "vitrine", contact_principal: "", date_debut: "", type_debut: "", notes: "" };
    site = idDe(await creerSite(pool, client, { nom: "Vitrine", url: "boulangerie-martin.example", ...champs }, auteur));
    autre = idDe(await creerSite(pool, client, { nom: "Ancien", url: "expire.boulangerie-martin.example", ...champs }, auteur));
  });
  afterAll(async () => pool?.end());

  it("fiche vide signalée ; aucun mot de passe accepté dans la référence d'accès", async () => {
    expect((await lireFicheTechnique(pool, site)).alertes.map((a) => a.code)).toEqual(["fiche_vide"]);
    const r = await modifierProfil(pool, site, { reference_acces: "Mot de passe : Boulanger2026!" }, auteur);
    expect(r).toMatchObject({ ok: false, champs: { reference_acces: expect.stringContaining("jamais le mot de passe") } });
    expect(await modifierProfil(pool, site, { type_hebergement: "Mutualisé", reference_acces: "Bitwarden › Clients › Boulangerie", ssl_actif: "oui" }, auteur)).toEqual({ ok: true });
    const fiche = await lireFicheTechnique(pool, site);
    expect(fiche.profil).toMatchObject({ typeHebergement: "Mutualisé", sslActif: true, verifieLe: null });
    expect(fiche.alertes.map((a) => a.code)).toEqual(["fiche_a_verifier"]);
  });

  it("« Santé du site » : aperçu sans rien enregistrer, puis application (champs saisis à la main conservés)", async () => {
    expect(await apercuSante(pool, site, "n'importe quoi")).toMatchObject({ ok: false });
    const apercu = await apercuSante(pool, site, SANTE);
    if (!apercu.ok) throw new Error(apercu.erreur);
    expect(apercu.apercu.ajoutees).toHaveLength(5);
    expect(apercu.apercu.champs.map((c) => c.libelle)).toContain("Version PHP");
    expect(await listerExtensions(pool, site)).toEqual([]);

    const r = await appliquerSante(pool, site, SANTE, auteur);
    expect(r.ok).toBe(true);
    const fiche = await lireFicheTechnique(pool, site);
    expect(fiche.profil).toMatchObject({
      cms: "WordPress", wpVersion: "6.8.1", phpVersion: "8.1.31", constructeur: "Divi", typeHebergement: "Mutualisé",
      referenceAcces: "Bitwarden › Clients › Boulangerie", verifieLe: aujourdhuiParis(),
    });
    expect(fiche.extensions.map((e) => e.nom)).toEqual(["Contact Form 7", "LiteSpeed Cache", "Monarch Plugin", "Yoast SEO", "Hello Dolly"]);

    // Nouveau collage : une extension mise à jour, une désinstallée.
    const suivant = SANTE.replace("Yoast SEO: version: 25.1", "Yoast SEO: version: 29.0").replace(/Hello Dolly:.*\n/, "");
    const apercu2 = await apercuSante(pool, site, suivant);
    if (!apercu2.ok) throw new Error(apercu2.erreur);
    expect(apercu2.apercu).toMatchObject({ champs: [], ajoutees: [], modifiees: [{ nom: "Yoast SEO", avant: "25.1", apres: "29.0" }], retirees: ["Hello Dolly"], inchangees: 3 });
    await appliquerSante(pool, site, SANTE, auteur);
  });

  it("extensions : doublon refusé, identifiant saisi à la main conservé, retrait", async () => {
    expect(await enregistrerExtension(pool, site, null, { nom: "Yoast SEO", version: "1", active: "oui", verifiee_le: "", commentaires: "", identifiant: "" }, auteur))
      .toMatchObject({ ok: false, champs: { nom: expect.any(String) } });
    const id = idDe(await enregistrerExtension(pool, site, null, { nom: "Formulaire maison", version: "1.0", active: "oui", verifiee_le: "", commentaires: "Développée sur mesure", identifiant: "" }, auteur));
    const monarch = (await listerExtensions(pool, site)).find((e) => e.nom === "Monarch Plugin")!;
    expect(await enregistrerExtension(pool, site, monarch.id, { nom: "Monarch Plugin", version: "1.4.14", active: "oui", verifiee_le: "", commentaires: "", identifiant: "Pas Valide" }, auteur))
      .toMatchObject({ ok: false, champs: { identifiant: expect.any(String) } });
    expect(await supprimerExtension(pool, autre, id, auteur)).toMatchObject({ ok: false });
    expect(await supprimerExtension(pool, site, id, auteur)).toEqual({ ok: true });
  });

  it("contrôle de nuit : une fois par jour à partir de l'heure réglée ; versions, extensions retirées, certificats", async () => {
    await modifierProfil(pool, autre, { cms: "WordPress", php_version: "8.4.1" }, auteur);
    const avant = new Date("2026-12-13T05:00:00Z"); // 6 h à Paris : trop tôt
    expect(await lancerControles(pool, { declenchement: "planifie", outils: outils(), maintenant: avant })).toEqual({ lance: false, raison: "pas maintenant" });
    const maintenant = new Date("2026-12-13T07:30:00Z");
    const appels: string[] = [];
    const r = await lancerControles(pool, { declenchement: "planifie", outils: outils(appels), maintenant });
    expect(r).toEqual({ lance: true, bilan: { references: true, certificats: 2, erreursCertificat: 1, extensions: 5, nonJointes: 0, failles: null } });
    expect(await lancerControles(pool, { declenchement: "planifie", outils: outils(), maintenant })).toMatchObject({ lance: false });

    const fiche = await lireFicheTechnique(pool, site);
    expect(fiche.references.wordpress).toBe("7.2");
    expect(fiche.controle).toMatchObject({ sslExpireLe: "2027-03-01", sslEmetteur: "Let's Encrypt", sslErreur: null });
    const parNom = Object.fromEntries(fiche.extensions.map((e) => [e.nom, e]));
    expect(parNom["Contact Form 7"]).toMatchObject({ identifiant: "contact-form-7", derniereVersion: "6.2.6", annuaire: "present" });
    expect(parNom["Monarch Plugin"]).toMatchObject({ identifiant: null, annuaire: "absent" });
    expect(parNom["Hello Dolly"]).toMatchObject({ annuaire: "ferme" });
    expect(fiche.alertes.map((a) => [a.code, a.niveau])).toEqual([
      ["php_obsolete", "urgent"],
      ["extension_fermee", "urgent"],
      ["wp_retard", "attention"],
      ["extensions_retard", "attention"],
    ]);

    // Contrôle manuel d'un seul site : l'extension hors annuaire n'est pas recherchée de nouveau.
    appels.length = 0;
    expect(await lancerControles(pool, { declenchement: "manuel", siteId: site, outils: outils(appels) })).toMatchObject({ lance: true, bilan: { certificats: 1 } });
    expect(appels.some((u) => u.includes("Monarch"))).toBe(false);
    const [execution] = await lignes<{ n: number }>(pool, "SELECT COUNT(*) AS n FROM job_runs WHERE job = 'technique'");
    expect(Number(execution.n)).toBe(2);
  });

  it("source injoignable : valeurs précédentes conservées", async () => {
    const panne: Outils = { json: async () => null, certificat: async () => ({ erreur: "pas de réponse du site" }) };
    const r = await lancerControles(pool, { declenchement: "manuel", siteId: site, outils: panne });
    expect(r).toMatchObject({ lance: true, bilan: { references: false, extensions: 0 } });
    expect((await lireFicheTechnique(pool, site)).references.wordpress).toBe("7.2");
    expect((await listerExtensions(pool, site)).find((e) => e.nom === "Contact Form 7")?.derniereVersion).toBe("6.2.6");
  });

  it("interventions : urgences d'abord, délai de revérification réglable", async () => {
    const liste = await listerInterventions(pool);
    // À urgence égale, le site qui a le plus de points à traiter d'abord.
    expect(liste.map((i) => i.siteNom)).toEqual(["Vitrine", "Ancien"]);
    expect(liste[1].alertes[0].code).toBe("ssl_erreur");
    expect(await compterInterventions(pool)).toEqual({ urgentes: 2, total: 2, fichesVides: 0 });

    expect(await modifierReglagesTechnique(pool, { reverification: "3" }, auteur)).toMatchObject({ ok: false });
    expect(await modifierReglagesTechnique(pool, { reverification: "30" }, auteur)).toMatchObject({ ok: true });
    expect((await lireReglages(pool)).reverificationTechnique).toBe(30);
    await executer(pool, "UPDATE tech_profiles SET checked_on = '2026-01-01' WHERE site_id = ?", [site]);
    expect((await lireFicheTechnique(pool, site)).alertes.map((a) => a.code)).toContain("fiche_a_verifier");
    expect(await marquerVerifiee(pool, site, auteur)).toEqual({ ok: true });
    expect((await lireFicheTechnique(pool, site)).alertes.map((a) => a.code)).not.toContain("fiche_a_verifier");
  });

  it("erreur de collage : texte d'un autre site refusé sans confirmation, puis « Vider les extensions »", async () => {
    const [{ client_id: client }] = await lignes<{ client_id: string }>(pool, "SELECT client_id FROM sites WHERE id = ?", [site]);
    const ancien = idDe(await creerSite(pool, client, { nom: "Fiche vide", url: "vieux.boulangerie-martin.example", type_site: "vitrine", contact_principal: "", date_debut: "", type_debut: "", notes: "" }, auteur));
    // Texte copié sur un autre site (home_url différente de l'adresse de la fiche « Fiche vide »).
    const ailleurs = SANTE.replace("### wp-core ###\n", "### wp-core ###\n\nhome_url: https://www.autre-client.example\n");
    const apercu = await apercuSante(pool, ancien, ailleurs);
    if (!apercu.ok) throw new Error(apercu.erreur);
    expect(apercu.apercu.autreSite).toEqual({ lue: "https://www.autre-client.example", fiche: expect.stringContaining("vieux.boulangerie-martin.example") });
    const refus = await appliquerSante(pool, ancien, ailleurs, auteur);
    expect(refus).toMatchObject({ ok: false });
    expect(refus.ok ? "" : refus.erreur).toContain("rien n'a été enregistré");
    expect(await listerExtensions(pool, ancien)).toEqual([]);
    // Même domaine avec www et https : accepté sans confirmation.
    const meme = SANTE.replace("### wp-core ###\n", "### wp-core ###\n\nhome_url: https://www.vieux.boulangerie-martin.example/\n");
    expect((await apercuSante(pool, ancien, meme)).ok && (await apercuSante(pool, ancien, meme) as { apercu: { autreSite: unknown } }).apercu.autreSite).toBeNull();
    // Hugo confirme quand même (l'erreur du 15/12/2026), puis vide la fiche.
    await modifierProfil(pool, ancien, { type_hebergement: "Mutualisé", reference_acces: "Bitwarden › Ancien" }, auteur);
    expect(await appliquerSante(pool, ancien, ailleurs, auteur, { autreSiteConfirme: true })).toMatchObject({ ok: true });
    expect(await listerExtensions(pool, ancien)).toHaveLength(5);
    expect(await viderSante(pool, randomUUID(), { infos: true }, auteur)).toMatchObject({ ok: false });
    // Sans « infos » : seules les extensions partent.
    expect(await viderSante(pool, ancien, { infos: false }, auteur)).toEqual({ ok: true, extensions: 5 });
    expect(await listerExtensions(pool, ancien)).toEqual([]);
    expect((await lireFicheTechnique(pool, ancien)).profil).toMatchObject({ wpVersion: "6.8.1", theme: expect.any(String) });
    // Avec « infos » : WordPress, thème, PHP, serveur et date de vérification effacés ; hébergeur et accès gardés.
    await appliquerSante(pool, ancien, ailleurs, auteur, { autreSiteConfirme: true });
    expect(await viderSante(pool, ancien, { infos: true }, auteur)).toEqual({ ok: true, extensions: 5 });
    expect((await lireFicheTechnique(pool, ancien)).profil).toMatchObject({
      cms: "WordPress", wpVersion: null, theme: null, themeVersion: null, constructeur: null, phpVersion: null, baseVersion: null, serveur: null,
      verifieLe: null, typeHebergement: "Mutualisé", referenceAcces: "Bitwarden › Ancien",
    });
    // Les extensions du site voisin ne sont pas touchées ; l'opération est dans l'historique.
    expect((await listerExtensions(pool, site)).length).toBeGreaterThan(0);
    const [j] = await lignes<{ details: unknown }>(pool, "SELECT details FROM activity_log WHERE action = 'extensions_videes' AND entity_id = ? ORDER BY created_at DESC LIMIT 1", [ancien]);
    const details = typeof j.details === "string" ? JSON.parse(j.details) : j.details;
    expect(details).toMatchObject({ infos: true, extensions: expect.arrayContaining(["Yoast SEO"]) });
  });
});
