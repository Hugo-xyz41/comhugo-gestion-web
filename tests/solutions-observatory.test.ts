/** Marches à suivre WordPress pour les points Mozilla Observatory, selon les extensions, l'hébergeur et le serveur (sans réseau). */
import { describe, expect, it } from "vitest";
import { POINTS } from "@/lib/securite/observatory";
import { solutionsObservatory, type ContexteSolutions, type Etape } from "@/lib/securite/solutions-observatory";

const ext = (nom: string, active = true, identifiant: string | null = null) => ({ nom, active, identifiant });
const HSTS = { cle: "strict-transport-security", malus: -20 };
const CADRE = { cle: "x-frame-options", malus: -20 };
const pour = (p: Partial<ContexteSolutions>) =>
  solutionsObservatory({
    url: "https://boulangerie-martin.fr", points: [HSTS, CADRE], extensions: [ext("Contact Form 7")], cms: "WordPress", theme: null, constructeur: null,
    serveur: "LiteSpeed", hebergeur: "o2switch", lune: null, ...p,
  })!;
const codes = (etapes: Etape[]) => etapes.map((e) => e.code ?? "").join("\n");
const textes = (etapes: Etape[]) => etapes.map((e) => e.texte).join("\n");

describe("marches à suivre pour Mozilla Observatory", () => {
  it("chaque point contrôlé a une explication ; étapes ou raison de ne rien faire", () => {
    const s = pour({ points: Object.keys(POINTS).map((cle) => ({ cle, malus: -5 })) });
    for (const cle of Object.keys(POINTS)) {
      expect(s.parPoint[cle]?.bref, cle).toBeTruthy();
      expect(s.parPoint[cle].etapes.length + s.parPoint[cle].attention.length, cle).toBeGreaterThan(0);
    }
  });

  it("HSTS par .htaccess : sauvegarde, ligne exacte à coller, retour arrière, puis nouvelle analyse", () => {
    const { etapes } = pour({ lune: "sc1abcd" }).parPoint[HSTS.cle];
    expect(codes(etapes)).toContain('Header always set Strict-Transport-Security "max-age=31536000"');
    expect(codes(etapes)).not.toMatch(/X-Frame-Options|includeSubDomains/);
    const t = textes(etapes);
    expect(t).toMatch(/cPanel o2switch \(lune sc1abcd\)/);
    expect(t.indexOf("Télécharger")).toBeLessThan(t.indexOf("Collez ces lignes"));
    expect(t).toMatch(/erreur 500/);
    expect(etapes.at(-1)!.texte).toMatch(/Analyser maintenant/);
  });

  it("« en une fois » : toutes les lignes ensemble, à partir de deux points", () => {
    const { tout } = pour({});
    expect(tout?.cles).toEqual([HSTS.cle, CADRE.cle]);
    expect(codes(tout!.etapes)).toMatch(/Strict-Transport-Security[\s\S]*X-Frame-Options/);
    expect(pour({ points: [CADRE] }).tout).toBeNull();
  });

  it("redirection : interrupteur cPanel chez o2switch, bloc .htaccess ailleurs", () => {
    const points = [{ cle: "redirection", malus: -20 }, HSTS];
    const o2 = pour({ points });
    expect(textes(o2.parPoint.redirection.etapes)).toMatch(/Forcer la redirection HTTPS/);
    expect(codes(o2.parPoint.redirection.etapes)).not.toMatch(/RewriteRule/);
    const ovh = pour({ points, hebergeur: "OVH" });
    expect(codes(ovh.parPoint.redirection.etapes)).toMatch(/RewriteRule/);
    expect(textes(ovh.parPoint.redirection.etapes)).toMatch(/OVH/);
    expect(codes(ovh.tout!.etapes)).toMatch(/RewriteRule[\s\S]*Strict-Transport-Security/);
  });

  it("extension d'en-têtes active : étapes dans l'extension, jamais de .htaccess en double ; inactive : ignorée", () => {
    for (const e of [ext("Headers Security Advanced &amp; HSTS WP", true, "headers-security-advanced-hsts-wp"), ext("HTTP Headers")]) {
      const { etapes } = pour({ extensions: [e] }).parPoint[CADRE.cle];
      expect(codes(etapes)).toContain("SAMEORIGIN");
      expect(codes(etapes) + textes(etapes)).not.toMatch(/htaccess|Header always/);
    }
    expect(codes(pour({ extensions: [ext("HTTP Headers", false)] }).parPoint[CADRE.cle].etapes)).toMatch(/Header always set/);
  });

  it("nginx : message prêt à envoyer à l'hébergeur", () => {
    const { etapes } = pour({ serveur: "nginx/1.24", hebergeur: null }).parPoint[HSTS.cle];
    expect(codes(etapes)).toMatch(/boulangerie-martin\.fr[\s\S]*Strict-Transport-Security : max-age=31536000/);
    expect(codes(etapes)).not.toMatch(/Header always/);
  });

  it("cache, Divi et extensions cités seulement s'ils sont présents", () => {
    const s = pour({ extensions: [ext("LiteSpeed Cache"), ext("Wordfence Security"), ext("Really Simple Security")], theme: "Mon thème (enfant de Divi)" });
    expect(textes(s.tout!.etapes)).toMatch(/cache de LiteSpeed Cache/);
    expect(s.tout!.attention.join(" ")).toMatch(/Really Simple Security[\s\S]*Wordfence/);
    expect(s.parPoint[CADRE.cle].attention.join(" ")).toMatch(/éditeur visuel de Divi/);
    expect(JSON.stringify(pour({}))).not.toMatch(/Really Simple|Wordfence|LiteSpeed Cache|Divi/);
  });

  it("politique CSP déjà en place : rien à faire, jamais remplacée", () => {
    const s = pour({ points: [{ cle: "content-security-policy", malus: -20, resultat: "csp-implemented-with-unsafe-inline" }, HSTS] });
    expect(s.parPoint["content-security-policy"]).toMatchObject({ avis: "facultatif", etapes: [] });
    expect(s.tout).toBeNull();
  });

  it("certificat non valable : à réparer d'abord, jamais de HSTS", () => {
    const s = pour({ points: [{ ...HSTS, resultat: "hsts-invalid-cert" }, CADRE] });
    expect(s.tout).toBeNull();
    expect(s.parPoint[HSTS.cle].bref).toMatch(/certificat SSL/);
    expect(codes(s.parPoint[HSTS.cle].etapes)).not.toMatch(/Strict-Transport/);
  });

  it("rien à corriger ou autre CMS : aucun guide ; extensions inconnues : signalé", () => {
    expect(pour({ points: [] })).toBeNull();
    expect(pour({ cms: "PrestaShop", extensions: [] })).toBeNull();
    expect(pour({ cms: null, extensions: [] }).extensionsConnues).toBe(false);
  });
});
