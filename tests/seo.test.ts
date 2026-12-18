/** Audits SEO : robots.txt, lecture HTML, robot (site simulé), contrôles, notes, PageSpeed, rapport PDF. */
import { describe, expect, it } from "vitest";
import { debutPeriode, formatCleValide, type AuditComplet } from "@/lib/metier/seo";
import { evaluer, noter, type Constat } from "@/lib/seo/controles";
import { analyserHtml, lireSitemap, memeSite } from "@/lib/seo/html";
import { astuce, detecterConstructeur, reconnaitreConstructeur } from "@/lib/seo/astuces";
import { lirePagespeed } from "@/lib/seo/pagespeed";
import { altDepuisFichier, couper, nomDuSite, suggererTitre } from "@/lib/seo/suggestions";
import { genererRapport, texteSur } from "@/lib/seo/rapport-pdf";
import { explorer, ipInterne, PAUSE_MIN_MS } from "@/lib/seo/robot";
import { cheminAutorise, lireRobots } from "@/lib/seo/robots";
import { ORIGINE, outilsSimules, PAGES, REPONSE_PAGESPEED } from "./exemples/site-simule";

const niveaux = (c: Constat[]) => Object.fromEntries(c.map((k) => [k.code, k.niveau]));

describe("robots.txt", () => {
  const r = lireRobots(
    `# commentaire
User-agent: Googlebot
Disallow: /

User-agent: *
Disallow: /wp-admin/
Allow: /wp-admin/admin-ajax.php
Disallow: /*.pdf$
Disallow:
Crawl-delay: 3
Sitemap: /wp-sitemap.xml`,
    ORIGINE,
  );
  it("groupe « * » retenu, règle la plus longue, motifs * et $", () => {
    expect(r.delai).toBe(3);
    expect(r.sitemaps).toEqual([`${ORIGINE}/wp-sitemap.xml`]);
    expect(cheminAutorise(r, "/")).toBe(true);
    expect(cheminAutorise(r, "/wp-admin/options.php")).toBe(false);
    expect(cheminAutorise(r, "/wp-admin/admin-ajax.php")).toBe(true);
    expect(cheminAutorise(r, "/doc/tarifs.pdf")).toBe(false);
    expect(cheminAutorise(r, "/doc/tarifs.pdf?v=2")).toBe(true);
  });
  it("tout interdit / tout permis", () => {
    expect(cheminAutorise(lireRobots("User-agent: *\nDisallow: /", ORIGINE), "/contact/")).toBe(false);
    expect(cheminAutorise(lireRobots("User-agent: *\nDisallow:", ORIGINE), "/contact/")).toBe(true);
    expect(cheminAutorise(lireRobots("", ORIGINE), "/")).toBe(true);
  });
});

describe("lecture des pages", () => {
  it("titre, description, titres, mots (sans les scripts), images, liens, canonical", () => {
    const a = analyserHtml(PAGES[`${ORIGINE}/`].corps!, `${ORIGINE}/`);
    expect(a.titre).toBe("Boulangerie Martin - pains au levain et viennoiseries à Lyon");
    expect(a.description).toMatch(/^Boulangerie artisanale/);
    expect([a.h1, a.titres]).toEqual([1, [1, 2]]);
    expect(a.mots).toBeGreaterThanOrEqual(350);
    expect(a.mots).toBeLessThanOrEqual(365); // 350 mots du paragraphe + titres et textes des liens
    expect([a.images, a.imagesSansAlt]).toEqual([2, 1]);
    expect(a.liensInternes).toContain(`${ORIGINE}/pains/`);
    expect(a.liensInternes.some((l) => l.startsWith("mailto"))).toBe(false);
    expect(a.liensExternes).toEqual(["https://facebook.example/martin", "https://disparu.example/"]);
    expect(a.canonical).toBe(`${ORIGINE}/`);
    expect(a.viewport).toBe(true);
  });
  it("sitemap simple et index de sitemaps ; même site avec ou sans www", () => {
    expect(lireSitemap("<urlset><url><loc>https://a.example/?a=1&amp;b=2</loc></url></urlset>").pages).toEqual(["https://a.example/?a=1&b=2"]);
    expect(lireSitemap("<sitemapindex><sitemap><loc><![CDATA[https://a.example/s1.xml]]></loc></sitemap></sitemapindex>").sitemaps).toEqual(["https://a.example/s1.xml"]);
    expect(memeSite("https://www.a.example/x", "https://a.example/")).toBe(true);
    expect(memeSite("https://b.example/", "https://a.example/")).toBe(false);
  });
  it("adresses du réseau interne refusées", () => {
    for (const ip of ["127.0.0.1", "10.2.3.4", "192.168.1.1", "172.20.0.1", "169.254.169.254", "::1", "::ffff:127.0.0.1", "fd00::1"]) expect(ipInterne(ip)).toBe(true);
    for (const ip of ["109.234.160.1", "8.8.8.8", "2a00:1450::1"]) expect(ipInterne(ip)).toBe(false);
  });
});

describe("robot d'audit (site simulé)", () => {
  it("respecte robots.txt, une requête par seconde au plus, suit liens, redirections et sitemap", async () => {
    const { outils, lues, pauses } = outilsSimules();
    const e = await explorer(`${ORIGINE}/`, outils, 50);
    expect(lues[0]).toBe(`${ORIGINE}/robots.txt`);
    expect(lues).not.toContain(`${ORIGINE}/panier/`);
    expect(e.interdites).toEqual([`${ORIGINE}/panier/`]);
    expect(e.pages.map((p) => p.adresse.replace(ORIGINE, ""))).toEqual(["/", "/pains/", "/contact/", "/ancienne-page/", "/cassee/", "/orpheline/"]);
    expect(e.robots).toEqual({ statut: "present", bloqueTout: false, sitemaps: 1 });
    expect(e.sitemap).toMatchObject({ adresse: `${ORIGINE}/sitemap.xml`, pages: 5 });
    expect(e.httpVersHttps).toBe(true);
    expect(e.externes.map((x) => [x.adresse, x.statut])).toEqual([["https://facebook.example/martin", 200], ["https://disparu.example/", 404]]);
    // Chaque requête vers le site est précédée d'une pause d'au moins une seconde (les liens externes, sur d'autres sites, de 0,3 s).
    expect(pauses.filter((p) => p >= PAUSE_MIN_MS)).toHaveLength(lues.filter((l) => l.startsWith(ORIGINE) || l.startsWith("http://boulangerie")).length - 1);
  });

  it("limite de pages respectée ; Crawl-delay appliqué", async () => {
    const pages = { ...PAGES, [`${ORIGINE}/robots.txt`]: { statut: 200, type: "text/plain", corps: "User-agent: *\nCrawl-delay: 4" } };
    const { outils, pauses } = outilsSimules(pages);
    const e = await explorer(`${ORIGINE}/`, outils, 2);
    expect(e.pages).toHaveLength(2);
    expect(e.nonLues).toBeGreaterThan(0);
    expect(pauses).toContain(4000);
  });

  it("contrôles : chaque problème du site simulé est trouvé ; sans Google, la performance reste non vérifiée", async () => {
    const e = await explorer(`${ORIGINE}/`, outilsSimules().outils, 50);
    const c = evaluer(e, null);
    expect(niveaux(c)).toEqual({
      disponibilite: "correct", temps_reponse: "correct", https: "correct", robots_txt: "correct", sitemap: "correct",
      indexabilite: "a_ameliorer", canonical: "a_ameliorer", erreurs_http: "critique", liens_casses: "critique", redirections: "a_ameliorer",
      structure_url: "correct",
      title: "correct", meta_description: "critique", h1: "a_ameliorer", hierarchie: "a_ameliorer", contenu: "a_ameliorer", images_alt: "a_ameliorer",
      maillage: "a_ameliorer", duplication: "a_ameliorer",
      performance_generale: "non_verifie", core_web_vitals: "non_verifie", temps_chargement: "non_verifie", images_optimisees: "non_verifie",
      poids_pages: "non_verifie", ressources_bloquantes: "non_verifie", responsive: "correct",
    });
    const k = (code: string) => c.find((x) => x.code === code)!;
    expect(k("liens_casses").pages).toEqual([`${ORIGINE}/`]);
    expect(k("liens_casses").detail).toContain("1 lien interne cassé, 1 lien externe cassé (2 liens externes vérifiés)");
    expect(k("maillage").pages).toContain(`${ORIGINE}/orpheline/`);
    expect(k("duplication").pages.sort()).toEqual([`${ORIGINE}/orpheline/`, `${ORIGINE}/pains/`]);
    expect(k("performance_generale").detail).toContain("clé absente");
    expect(k("https").recommandation).toBeNull();

    const n = noter(c);
    expect(n.performance).toBe(100); // seul « affichage mobile » a pu être vérifié
    expect(n.technique).toBe(Math.round(((3 + 2 + 3 + 1 + 2 + 1) * 1 + (3 + 1 + 1) * 0.5) / 22 * 100));
    expect(n.globale).toBe(Math.round((n.technique! * 0.4 + n.editorial! * 0.35 + n.performance! * 0.25) / 1));
  });

  it("détail page par page avec correctifs tirés du contenu", async () => {
    const e = await explorer(`${ORIGINE}/`, outilsSimules().outils, 50);
    const c = evaluer(e, null);
    const el = (code: string, page: string) => c.find((k) => k.code === code)!.elements.filter((x) => x.page === `${ORIGINE}${page}`);
    expect(el("h1", "/pains/")).toEqual([{ page: `${ORIGINE}/pains/`, constat: "Aucun H1 ; le premier titre de la page est un H2 : « Pains ».", correctif: "Passer « Pains » en H1." }]);
    expect(el("hierarchie", "/pains/")[0]).toMatchObject({ constat: "H2 « Pains » suivi directement d'un H4 « Levain ».", correctif: expect.stringMatching(/^Passer « Levain » en H3/) });
    expect(el("images_alt", "/")[0].correctif).toContain("vitrine.jpg › « Vitrine »");
    expect(el("liens_casses", "/").map((x) => x.constat)).toEqual([`Lien vers ${ORIGINE}/cassee/ (erreur 404).`, "Lien externe vers https://disparu.example/ (erreur 404)."]);
    expect(el("redirections", "/")[0].correctif).toBe(`Remplacer le lien par ${ORIGINE}/pains/`);
    expect(el("erreurs_http", "/cassee/")[0].constat).toBe("Erreur 404 ; liens vers cette adresse depuis : /.");
    expect(el("meta_description", "/pains/")[0].correctif).toMatch(/^Description proposée, tirée du texte de la page .*« levain0 levain1/);
    expect(el("maillage", "/orpheline/")[0].constat).toContain("n'est trouvée que par le sitemap");
    expect(el("duplication", "/orpheline/")[0].constat).toBe("Texte identique à : /pains/.");
    expect(c.find((k) => k.code === "title")!.elements).toEqual([]); // contrôle correct : pas de détail
  });

  it("suggestions : nom du site, titre, texte alternatif, coupe", () => {
    expect(nomDuSite(["Accueil - Boulangerie Martin", "Nos pains | Boulangerie Martin", "Contact"])).toBe("Boulangerie Martin");
    expect(nomDuSite(["Accueil", "Contact"])).toBeNull();
    const a = analyserHtml("<h2>Pains au levain</h2><p>texte</p>", `${ORIGINE}/pains/`);
    expect(suggererTitre(a, `${ORIGINE}/pains/`, "Boulangerie Martin")).toBe("Pains au levain | Boulangerie Martin");
    expect(altDepuisFichier("https://a.example/wp-content/uploads/2024/05/facade-boulangerie_lyon-1024x768.webp")).toBe("Facade boulangerie lyon");
    expect(altDepuisFichier("https://a.example/wp-content/uploads/IMG_2034-scaled.jpg")).toBeNull();
    expect(altDepuisFichier("https://a.example/9f86d081884c.png")).toBeNull();
    expect(couper("un deux trois quatre cinq", 15)).toBe("un deux trois…");
  });

  it("site injoignable : disponibilité critique, le reste non vérifié (aucune note éditoriale inventée)", async () => {
    const e = await explorer(`${ORIGINE}/`, outilsSimules(PAGES, { injoignable: true }).outils, 50);
    const c = evaluer(e, null);
    const v = niveaux(c);
    expect(v.disponibilite).toBe("critique");
    expect(v.title).toBe("non_verifie");
    expect(v.robots_txt).toBe("non_verifie");
    expect(noter(c).editorial).toBeNull();
    expect(noter(c).performance).toBeNull();
  });
});

describe("Google PageSpeed", () => {
  it("lit la note, les mesures de laboratoire, les vrais visiteurs et les diagnostics", () => {
    const m = lirePagespeed(REPONSE_PAGESPEED, `${ORIGINE}/`)!;
    expect(m.note).toBe(62);
    expect(m.labo).toMatchObject({ lcpMs: 3400, cls: 0.02, tbtMs: 310 });
    expect(m.terrain).toEqual({
      source: "site",
      lcpMs: { valeur: 2900, categorie: "moyen" },
      inpMs: { valeur: 180, categorie: "rapide" },
      cls: { valeur: 0.05, categorie: "rapide" },
    });
    expect(m.diagnostics).toEqual({ ressourcesBloquantes: { score: 0.3, gainMs: 850 }, images: { score: 0.5, gainOctets: 420000 }, poidsOctets: 2_800_000, viewport: true });
    expect(lirePagespeed({ error: { code: 429 } }, ORIGINE)).toBeNull();
  });

  it("adresse du site sans « / » final : même page d'accueil", async () => {
    const e = await explorer(ORIGINE, outilsSimules().outils, 50);
    expect(e.depart).toBe(`${ORIGINE}/`);
    expect(e.pages[0]).toMatchObject({ adresse: `${ORIGINE}/`, statut: 200 });
  });

  it("contrôles de performance à partir des mesures ; erreur Google = non vérifié avec la raison", async () => {
    const e = await explorer(`${ORIGINE}/`, outilsSimules().outils, 50);
    const v = niveaux(evaluer(e, { mesures: lirePagespeed(REPONSE_PAGESPEED, `${ORIGINE}/`)! }));
    expect(v).toMatchObject({
      performance_generale: "a_ameliorer", core_web_vitals: "a_ameliorer", temps_chargement: "a_ameliorer", images_optimisees: "a_ameliorer",
      poids_pages: "a_ameliorer", ressources_bloquantes: "critique", responsive: "correct",
    });
    const c = evaluer(e, { erreur: "quota Google dépassé, réessayez plus tard" });
    expect(c.find((k) => k.code === "core_web_vitals")).toMatchObject({ niveau: "non_verifie", detail: expect.stringContaining("quota Google dépassé") });
  });
});

describe("réglages et rapport", () => {
  it("période de campagne : mois ou trimestre en cours", () => {
    expect(debutPeriode("2027-05-17", "mensuelle")).toBe("2027-05-01");
    expect(debutPeriode("2027-05-17", "trimestrielle")).toBe("2027-04-01");
    expect(debutPeriode("2027-12-31", "trimestrielle")).toBe("2027-10-01");
    expect(debutPeriode("2027-05-17", "aucune")).toBeNull();
  });
  it("format de la clé Google", () => {
    expect(formatCleValide("AIza" + "SyD-abcdefghijklmnopqrstuvwxyz12345") /* clé factice, coupée pour ne pas ressembler à une vraie */).toBe(true);
    expect(formatCleValide("mot de passe")).toBe(false);
  });
  it("constructeur de pages : reconnu, repéré dans le code, pistes adaptées", () => {
    expect(reconnaitreConstructeur("Divi Builder")).toBe("Divi");
    expect(reconnaitreConstructeur("Elementor Pro")).toBe("Elementor");
    expect(reconnaitreConstructeur("Gutenberg")).toBeNull();
    expect(detecterConstructeur('<div class="et_pb_section et_pb_section_0">')).toBe("Divi");
    expect(detecterConstructeur('<link href="/wp-content/plugins/elementor/assets/css/frontend.min.css">')).toBe("Elementor");
    expect(detecterConstructeur(PAGES[`${ORIGINE}/`].corps!)).toBeNull();
    expect(astuce("h1", "Divi")).toContain("Niveau du titre");
    expect(astuce("h1", "Elementor")).toContain("Balise HTML");
    expect(astuce("title", "Divi")).toMatch(/Options du thème.*extension SEO/s);
    expect(astuce("sitemap", "Elementor")).toContain("extension SEO");
    expect(astuce("h1", null)).toBeNull();
  });
  it("texte sûr pour les polices du PDF", () => {
    expect(texteSur("Évolution → 80 ≥ 50 · « œuvre » – ½")).toBe("Évolution -> 80 >= 50 · « œuvre » – ½");
  });
  it("rapport PDF généré", async () => {
    const e = await explorer(`${ORIGINE}/`, outilsSimules().outils, 50);
    const constats = evaluer(e, { mesures: lirePagespeed(REPONSE_PAGESPEED, `${ORIGINE}/`)! });
    const audit: AuditComplet = {
      id: "a", siteId: "s", statut: "termine", declenchement: "manuel", pages: e.pages.length, notes: noter(constats), erreur: null,
      demandeLe: new Date(), debut: new Date(), fin: new Date(), adresse: `${ORIGINE}/`, rapport: false,
      site: { id: "s", nom: "Boulangerie Martin", url: `${ORIGINE}/`, clientId: "c", clientNom: "Martin SARL", logo: null, typeSite: "vitrine" },
      pagespeed: lirePagespeed(REPONSE_PAGESPEED, `${ORIGINE}/`), constructeur: "Divi", constats,
      pagesLues: e.pages.map((p) => ({ url: p.adresse, statut: p.statut, redirection: p.redirection, dureeMs: p.duree, octets: p.octets, titre: p.analyse?.titre ?? null,
        description: null, h1: p.analyse?.h1 ?? null, mots: p.analyse?.mots ?? null, images: p.analyse?.images ?? null, imagesSansAlt: p.analyse?.imagesSansAlt ?? null,
        liensInternes: null, liensExternes: null, canonical: null, robots: null, indexable: true })),
      precedent: null, niveauxPrecedents: {},
    };
    const pdf = await genererRapport(audit);
    expect(pdf.subarray(0, 5).toString()).toBe("%PDF-");
    expect(pdf.length).toBeGreaterThan(3000);
    // Avec les recherches Google (Search Console) : section en plus.
    const avecGsc = await genererRapport(audit, undefined, {
      propriete: "sc-domain:boulangerie.fr", periode: { debut: "2030-04-20", fin: "2030-05-17" }, precedente: { debut: "2030-03-23", fin: "2030-04-19" },
      totaux: { clics: 1234, impressions: 56789, ctr: 0.0217, position: 11.5 }, totauxPrecedents: { clics: 1000, impressions: 50000, ctr: 0.02, position: 13 },
      requetes: [{ cle: "boulangerie tours", clics: 40, impressions: 900, ctr: 0.044, position: 3.2 }], pages: [],
      sitemaps: [{ adresse: "https://boulangerie.fr/sitemap.xml", envoyeLe: null, luLe: "2030-05-18", enAttente: false, index: false, erreurs: 1, avertissements: 0, urlsEnvoyees: 12 }],
    });
    expect(avecGsc.subarray(0, 5).toString()).toBe("%PDF-");
    expect(avecGsc.length).toBeGreaterThan(pdf.length);
  }, 60_000);
});
