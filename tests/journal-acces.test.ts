/** Rapport de sécurité : lecture du journal Apache, repérage des requêtes suspectes, blocage, contrôles de configuration. */
import { chmod, mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { aEteBloquee, classer, controlerEnv, controlerHttps, fichiersJournal, lireLigne, type LigneJournal } from "@/lib/securite/journal-acces";

const NAVIGATEUR = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Safari/537.36";
const ligne = (chemin: string, agent: string | null = NAVIGATEUR, statut = 404): LigneJournal => ({ ip: "203.0.113.9", date: new Date(), methode: "GET", chemin, statut, agent });

describe("lecture d'une ligne du journal", () => {
  it("format combined d'o2switch, heure convertie en UTC", () => {
    const l = lireLigne(`176.189.239.50 - - [15/Dec/2026:20:00:11 +0100] "GET /clients/584ca3eb?_rsc=4-vC HTTP/1.1" 200 218 "https://exemple.fr/sites" "${NAVIGATEUR}"`);
    expect(l).toMatchObject({ ip: "176.189.239.50", methode: "GET", chemin: "/clients/584ca3eb?_rsc=4-vC", statut: 200, agent: NAVIGATEUR });
    expect(l?.date.toISOString()).toBe("2026-12-15T19:00:11.000Z");
    // Heure d'été (+0200), IPv6, agent absent.
    const ete = lireLigne(`2001:db8::1 - - [30/Mar/2030:02:30:00 +0200] "POST /connexion HTTP/2.0" 303 0 "-" "-"`);
    expect(ete).toMatchObject({ ip: "2001:db8::1", methode: "POST", statut: 303, agent: null });
    expect(ete?.date.toISOString()).toBe("2030-03-30T00:30:00.000Z");
    expect(lireLigne("n'importe quoi")).toBeNull();
    expect(lireLigne(`1.2.3.4 - - [15/Foo/2026:20:00:11 +0100] "GET / HTTP/1.1" 200 1 "-" "x"`)).toBeNull();
    // Guillemets échappés dans l'agent.
    expect(lireLigne(`1.2.3.4 - - [15/Dec/2026:20:00:11 +0100] "GET / HTTP/1.1" 200 1 "-" "a \\"b\\" c"`)?.agent).toBe('a \\"b\\" c');
  });
});

describe("repérage des requêtes suspectes", () => {
  it("navigation normale : rien de suspect (pages, recherche, fichiers de l'application, tâches du serveur)", () => {
    for (const chemin of ["/", "/connexion", "/clients?q=boulangerie+martin", "/sites?maj=retard&tri=maj", "/_next/static/chunks/app-1a2b.js", "/logos/3f2c?v=12", "/emails?q=o%27neil", "/.well-known/acme-challenge/abc", "/prospection?q=select+web+design"])
      expect(classer(ligne(chemin)), chemin).toBeNull();
    expect(classer(ligne("/api/taches", "curl/8.5.0", 200))).toBeNull();
    expect(classer(ligne("/api/sante", "curl/8.5.0", 200))).toBeNull();
  });

  it("injections SQL, y compris encodées deux fois", () => {
    for (const chemin of ["/clients?q=1'+OR+'1'='1", "/sites?id=1%20UNION%20SELECT%20password%20FROM%20users", "/emails?q=%2527%2520or%25201%253D1", "/clients?q=1;DROP TABLE users", "/x?id=1 AND SLEEP(5)", "/x?q=information_schema.tables"])
      expect(classer(ligne(chemin)), chemin).toBe("injection_sql");
  });

  it("injections de code, lecture de fichiers du serveur, fichiers sensibles, PHP, WordPress", () => {
    expect(classer(ligne("/connexion?r=<script>alert(1)</script>"))).toBe("injection_code");
    expect(classer(ligne("/x?f=php://input"))).toBe("injection_code");
    expect(classer(ligne("/x?u=${jndi:ldap://a.b/c}"))).toBe("injection_code");
    expect(classer(ligne("/x?cmd=;cat /etc/hosts"))).toBe("injection_code");
    expect(classer(ligne("/fichiers/../../etc/passwd"))).toBe("traversee");
    expect(classer(ligne("/%2e%2e/%2e%2e/etc/shadow"))).toBe("traversee");
    for (const chemin of ["/.env", "/.git/config", "/backup.sql", "/site.zip", "/phpmyadmin/", "/.aws/credentials", "/wp-config.php.bak"])
      expect(classer(ligne(chemin)), chemin).toBe("fichier_sensible");
    for (const chemin of ["/index.php", "/admin/login.php?x=1", "/shell.phtml", "/test.asp"]) expect(classer(ligne(chemin)), chemin).toBe("php");
    for (const chemin of ["/wp-login", "/wp-admin/", "/xmlrpc", "/wordpress/"]) expect(classer(ligne(chemin)), chemin).toBe("wordpress");
  });

  it("outils d'attaque et robots sans identité", () => {
    expect(classer(ligne("/", "sqlmap/1.8#stable"))).toBe("outil");
    expect(classer(ligne("/connexion", "Mozilla/5.0 Nuclei - Open-source project"))).toBe("outil");
    expect(classer(ligne("/", "python-requests/2.31"))).toBe("outil");
    expect(classer(ligne("/", null))).toBe("outil");
    expect(classer(ligne("/", "Mozilla/5.0 (compatible; Googlebot/2.1)"))).toBeNull();
  });
});

describe("blocage après 5 échecs en 15 minutes", () => {
  const t = (min: number) => new Date(Date.UTC(2030, 0, 1, 10, min));
  it("fenêtre glissante", () => {
    expect(aEteBloquee([t(0), t(1), t(2), t(3)])).toBe(false);
    expect(aEteBloquee([t(0), t(1), t(2), t(3), t(15)])).toBe(true);
    expect(aEteBloquee([t(0), t(4), t(8), t(12), t(16)])).toBe(false);
    expect(aEteBloquee([t(40), t(0), t(41), t(42), t(43), t(44)])).toBe(true);
  });
});

describe("fichiers du journal", () => {
  it("jour (https puis http) ; archives du mois en cours et précédent seulement si demandé", () => {
    const d = { jour: "/j", archives: "/a" };
    expect(fichiersJournal("gestor.wf", new Date(Date.UTC(2027, 0, 5)), false, d).map((f) => f.chemin)).toEqual(["/j/gestor.wf-ssl_log", "/j/gestor.wf"]);
    expect(fichiersJournal("gestor.wf", new Date(Date.UTC(2027, 0, 5)), true, d).map((f) => f.chemin).slice(2)).toEqual([
      "/a/gestor.wf-ssl_log-Jan-2027.gz", "/a/gestor.wf-Jan-2027.gz", "/a/gestor.wf-ssl_log-Dec-2026.gz", "/a/gestor.wf-Dec-2026.gz",
    ]);
  });
});

describe("contrôles de configuration", () => {
  const reponse = (status: number, location?: string) => (async () => new Response(null, { status, headers: location ? { location } : {} })) as unknown as typeof fetch;
  it("https forcé : redirection 301 vers https:// exigée", async () => {
    expect(await controlerHttps("https://gestor.wf", reponse(301, "https://gestor.wf/connexion"))).toMatchObject({ ok: true });
    expect(await controlerHttps("https://gestor.wf", reponse(307, "/connexion"))).toMatchObject({ ok: false, detail: "Non : réponse 307 vers /connexion" });
    expect(await controlerHttps("https://gestor.wf", reponse(200))).toMatchObject({ ok: false });
    expect(await controlerHttps("https://gestor.wf", (async () => { throw new Error("injoignable"); }) as unknown as typeof fetch)).toMatchObject({ ok: null });
    let appelee = "";
    await controlerHttps("https://gestor.wf/", (async (u: URL) => { appelee = String(u); return new Response(null, { status: 301, headers: { location: "https://gestor.wf/connexion" } }); }) as unknown as typeof fetch);
    expect(appelee).toBe("http://gestor.wf/connexion");
  });

  it(".env : droits 600 exigés", async () => {
    const dossier = await mkdtemp(join(tmpdir(), "env-"));
    const f = join(dossier, ".env");
    await writeFile(f, "X=1");
    await chmod(f, 0o600);
    expect(await controlerEnv(f)).toMatchObject({ ok: true });
    await chmod(f, 0o644);
    expect(await controlerEnv(f)).toMatchObject({ ok: false, detail: expect.stringMatching(/644/) });
    expect(await controlerEnv(join(dossier, "absent"))).toMatchObject({ ok: null });
  });
});
