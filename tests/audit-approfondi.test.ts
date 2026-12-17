/** Audit approfondi : relevé des pages, contrôles automatiques, vérification de la réponse de l'IA, rapport HTML. */
import { describe, expect, it } from "vitest";
import { collecterPage, telephoneNormalise } from "@/lib/audit/collecte";
import { schemaContenu, type ContenuAudit } from "@/lib/audit/contenu";
import { controlerSite } from "@/lib/audit/controles";
import { consignes, contenuPourIA, coutCentimes, verifierReponse } from "@/lib/audit/ia";
import { rapportHtml } from "@/lib/audit/rapport-html";
import { ORIGINE_RESTO, PAGES_RESTO, REPONSE_IA } from "./exemples/site-restaurant";

const pages = ["/", "/menus/", "/mentions-legales/"].map((c) => collecterPage(PAGES_RESTO[`${ORIGINE_RESTO}${c}`].corps!, `${ORIGINE_RESTO}${c}`));

describe("audit approfondi", () => {
  it("relève ce qui est réellement dans la page", () => {
    const [accueil] = pages;
    expect(accueil.traceurs).toEqual([{ nom: "Google Analytics / gtag", bloque: false }]);
    expect(accueil.consentement).toBe("Complianz");
    expect(accueil.ressourcesExternes).toEqual(["Polices Google (fonts.googleapis.com)"]);
    expect(accueil.donneesStructurees).toEqual(["Organization"]);
    expect(accueil.emails).toEqual(["trattoria@ex.comgmail.com"]);
    expect(accueil.telephones).toEqual(["02 54 00 00 01"]);
    expect(accueil.adresses[0]).toContain("5 rue du Pont 41400 Montrichard");
    expect(accueil.pdfs).toEqual([`${ORIGINE_RESTO}/carte-12-11-2026.pdf`]);
    expect(accueil.images).toEqual([
      { src: `${ORIGINE_RESTO}/grande-photo.jpg`, alt: "", differee: false },
      { src: `${ORIGINE_RESTO}/logo.png`, alt: "Logo La Trattoria", differee: true },
    ]);
    expect(accueil.texte).toContain("Découvrez nos menus su place et à emporter.");
    expect(accueil.texte).not.toContain("gtag");
    expect(accueil.titres.map((t) => t.niveau)).toEqual([2, 1]);
    // Script bloqué par l'outil de consentement : pas signalé comme libre.
    const bloque = collecterPage('<html><head><script type="text/plain" data-category="statistics" src="https://www.googletagmanager.com/gtag/js?id=G-1"></script></head><body>x</body></html>', `${ORIGINE_RESTO}/`);
    expect(bloque.traceurs).toEqual([{ nom: "Google Analytics / gtag", bloque: true }]);
    expect(telephoneNormalise("+33 (0)2 54 93 07 95")).toBe("02 54 93 07 95");
  });

  it("contrôles automatiques : RGPD, e-mail cassé, mentions légales, images, Hn, PDF, image de partage", () => {
    const r = controlerSite({
      pages, poidsImages: new Map([[`${ORIGINE_RESTO}/grande-photo.jpg`, 791_000], [`${ORIGINE_RESTO}/logo.png`, 12_000]]),
      httpVersHttps: true, sitemap: false, robotsBloqueTout: false, pagesEnErreur: [], externesCasses: [],
    });
    const titres = r.items.map((i) => i.title);
    expect(r.items.find((i) => i.cat === "RGPD")).toMatchObject({ type: "check", prio: "urgent", title: "Google Analytics / gtag : chargé sans attendre le consentement ?" });
    expect(r.items.find((i) => i.cat === "Contact")!.blocks).toEqual([{ k: "swap", before: "trattoria@ex.comgmail.com", after: "trattoria@gmail.com" }]);
    const legal = r.items.find((i) => i.cat === "Légal")!;
    expect(legal.title).toBe("Mentions légales incomplètes");
    expect(JSON.stringify(legal.blocks)).toContain("SIRET");
    expect(JSON.stringify(legal.blocks)).not.toContain("hébergeur"); // « Hébergé par o2switch » est bien présent
    expect(titres).toHaveLength(r.items.length);
    expect(r.seo.map((s) => s.title)).toEqual(expect.arrayContaining([
      "Hiérarchie des titres (H1, H2…)", "1 image trop lourde", "1 image sans texte alternatif", "Polices et icônes chargées depuis des serveurs externes",
      "Déclarer l'entreprise en données structurées", "Une seule image de partage pour tout le site", "Des adresses stables pour les PDF",
    ]));
    expect(r.seo.find((s) => s.title === "1 image trop lourde")!.why).toContain("grande-photo.jpg** (791 ko)");
    expect(r.good.map((g) => g.title)).toEqual(expect.arrayContaining(["Aucun lien cassé", "HTTPS", "Langue déclarée"]));
  });

  it("réponse de l'IA vérifiée : texte cité introuvable écarté, titres rattachés aux vraies pages, JSON-LD valide seulement", () => {
    const r = verifierReponse(REPONSE_IA, pages);
    expect(r.items.map((i) => i.title)).toEqual(["Accueil : fautes dans l'introduction", "Deux adresses différentes : 3 ou 5 rue du Pont ?"]);
    expect(r.items[0].blocks).toEqual([{ k: "swap", before: "menus su place", after: "menus sur place" }]);
    expect(r.items[1]).toMatchObject({ type: "check", source: "ia" });
    expect(r.ecartees).toBe(3); // 2 corrections inventées + 1 JSON-LD illisible
    expect(r.titles).toEqual([{ page: "/", cur: pages[0].titre, new: "Restaurant italien & pizzeria à Montrichard | La Trattoria", curd: "", newd: expect.stringContaining("Montrichard") }]);
    expect(r.donnees).toHaveLength(1);
    expect(r.donnees[0].code).toMatch(/^<script type="application\/ld\+json">\n\{\n {2}"@context"/);
    expect(r.seo[0].blocks[0]).toEqual({ k: "text", label: "Introduction proposée", text: "Découvrez la carte de La Trattoria…" });
    expect(verifierReponse(null, pages)).toMatchObject({ items: [], seo: [], titles: [], donnees: [], ecartees: 0 });
  });

  it("contenu envoyé à l'IA : pages, liens, contrôles déjà faits ; coût estimé", () => {
    const t = contenuPourIA({ nom: "La Trattoria", url: ORIGINE_RESTO }, pages, ["E-mail cassé"], "Divi");
    expect(t).toContain("=== PAGE 2 : /menus/ ===");
    expect(t).toContain("[Itinéraire] → https://maps.app.goo.gl/autre-etablissement");
    expect(t).toContain("[Voir les menus] → /menus/");
    expect(t).toContain("- E-mail cassé");
    expect(t).toContain("grande-photo.jpg — (alt vide)");
    expect(consignes("Divi")).toContain("construit avec Divi");
    expect(consignes(null)).not.toContain("{constructeur}");
    expect(coutCentimes(50_000, 10_000)).toBe(40); // 0,20 $ + 0,20 $
  });

  it("rapport HTML : tout est échappé, cases enregistrées dans l'application ou dans le navigateur", () => {
    const contenu: ContenuAudit = schemaContenu.parse({
      version: 1, site: { nom: "La Trattoria", url: ORIGINE_RESTO }, date: "2026-12-17", pages: ["/"], constructeur: "Divi",
      resume: "**Bien** dans l'ensemble",
      items: [{ id: "i1", type: "fix", prio: "urgent", cat: "Textes", title: "</script><script>alert(1)</script>", where: "<img src=x onerror=alert(1)>", why: "", blocks: [], source: "ia" }],
      seo: [], titles: [], donnees: [], good: [], ecartees: 2,
    });
    const app = rapportHtml(contenu, { mode: "application", auditId: "abc", coches: ["i1"], retour: "/sites/x#seo" });
    expect(app).not.toContain("</script><script>alert(1)");
    expect(app).toContain("\\u003c/script>");
    expect(app).toContain("fetch('/audits/' + MODE.id + '/coches'");
    expect(app).toContain('"coches":["i1"]');
    expect(app).toContain("Télécharger le rapport (HTML)");
    expect(app).toContain("2 propositions écartées");
    expect(app).toContain("17 décembre 2026");
    const fichier = rapportHtml(contenu, { mode: "fichier", cle: "audit-abc" });
    expect(fichier).not.toContain("Télécharger le rapport");
    expect(fichier).toContain('"cle":"audit-abc"');
    expect(fichier).toContain("enregistrée dans ce navigateur");
  });
});
