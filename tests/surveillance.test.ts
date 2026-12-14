/** Surveillance des sites : règles de disponibilité et signes de piratage (sans réseau). */
import { describe, expect, it } from "vitest";
import { analyserSecurite, evaluerDisponibilite, hotesScripts, marquerVerifies } from "@/lib/surveillance/analyse";
import { adresseEssai, type Visite } from "@/lib/surveillance/lecture";
import { dureeLisible } from "@/lib/metier/surveillance";

const SITE = "https://boulangerie-martin.fr";
const PAGE = `<!doctype html><html><head><title>Boulangerie Martin</title><script src="https://www.googletagmanager.com/gtag/js"></script><script src="/wp-includes/js/jquery.js"></script></head>
<body><h1>Boulangerie Martin</h1><p>Pains, viennoiseries et pâtisseries faits maison depuis 1987, au cœur du village.</p></body></html>`;
const ok = (corps: string, p: Partial<Extract<Visite, { ok: true }>> = {}): Visite => ({ ok: true, statut: 200, urlFinale: `${SITE}/`, redirections: [], duree: 400, corps, ...p });

describe("disponibilité", () => {
  it("page normale : en ligne ; lente au-delà de 5 s", () => {
    expect(evaluerDisponibilite(ok(PAGE))).toMatchObject({ ok: true, etat: "en_ligne", erreur: null });
    expect(evaluerDisponibilite(ok(PAGE, { duree: 6200 }))).toMatchObject({ ok: true, etat: "lent" });
  });
  it("pannes : injoignable, erreur 500, 404, erreur de base de données, erreur PHP, écran blanc", () => {
    expect(evaluerDisponibilite({ ok: false, erreur: "nom de domaine introuvable", duree: 20, urlFinale: SITE, redirections: [] })).toMatchObject({ ok: false, etat: "hors_ligne", erreur: "nom de domaine introuvable" });
    expect(evaluerDisponibilite(ok("<html>oups</html>", { statut: 503 }))).toMatchObject({ ok: false, erreur: "erreur du serveur (code 503)" });
    expect(evaluerDisponibilite(ok(PAGE, { statut: 404 })).erreur).toMatch(/introuvable/);
    expect(evaluerDisponibilite(ok("<h1>Error establishing a database connection</h1>" + " ".repeat(100))).erreur).toMatch(/base de données/);
    expect(evaluerDisponibilite(ok("<p>Il y a eu une erreur critique sur ce site.</p>" + " ".repeat(100))).ok).toBe(false);
    expect(evaluerDisponibilite(ok("<br />\n<b>Fatal error</b>:  Uncaught Error in /home/x.php" + " ".repeat(100))).ok).toBe(false);
    expect(evaluerDisponibilite(ok("   "))).toMatchObject({ ok: false, erreur: "page d'accueil vide (écran blanc)" });
  });
  it("pare-feu qui refuse le robot (403) : pas une panne", () => {
    expect(evaluerDisponibilite(ok("Forbidden", { statut: 403 }))).toMatchObject({ ok: true, etat: "en_ligne" });
  });
});

describe("signes de piratage", () => {
  it("première analyse d'une page saine : rien ; la référence relève les scripts externes", () => {
    const a = analyserSecurite({ adresseSite: SITE, visiteur: ok(PAGE), google: ok(PAGE), reference: null });
    expect(a).toMatchObject({ niveau: "ras", constats: [], comparaisonGoogle: true });
    expect(a.reference.scripts).toEqual(["googletagmanager.com"]);
  });

  it("défiguration, spam pharmaceutique, casino, texte japonais, script caché, cadre invisible", () => {
    const cas: [string, string][] = [
      ["<h1>Hacked by Team X</h1>", "defiguration"],
      ['<div>Buy cheap viagra online</div>', "spam_pharma"],
      ["<a href='https://x.example'>slot gacor hari ini</a>", "spam_jeux"],
      [`<p>${"格安ブランド通販激安専門店".repeat(10)}</p>`, "texte_asiatique"],
      ["<script>eval(atob('ZG9jdW1lbnQ='))</script>", "script_malveillant"],
      ['<iframe src="https://evil.example/x" width="0" height="0"></iframe>', "iframe_cachee"],
    ];
    for (const [ajout, code] of cas) {
      const a = analyserSecurite({ adresseSite: SITE, visiteur: ok(PAGE.replace("</body>", `${ajout}</body>`)), google: null, reference: null });
      expect(a.niveau, code).toBe("suspect");
      expect(a.constats.map((c) => c.code), code).toContain(code);
    }
  });

  it("liens cachés vers d'autres sites : à vérifier", () => {
    const liens = ["a", "b", "c"].map((x) => `<a href="https://${x}-spam.example/">${x}</a>`).join("");
    const a = analyserSecurite({ adresseSite: SITE, visiteur: ok(PAGE.replace("</body>", `<div style="display: none">${liens}</div></body>`)), google: null, reference: null });
    expect(a).toMatchObject({ niveau: "a_verifier", constats: [expect.objectContaining({ code: "liens_caches" })] });
  });

  it("redirection vers un autre site, et contenu montré seulement à Google (dissimulation)", () => {
    const redirige = analyserSecurite({ adresseSite: SITE, visiteur: ok(PAGE, { urlFinale: "https://pharma-pas-chere.example/" }), google: null, reference: null });
    expect(redirige.constats[0]).toMatchObject({ code: "redirection_externe", niveau: "suspect" });
    const cache = analyserSecurite({ adresseSite: SITE, visiteur: ok(PAGE), google: ok(PAGE.replace("</body>", "<p>cheap cialis</p></body>")), reference: null });
    expect(cache.constats).toEqual([expect.objectContaining({ code: "dissimulation", niveau: "suspect", detail: expect.stringMatching(/seulement par Google/) })]);
  });

  it("le site lui-même (et ses sous-domaines) n'est jamais « externe » ; www ignoré", () => {
    expect(hotesScripts('<script src="https://www.boulangerie-martin.fr/a.js"></script><script src="https://cdn.boulangerie-martin.fr/b.js"></script>', SITE)).toEqual([]);
  });

  it("nouveau script externe par rapport à la référence : à vérifier, puis plus signalé une fois vérifié par Hugo", () => {
    const premier = analyserSecurite({ adresseSite: SITE, visiteur: ok(PAGE), google: null, reference: null });
    const modifiee = PAGE.replace("</head>", '<script src="https://cdn.inconnu.example/x.js"></script></head>');
    const a = analyserSecurite({ adresseSite: SITE, visiteur: ok(modifiee), google: null, reference: premier.reference });
    expect(a).toMatchObject({ niveau: "a_verifier", constats: [expect.objectContaining({ code: "nouveau_script", signature: "nouveau_script:cdn.inconnu.example" })] });
    const ref = marquerVerifies(a.reference, a.constats, hotesScripts(modifiee, SITE));
    expect(ref.scripts).toContain("cdn.inconnu.example");
    expect(analyserSecurite({ adresseSite: SITE, visiteur: ok(modifiee), google: null, reference: ref })).toMatchObject({ niveau: "ras", constats: [] });
  });

  it("faux signal vérifié par Hugo : ce constat précis n'est plus signalé, un autre l'est", () => {
    const page = PAGE.replace("</body>", "<p>Notre partenaire online casino</p></body>");
    const a = analyserSecurite({ adresseSite: SITE, visiteur: ok(page), google: null, reference: null });
    expect(a.niveau).toBe("a_verifier");
    const ref = marquerVerifies(a.reference, a.constats, null);
    expect(analyserSecurite({ adresseSite: SITE, visiteur: ok(page), google: null, reference: ref }).niveau).toBe("ras");
    expect(analyserSecurite({ adresseSite: SITE, visiteur: ok(page.replace("</body>", "<h1>hacked by z</h1></body>")), google: null, reference: ref }).niveau).toBe("suspect");
  });

  it("site injoignable : pas d'analyse de sécurité (la disponibilité s'en charge)", () => {
    expect(analyserSecurite({ adresseSite: SITE, visiteur: { ok: false, erreur: "x", duree: 1, urlFinale: SITE, redirections: [] }, google: null, reference: null }).niveau).toBe("ras");
  });
});

describe("divers", () => {
  it("adresses d'essai jamais interrogées", () => {
    expect(adresseEssai("https://boulangerie.example")).toBe(true);
    expect(adresseEssai("https://www.example.com")).toBe(true);
    expect(adresseEssai("http://localhost:3000")).toBe(true);
    expect(adresseEssai("pas une adresse")).toBe(true);
    expect(adresseEssai(SITE)).toBe(false);
  });
  it("durées lisibles", () => {
    expect(dureeLisible(30_000)).toBe("1 min");
    expect(dureeLisible(35 * 60_000)).toBe("35 min");
    expect(dureeLisible(135 * 60_000)).toBe("2 h 15 min");
    expect(dureeLisible(5 * 86_400_000)).toBe("5 jours");
  });
});
