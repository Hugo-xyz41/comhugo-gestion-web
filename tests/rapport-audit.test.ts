/** Rapport complet de l'audit SEO : relevé des pages, cohérence, orthographe, propositions, assemblage, page HTML. */
import { describe, expect, it } from "vitest";
import { collecterPage, telephoneNormalise } from "@/lib/audit/collecte";
import { controlerCoherence, lireAdresse } from "@/lib/audit/coherence";
import { controlerSite } from "@/lib/audit/controles";
import { extrait, fauteCredible, lireReponse, paquets, lignesARelire, verifierOrthographe } from "@/lib/audit/orthographe";
import { proposerDonnees, titreAccueil } from "@/lib/audit/propositions";
import { analyserHtml } from "@/lib/seo/html";
import { assemblerRapport, convertirConstats } from "@/lib/audit/rapport";
import { rapportHtml } from "@/lib/audit/rapport-html";
import type { Constat } from "@/lib/seo/controles";
import { correcteurSimule, ORIGINE_RESTO, PAGES_RESTO } from "./exemples/site-restaurant";

const pages = ["/", "/menus/", "/mentions-legales/"].map((c) => collecterPage(PAGES_RESTO[`${ORIGINE_RESTO}${c}`].corps!, `${ORIGINE_RESTO}${c}`));
const sansAttente = async () => {};

describe("rapport complet de l'audit", () => {
  it("relève ce qui est réellement dans la page", () => {
    const [accueil] = pages;
    expect(accueil.traceurs).toEqual([{ nom: "Google Analytics / gtag", bloque: false }]);
    expect(accueil.consentement).toBe("Complianz");
    expect(accueil.donneesStructurees).toEqual(["Organization"]);
    expect(accueil.emails).toEqual(["trattoria@ex.comgmail.com"]);
    expect(accueil.telephones).toEqual(["02 54 00 00 02", "02 54 00 00 01"]);
    expect(accueil.contacts).toEqual([
      { type: "mailto", href: "trattoria@ex.comgmail.com", texte: "Écrire" },
      { type: "tel", href: "+33254000002", texte: "02 54 00 00 01" },
    ]);
    expect(accueil.adresses[0]).toContain("5 rue du Pont 41400 Montrichard");
    expect(accueil.texte).toContain("Découvrez nos menus su place et à emporter.");
    expect(accueil.texte).not.toContain("gtag");
    const bloque = collecterPage('<html><head><script type="text/plain" data-category="statistics" src="https://www.googletagmanager.com/gtag/js?id=G-1"></script></head><body>x</body></html>', `${ORIGINE_RESTO}/`);
    expect(bloque.traceurs).toEqual([{ nom: "Google Analytics / gtag", bloque: true }]);
    expect(telephoneNormalise("+33 (0)2 54 93 07 95")).toBe("02 54 93 07 95");
    expect(lireAdresse("5 rue du Pont 41400 Montrichard Ouvert du mardi")).toMatchObject({ numero: "5", rue: "rue du Pont", codePostal: "41400", ville: "Montrichard" });
    expect(lireAdresse("12 avenue Foch 72000 Le Mans")?.ville).toBe("Le Mans");
  });

  it("contrôles du contenu : RGPD, e-mail cassé, mentions légales, image lourde, polices, PDF", () => {
    const r = controlerSite({ pages, poidsImages: new Map([[`${ORIGINE_RESTO}/grande-photo.jpg`, 791_000], [`${ORIGINE_RESTO}/logo.png`, 12_000]]) });
    expect(r.items.find((i) => i.cat === "RGPD")).toMatchObject({ type: "check", prio: "urgent" });
    expect(r.items.find((i) => i.cat === "Contact")!.blocks).toEqual([{ k: "swap", before: "trattoria@ex.comgmail.com", after: "trattoria@gmail.com" }]);
    expect(JSON.stringify(r.items.find((i) => i.cat === "Légal"))).toContain("SIRET");
    expect(r.seo.map((s) => s.title)).toEqual(["1 image trop lourde", "Polices et icônes chargées depuis des serveurs externes", "Une seule image de partage pour tout le site", "Des adresses stables pour les PDF"]);
  });

  it("cohérence : téléphones, bouton d'appel, adresses, itinéraires, réseaux, lien de test, texte d'exemple, copyright", () => {
    const r = controlerCoherence({ pages, origine: `${ORIGINE_RESTO}/`, annee: 2026 });
    const titres = r.items.map((i) => i.title);
    expect(titres).toEqual(expect.arrayContaining([
      "Texte d'exemple oublié sur le site",
      "2 numéros de téléphone différents sur le site",
      "Le bouton « 02 54 00 00 01 » appelle un autre numéro (02 54 00 00 02)",
      "Deux adresses différentes : 5 ou 3 rue du Pont ?",
      "2 liens d'itinéraire différents",
      "1 lien de réseau social qui ne mène pas à votre page",
      "1 lien vers une adresse de test ou de développement",
      "Copyright daté de 2021",
    ]));
    expect(r.items.find((i) => i.title.startsWith("Le bouton"))!.blocks).toEqual([{ k: "swap", before: "tel:+33254000002", after: "tel:+33254000001" }]);
    expect(r.items.find((i) => i.cat === "Adresse" && i.type === "check" && i.title.startsWith("Deux"))!.blocks).toEqual([{ k: "swap", before: "3 rue du Pont 41400 Montrichard", after: "5 rue du Pont 41400 Montrichard" }]);
    expect(r.items.find((i) => i.title.startsWith("Copyright"))!.blocks).toEqual([{ k: "swap", before: "© 2021", after: "© 2021-2026" }]);
    expect(r.coordonnees).toMatchObject({ ville: "Montrichard", reseaux: ["https://www.instagram.com/latrattoria41"] });
    // Rien d'inventé : un site sans souci ne produit aucun correctif.
    const propre = collecterPage('<html lang="fr"><body><p>Boulangerie Martin, 8 place du Marché 69001 Lyon.</p><a href="tel:0478000000">04 78 00 00 00</a></body></html>', "https://propre.example/");
    expect(controlerCoherence({ pages: [propre], origine: "https://propre.example/", annee: 2026 }).items).toEqual([]);
  });

  it("orthographe : fautes placées au bon endroit, noms propres et typographie ignorés, texte commun envoyé une fois", async () => {
    const lignes = lignesARelire(pages);
    expect(lignes.filter((l) => l.texte.includes("5 rue du Pont"))).toHaveLength(1); // pied de page commun : une seule fois
    expect(paquets(lignes, 60).length).toBeGreaterThan(1);
    expect(extrait("Découvrez nos menus su place et à emporter.", 20, 2, "sur")).toEqual({ before: "Découvrez nos menus su place et à emporter.", after: "Découvrez nos menus sur place et à emporter." });
    const envois: string[] = [];
    const r = await verifierOrthographe(pages, correcteurSimule(envois), sansAttente);
    expect(envois).toHaveLength(1);
    expect(r.fautes).toBe(2);
    expect(r.items).toHaveLength(1);
    expect(r.items[0]).toMatchObject({ cat: "Orthographe", title: "2 fautes à corriger : Accueil" });
    expect(r.items[0].blocks).toEqual([
      { k: "swap", before: "place et à emporter. Service irreprochable et cuisine fait maison.", after: "place et à emporter. Service irréprochable et cuisine fait maison." },
      { k: "swap", before: "irreprochable et cuisine fait maison.", after: "irreprochable et cuisine faite maison." },
    ]);
    const enPanne = await verifierOrthographe(pages, async () => ({ ok: false, erreur: "correcteur injoignable" }), sansAttente);
    expect(enPanne).toEqual({ items: [], fautes: 0, remarque: "Orthographe non vérifiée : correcteur injoignable. Relancez l'audit plus tard." });
    expect(lireReponse({ matches: [{ offset: 3, length: 2, message: "m", replacements: [{ value: "a" }], rule: { issueType: "grammar" } }, { bad: 1 }] }))
      .toEqual([{ offset: 3, longueur: 2, message: "m", propositions: ["a"], type: "grammar" }]);
  });

  it("données structurées proposées uniquement avec les informations du site", () => {
    const coord = controlerCoherence({ pages, origine: `${ORIGINE_RESTO}/`, annee: 2026 }).coordonnees;
    const r = proposerDonnees({ pages, nom: "La Trattoria", origine: `${ORIGINE_RESTO}/`, coord, accueil: pages[0] });
    expect(r.seo[0]).toMatchObject({ donnees: true, impact: 3 });
    const bloc = JSON.parse(r.donnees[0].code.replace(/^<script type="application\/ld\+json">\n/, "").replace(/\n<\/script>$/, ""));
    expect(bloc).toEqual({
      "@context": "https://schema.org", "@type": "LocalBusiness", name: "La Trattoria", url: `${ORIGINE_RESTO}/`, image: `${ORIGINE_RESTO}/partage.jpg`,
      telephone: "+33 2 54 00 00 01", email: "trattoria@ex.comgmail.com",
      address: { "@type": "PostalAddress", streetAddress: "5 rue du Pont", postalCode: "41400", addressLocality: "Montrichard", addressCountry: "FR" },
      sameAs: ["https://www.instagram.com/latrattoria41"],
    });
    expect(r.donnees[0].note).toContain("plusieurs adresses");
    const dejaLocal = proposerDonnees({ pages: [{ ...pages[0], donneesStructurees: ["Restaurant"] }], nom: "x", origine: `${ORIGINE_RESTO}/`, coord, accueil: null });
    expect(dejaLocal).toMatchObject({ seo: [], donnees: [], good: [{ title: "Établissement déclaré à Google" }] });
  });

  it("contrôles SEO convertis et rapport assemblé (identifiants uniques, résumé, tri)", () => {
    const constats: Constat[] = [
      { code: "https", categorie: "technique", niveau: "critique", titre: "HTTPS", detail: "Pas de HTTPS.", recommandation: "Activer le certificat.", pages: [`${ORIGINE_RESTO}/`], elements: [] },
      { code: "title", categorie: "editorial", niveau: "a_ameliorer", titre: "Balises Title", detail: "1 titre trop long.", recommandation: "…", pages: [], elements: [] },
      { code: "h1", categorie: "editorial", niveau: "a_ameliorer", titre: "Titre principal (H1)", detail: "1 page sans H1.", recommandation: "Un H1 par page.", pages: [], elements: [{ page: `${ORIGINE_RESTO}/menus/`, constat: "Aucun H1.", correctif: "Ajouter un H1." }] },
      { code: "sitemap", categorie: "technique", niveau: "correct", titre: "Plan du site", detail: "Trouvé.", recommandation: null, pages: [], elements: [] },
      { code: "core_web_vitals", categorie: "performance", niveau: "non_verifie", titre: "Vitals", detail: "Non vérifié.", recommandation: null, pages: [], elements: [] },
    ];
    const titres = [{ page: "/", cur: "x", new: "Restaurant italien à Montrichard | La Trattoria", curd: "", newd: "" }];
    const conv = convertirConstats(constats, titres);
    expect(conv.items).toMatchObject([{ prio: "urgent", title: "HTTPS", where: "Accueil" }]);
    expect(conv.seo.map((s) => [s.title, s.titres])).toEqual([["Titre principal (H1)", false], ["Titres et descriptions pour Google", true]]);
    expect(conv.seo[0].blocks).toEqual([{ k: "steps", steps: ["**/menus/** : Aucun H1. → Ajouter un H1."] }]);
    expect(conv.good).toEqual([{ title: "Plan du site", detail: "Trouvé." }]);
    const c = assemblerRapport({
      site: { nom: "La Trattoria", url: `${ORIGINE_RESTO}/` }, date: "2026-12-17", pages: [`${ORIGINE_RESTO}/`], constructeur: "Divi",
      notes: { globale: 72, technique: 80, editorial: 60, performance: null }, parties: [controlerCoherence({ pages, origine: `${ORIGINE_RESTO}/`, annee: 2026 }), conv],
      titles: titres, donnees: [], remarques: [], fautes: 3,
    });
    expect(c.items[0].prio).toBe("urgent");
    expect(c.items.map((i) => i.id)).toEqual(c.items.map((_, i) => `i${i + 1}`));
    expect(c.resume).toMatch(/^Note SEO \*\*72\/100\*\* \(technique 80, éditorial 60, performance –\)\. \d+ urgences, .* 3 fautes d'orthographe ou de grammaire repérées\.$/);
  });

  it("page du rapport : tout est échappé, cases enregistrées dans l'application ou dans le navigateur", () => {
    const contenu = assemblerRapport({
      site: { nom: "La Trattoria", url: `${ORIGINE_RESTO}/` }, date: "2026-12-17", pages: ["/"], constructeur: null, notes: { globale: null, technique: null, editorial: null, performance: null },
      parties: [{ items: [{ id: "", type: "fix", prio: "urgent", cat: "Textes", title: "</script><script>alert(1)</script>", where: "<img src=x onerror=alert(1)>", why: "", blocks: [] }], seo: [], good: [] }],
      titles: [], donnees: [], remarques: ["Orthographe non vérifiée : correcteur injoignable."], fautes: 0,
    });
    const app = rapportHtml(contenu, { mode: "application", auditId: "abc", coches: ["i1"], retour: "/seo/abc" });
    expect(app).not.toContain("</script><script>alert(1)");
    expect(app).toContain("\\u003c/script>");
    expect(app).toContain("fetch('/seo/' + MODE.id + '/rapport/coches'");
    expect(app).toContain('"coches":["i1"]');
    expect(app).toContain("Télécharger le rapport (HTML)");
    expect(app).toContain("Orthographe non vérifiée : correcteur injoignable.");
    expect(app).toContain("17 décembre 2026");
    const fichier = rapportHtml(contenu, { mode: "fichier", cle: "audit-abc" });
    expect(fichier).not.toContain("Télécharger le rapport");
    expect(fichier).toContain('"cle":"audit-abc"');
  });

  it("fautes crédibles seulement : accents et petites coquilles, pas les termes métier", () => {
    expect(fauteCredible("ecologiques", "écologiques")).toBe(true);
    expect(fauteCredible("comunication", "communication")).toBe(true);
    expect(fauteCredible("roll", "Raul")).toBe(false);
    expect(fauteCredible("trackpad", "tracas")).toBe(false);
    expect(fauteCredible("pictos", "picots")).toBe(false);
    expect(fauteCredible("defer", "de fer")).toBe(false);
  });

  it("titre de la page d'accueil : sujet réel plutôt que « Accueil », ville seulement si aucun lieu n'est cité", () => {
    const a = (titre: string, corps = "") => analyserHtml(`<html><head><title>${titre}</title></head><body>${corps}</body></html>`, "https://comhugo.example/")!;
    expect(titreAccueil(a("Accueil - Com'Hugo - Graphiste Webdesigner freelance en Loir-et-Cher"), "https://comhugo.example/", "Com'Hugo", "Selles-sur-Cher", true))
      .toBe("Graphiste Webdesigner freelance en Loir-et-Cher | Com'Hugo");
    expect(titreAccueil(a("Boulangerie Martin", "<h1>Pains au levain</h1>"), "https://comhugo.example/", "Boulangerie Martin", "Lyon", false)).toBe("Pains au levain à Lyon | Boulangerie Martin");
    expect(titreAccueil(a("Pains au levain à Lyon | Boulangerie Martin", "<h1>Pains au levain</h1>"), "https://comhugo.example/", "Boulangerie Martin", "Lyon", false)).toBeNull();
  });
});
