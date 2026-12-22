/** Pistes WordPress pour les points Mozilla Observatory, selon les extensions actives du site (sans réseau). */
import { describe, expect, it } from "vitest";
import { POINTS } from "@/lib/securite/observatory";
import { solutionsObservatory, type ContexteSolutions } from "@/lib/securite/solutions-observatory";

const ext = (nom: string, active = true, identifiant: string | null = null) => ({ nom, active, identifiant });
const pour = (p: Partial<ContexteSolutions>) =>
  solutionsObservatory({
    points: [{ cle: "strict-transport-security", malus: -20 }, { cle: "x-frame-options", malus: -20 }],
    extensions: [ext("Contact Form 7")], cms: "WordPress", theme: null, constructeur: null, serveur: "LiteSpeed", ...p,
  })!;

describe("pistes WordPress pour Mozilla Observatory", () => {
  it("chaque point contrôlé a au moins une piste", () => {
    const s = pour({ points: Object.keys(POINTS).map((cle) => ({ cle, malus: -5 })) });
    for (const cle of Object.keys(POINTS)) expect(s.parPoint[cle]?.length, cle).toBeGreaterThan(0);
  });

  it("bloc .htaccess : seulement les lignes des points à corriger", () => {
    const { bloc } = pour({});
    expect(bloc).toContain('Header always set Strict-Transport-Security "max-age=31536000"');
    expect(bloc).toContain('Header always set X-Frame-Options "SAMEORIGIN"');
    expect(bloc).not.toMatch(/Content-Security-Policy|RewriteRule|includeSubDomains/);
    expect(pour({ points: [{ cle: "redirection", malus: -20 }] }).bloc).toMatch(/RewriteRule/);
    expect(pour({ points: [{ cle: "cookies", malus: -20 }] }).bloc).toBeNull();
  });

  it("politique CSP déjà en place : jamais remplacée", () => {
    const s = pour({ points: [{ cle: "content-security-policy", malus: -20, resultat: "csp-implemented-with-unsafe-inline" }] });
    expect(s.bloc).toBeNull();
    expect(s.parPoint["content-security-policy"].join(" ")).toMatch(/vous pouvez laisser ce point/);
  });

  it("extension d'en-têtes active : on l'utilise, pas de bloc en double ; inactive : ignorée", () => {
    const active = pour({ extensions: [ext("Headers Security Advanced &amp; HSTS WP", true, "headers-security-advanced-hsts-wp")] });
    expect(active.bloc).toBeNull();
    expect(active.methode.join(" ")).toMatch(/déjà active/);
    expect(pour({ extensions: [ext("HTTP Headers", false)] }).bloc).not.toBeNull();
  });

  it("extensions citées seulement si elles sont actives", () => {
    const avec = JSON.stringify(pour({ extensions: [ext("Redirection"), ext("Really Simple Security"), ext("Wordfence Security"), ext("LiteSpeed Cache")] }));
    for (const nom of ["Redirection", "Really Simple Security", "Wordfence", "LiteSpeed Cache"]) expect(avec).toContain(nom);
    expect(JSON.stringify(pour({}))).not.toMatch(/Really Simple|Wordfence|LiteSpeed Cache|extension Redirection/);
  });

  it("Divi ou Elementor reconnu ; nginx : pas de .htaccess", () => {
    expect(pour({ theme: "Mon thème (enfant de Divi)" }).parPoint["x-frame-options"].join(" ")).toMatch(/éditeur visuel de Divi/);
    const nginx = pour({ serveur: "nginx/1.24" });
    expect(nginx.bloc).toBeNull();
    expect(nginx.methode.join(" ")).toMatch(/hébergeur/);
  });

  it("certificat non valable : à réparer d'abord, jamais de HSTS", () => {
    const s = pour({ points: [{ cle: "strict-transport-security", malus: -20, resultat: "hsts-invalid-cert" }] });
    expect(s.bloc).toBeNull();
    expect(s.parPoint["strict-transport-security"].join(" ")).toMatch(/certificat SSL/);
  });

  it("rien à corriger ou autre CMS : aucune piste ; extensions inconnues : signalé", () => {
    expect(pour({ points: [] })).toBeNull();
    expect(pour({ cms: "PrestaShop", extensions: [] })).toBeNull();
    expect(pour({ cms: null, extensions: [] }).extensionsConnues).toBe(false);
  });
});
