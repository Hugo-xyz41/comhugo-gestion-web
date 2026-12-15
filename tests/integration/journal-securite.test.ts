/** Rapport de sécurité sur base réelle : lecture des journaux (jour et archive .gz), sans doublon, rapport et niveau d'alerte. */
import { randomUUID } from "node:crypto";
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import type { Pool } from "mysql2/promise";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { executer, lignes } from "@/lib/db";
import { analyserJournalServeur, oublierLectureArchives, rapportSecurite } from "@/lib/securite/journal-acces";
import { preparerBase, URL_TEST } from "./base";

const NAV = "Mozilla/5.0 (Macintosh) Chrome/158.0";
const horodatage = (d: Date) => {
  const m = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][d.getUTCMonth()];
  const p = (n: number) => String(n).padStart(2, "0");
  return `${p(d.getUTCDate())}/${m}/${d.getUTCFullYear()}:${p(d.getUTCHours())}:${p(d.getUTCMinutes())}:${p(d.getUTCSeconds())} +0000`;
};
const ligne = (ip: string, d: Date, chemin: string, statut: number, agent = NAV) => `${ip} - - [${horodatage(d)}] "GET ${chemin} HTTP/1.1" ${statut} 10 "-" "${agent}"`;

describe.skipIf(!URL_TEST)("rapport de sécurité sur base réelle", () => {
  let pool: Pool;
  let dossiers: { jour: string; archives: string };
  const maintenant = new Date();
  const il_y_a = (heures: number) => new Date(maintenant.getTime() - heures * 3_600_000);

  beforeAll(async () => {
    pool = await preparerBase();
    const racine = await mkdtemp(join(tmpdir(), "journaux-"));
    dossiers = { jour: join(racine, "access-logs"), archives: join(racine, "logs") };
    await executer(pool, "SELECT 1");
    const { mkdir } = await import("node:fs/promises");
    await mkdir(dossiers.jour);
    await mkdir(dossiers.archives);
    await writeFile(join(dossiers.jour, "gestor.wf-ssl_log"), [
      ligne("198.51.100.7", il_y_a(1), "/", 200),
      ligne("198.51.100.7", il_y_a(1), "/clients?q=martin", 200),
      ligne("203.0.113.5", il_y_a(2), "/.env", 403),
      ligne("203.0.113.5", il_y_a(2), "/wp-login.php", 404),
      ligne("203.0.113.5", il_y_a(2), "/clients?q=1'+OR+'1'='1", 200),
      ligne("192.0.2.44", il_y_a(3), "/", 200, "sqlmap/1.8"),
      ligne("192.0.2.44", il_y_a(3), "/api/taches", 200, "curl/8.5.0"),
      "ligne illisible",
    ].join("\n"));
    const mois = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][maintenant.getUTCMonth()];
    await writeFile(join(dossiers.archives, `gestor.wf-ssl_log-${mois}-${maintenant.getUTCFullYear()}.gz`), gzipSync([
      ligne("203.0.113.5", il_y_a(30), "/xmlrpc.php", 404),
      ligne("203.0.113.6", il_y_a(24 * 20), "/.git/config", 404), // plus de 8 jours : ignorée
    ].join("\n")));
  });
  afterAll(async () => pool?.end());

  it("garde seulement les requêtes suspectes des 8 derniers jours, sans doublon", async () => {
    oublierLectureArchives();
    const bilan = await analyserJournalServeur(pool, { hote: "gestor.wf", maintenant, dossiers });
    expect(bilan).toMatchObject({ lignes: 9, suspectes: 5, nouvelles: 5, erreur: null });
    expect(bilan.sources).toEqual(["access-logs/gestor.wf-ssl_log", expect.stringMatching(/^logs\/gestor\.wf-ssl_log-\w{3}-\d{4}\.gz$/)]);
    const types = await lignes<{ kind: string; ip: string; status: number }>(pool, "SELECT kind, ip, status FROM security_events ORDER BY kind");
    expect(types.map((t) => t.kind)).toEqual(["fichier_sensible", "injection_sql", "outil", "php", "php"]);
    // Deuxième passage (archives non relues avant une heure) : rien de nouveau.
    const encore = await analyserJournalServeur(pool, { hote: "gestor.wf", maintenant, dossiers });
    expect(encore).toMatchObject({ suspectes: 4, nouvelles: 0 });
    expect(encore.sources).toHaveLength(1);
    const [scan] = await lignes<{ n: number }>(pool, "SELECT COUNT(*) AS n FROM security_scans");
    expect(Number(scan.n)).toBe(2);
  });

  it("journal introuvable : erreur notée, aucune donnée inventée", async () => {
    const bilan = await analyserJournalServeur(pool, { hote: "absent.example", maintenant, dossiers, forcerArchives: true });
    expect(bilan).toMatchObject({ lignes: 0, nouvelles: 0, sources: [], erreur: expect.stringMatching(/introuvable/) });
  });

  it("rapport : requêtes par type, adresses IP, connexions refusées et bloquées, nouvelle IP, niveau d'alerte", async () => {
    const user = randomUUID();
    for (let i = 0; i < 5; i++)
      await executer(pool, "INSERT INTO login_attempts (ip, email, step, succeeded, created_at) VALUES ('203.0.113.5', 'x@exemple.fr', 'password', 0, UTC_TIMESTAMP(3) - INTERVAL ? MINUTE)", [i]);
    await executer(pool, "INSERT INTO login_attempts (ip, email, step, succeeded, created_at) VALUES ('198.51.100.7', NULL, 'second_factor', 0, UTC_TIMESTAMP(3) - INTERVAL 2 HOUR)");
    await executer(pool, `INSERT INTO activity_log (user_id, action, details, ip, created_at) VALUES
      (?, 'connexion', '{"methode":"code"}', '198.51.100.7', UTC_TIMESTAMP(3) - INTERVAL 40 DAY),
      (?, 'connexion', '{"methode":"code"}', '198.51.100.7', UTC_TIMESTAMP(3) - INTERVAL 1 DAY),
      (?, 'export_clients', NULL, '198.51.100.7', UTC_TIMESTAMP(3) - INTERVAL 1 HOUR)`, [user, user, user]);

    const calme = await rapportSecurite(pool, 30);
    expect(calme.total).toBe(5);
    expect(calme.graves).toBe(1); // l'injection SQL a reçu une réponse 200
    expect(calme.niveau).toBe("rouge");
    expect(calme.parIp[0]).toMatchObject({ ip: "203.0.113.5", n: 4, refus: 5 });
    expect(calme.refus).toEqual([
      expect.objectContaining({ ip: "203.0.113.5", n: 5, bloquee: true, etapes: ["password"] }),
      expect.objectContaining({ ip: "198.51.100.7", n: 1, bloquee: false, etapes: ["second_factor"] }),
    ]);
    expect(calme.connexions).toEqual([expect.objectContaining({ ip: "198.51.100.7", nouvelleIp: false, methode: "code" })]);
    expect(calme.actions).toEqual([expect.objectContaining({ libelle: "Export des clients et contacts" })]);
    expect(calme.analyse).toMatchObject({ erreur: expect.stringMatching(/absent\.example/) });

    await executer(pool, "INSERT INTO activity_log (user_id, action, details, ip, created_at) VALUES (?, 'connexion', NULL, '192.0.2.200', UTC_TIMESTAMP(3))", [user]);
    const apres = await rapportSecurite(pool, 30);
    expect(apres.nouvellesIp).toBe(1);
    expect(apres.connexions[0]).toMatchObject({ ip: "192.0.2.200", nouvelleIp: true });

    const filtre = await rapportSecurite(pool, 30, "php");
    expect(filtre.derniers.map((d) => d.chemin).sort()).toEqual(["/wp-login.php", "/xmlrpc.php"]);
    expect((await rapportSecurite(pool, 1)).parType.map((t) => t.type).sort()).toEqual(["fichier_sensible", "injection_sql", "outil", "php"]);
  });

  it("aucune activité : niveau vert", async () => {
    await executer(pool, "DELETE FROM security_events");
    await executer(pool, "DELETE FROM login_attempts");
    await executer(pool, "DELETE FROM activity_log WHERE action = 'connexion' AND ip = '192.0.2.200'");
    expect((await rapportSecurite(pool, 7)).niveau).toBe("vert");
  });
});
