/**
 * Tests sur une VRAIE base MariaDB, uniquement si TEST_DATABASE_URL est défini
 * (base de test de la préproduction et service MariaDB de GitHub Actions).
 * Sécurité : refuse de fonctionner si le nom de la base ne se termine pas par « _test »,
 * car toutes les tables sont supprimées au départ.
 */
import { randomBytes } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import mysql, { type Pool, type RowDataPacket } from "mysql2/promise";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { MESSAGES } from "@/lib/auth/commun";
import { changerMotDePasse, etatCompte, regenererCodesSecours } from "@/lib/auth/compte";
import { connexionMotDePasse, connexionSecondFacteur } from "@/lib/auth/connexion";
import {
  enregistrerIdentifiants,
  finaliserInstallation,
  lireLienInstallation,
  secretEnAttente,
} from "@/lib/auth/installation";
import { lireSession } from "@/lib/auth/sessions";
import { creerPool, lignes } from "@/lib/db";
import { genererJeton } from "@/lib/securite/jetons";
import { codeHotp, base32Decoder, codeTotp, pasTotp } from "@/lib/securite/totp";

const URL_TEST = process.env.TEST_DATABASE_URL;
const ctx = { ip: "203.0.113.10", userAgent: "vitest" };

describe.skipIf(!URL_TEST)("authentification sur base réelle", () => {
  let pool: Pool;
  let secret = "";
  let codesSecours: string[] = [];
  const email = "hugo@exemple.fr";
  let motDePasse = "Premier-mot-de-passe-42";
  // Chaque connexion utilise un instant différent (les codes déjà utilisés sont refusés).
  let instant = Date.now();
  const prochainInstant = () => (instant += 90_000);

  const creerLien = async (type: "creation" | "reset") => {
    const jeton = genererJeton();
    // Même requête que bin/creer-lien-admin.sh : vérifie aussi que SHA2() de MariaDB = hacherJeton().
    await pool.execute(
      `INSERT INTO setup_tokens (id, token_hash, purpose, expires_at, created_at)
       VALUES (UUID(), SHA2(?, 256), ?, UTC_TIMESTAMP(3) + INTERVAL 30 MINUTE, UTC_TIMESTAMP(3))`,
      [jeton, type],
    );
    return jeton;
  };
  const viderTentatives = () => pool.execute("DELETE FROM login_attempts");
  const codeFaux = (s: string, t: number) => {
    const valides = [-1, 0, 1].map((e) => codeHotp(base32Decoder(s), pasTotp(t) + e));
    let n = 0;
    while (valides.includes(String(n).padStart(6, "0"))) n++;
    return String(n).padStart(6, "0");
  };
  const seConnecter = async (mdp = motDePasse) => {
    const etape1 = await connexionMotDePasse(pool, email, mdp, ctx);
    if (!etape1.ok) throw new Error(etape1.erreur);
    const t = prochainInstant();
    const etape2 = await connexionSecondFacteur(pool, etape1.jetonSession, codeTotp(secret, t), t, ctx);
    if (!etape2.ok) throw new Error(etape2.erreur);
    return etape2.jetonSession;
  };

  beforeAll(async () => {
    const nomBase = new URL(URL_TEST!).pathname.slice(1);
    if (!nomBase.endsWith("_test")) throw new Error(`Base « ${nomBase} » refusée : son nom doit se terminer par _test.`);
    process.env.APP_ENCRYPTION_KEY = randomBytes(32).toString("base64");
    process.env.AUTH_SECRET = randomBytes(32).toString("hex");

    const admin = await mysql.createConnection({ uri: URL_TEST, multipleStatements: true });
    const [tables] = await admin.query<RowDataPacket[]>(
      "SELECT table_name AS t FROM information_schema.tables WHERE table_schema = DATABASE()",
    );
    await admin.query("SET FOREIGN_KEY_CHECKS = 0");
    for (const { t } of tables) await admin.query(`DROP TABLE \`${t}\``);
    await admin.query("SET FOREIGN_KEY_CHECKS = 1");
    const dossier = path.resolve(__dirname, "../../migrations");
    for (const fichier of readdirSync(dossier).filter((f) => f.endsWith(".sql")).sort()) {
      await admin.query(readFileSync(path.join(dossier, fichier), "utf8"));
    }
    await admin.end();
    pool = creerPool(URL_TEST!);
  });

  afterAll(async () => {
    await pool?.end();
  });

  it("refuse un lien inconnu", async () => {
    expect(await lireLienInstallation(pool, "inconnu")).toBeNull();
    expect(await lireLienInstallation(pool, undefined)).toBeNull();
  });

  it("crée le compte avec un lien à usage unique", async () => {
    const jeton = await creerLien("creation");
    const lien = await lireLienInstallation(pool, jeton);
    expect(lien).toMatchObject({ type: "creation", identifiantsSaisis: false, emailActuel: null });

    expect(await enregistrerIdentifiants(pool, jeton, email, motDePasse, "autre", ctx)).toMatchObject({ ok: false });
    expect(await enregistrerIdentifiants(pool, jeton, email, "court", "court", ctx)).toMatchObject({ ok: false });
    expect(await enregistrerIdentifiants(pool, jeton, "pas-un-email", motDePasse, motDePasse, ctx)).toMatchObject({ ok: false });
    expect(await enregistrerIdentifiants(pool, jeton, "  Hugo@Exemple.FR ", motDePasse, motDePasse, ctx)).toEqual({ ok: true });

    const attente = await secretEnAttente(pool, jeton);
    expect(attente?.email).toBe(email);
    secret = attente!.secret;
    expect(secret).toMatch(/^[A-Z2-7]{32}$/);
    // Rien n'est créé tant que le code n'est pas confirmé.
    expect(await lignes(pool, "SELECT id FROM users")).toHaveLength(0);

    const t = prochainInstant();
    expect(await finaliserInstallation(pool, jeton, codeFaux(secret, t), t, ctx)).toEqual({ ok: false, erreur: MESSAGES.code });
    const fin = await finaliserInstallation(pool, jeton, codeTotp(secret, t), t, ctx);
    expect(fin.ok).toBe(true);
    if (!fin.ok) return;
    codesSecours = fin.codesSecours;
    expect(codesSecours).toHaveLength(10);

    const [compte] = await lignes<{ email: string; password_hash: string; totp_secret_enc: string }>(pool, "SELECT * FROM users");
    expect(compte.email).toBe(email);
    expect(compte.password_hash).not.toContain(motDePasse);
    expect(compte.totp_secret_enc).not.toContain(secret);
    const [lienUtilise] = await lignes<{ used_at: Date | null; pending_password_hash: string | null }>(
      pool,
      "SELECT used_at, pending_password_hash FROM setup_tokens",
    );
    expect(lienUtilise.used_at).not.toBeNull();
    expect(lienUtilise.pending_password_hash).toBeNull();
  });

  it("refuse de réutiliser le lien et tout nouveau lien de création", async () => {
    const [{ n }] = await lignes<{ n: number }>(pool, "SELECT COUNT(*) AS n FROM setup_tokens WHERE used_at IS NOT NULL");
    expect(Number(n)).toBe(1);
    const nouveau = await creerLien("creation");
    expect(await lireLienInstallation(pool, nouveau)).toBeNull();
    const t = prochainInstant();
    expect(await finaliserInstallation(pool, nouveau, codeTotp(secret, t), t, ctx)).toEqual({
      ok: false,
      erreur: MESSAGES.lienInvalide,
    });
  });

  it("connexion en deux étapes, sans rejeu possible du code", async () => {
    expect(await connexionMotDePasse(pool, email, "mauvais-mot-de-passe", ctx)).toEqual({ ok: false, erreur: MESSAGES.identifiants });
    expect(await connexionMotDePasse(pool, "inconnu@exemple.fr", motDePasse, ctx)).toEqual({ ok: false, erreur: MESSAGES.identifiants });

    const etape1 = await connexionMotDePasse(pool, "HUGO@exemple.fr", motDePasse, ctx);
    expect(etape1.ok).toBe(true);
    if (!etape1.ok) return;
    expect(await lireSession(pool, etape1.jetonSession)).toMatchObject({ etape: "second_factor", email });

    const t = prochainInstant();
    expect(await connexionSecondFacteur(pool, etape1.jetonSession, codeFaux(secret, t), t, ctx)).toEqual({
      ok: false,
      erreur: MESSAGES.code,
      recommencer: false,
    });
    const etape2 = await connexionSecondFacteur(pool, etape1.jetonSession, codeTotp(secret, t), t, ctx);
    expect(etape2.ok).toBe(true);
    if (!etape2.ok) return;
    expect(etape2.jetonSession).not.toBe(etape1.jetonSession);
    expect(await lireSession(pool, etape2.jetonSession)).toMatchObject({ etape: "complete", email });
    expect(await lireSession(pool, etape1.jetonSession)).toBeNull();

    // Le même code ne peut pas servir une seconde fois.
    const autre = await connexionMotDePasse(pool, email, motDePasse, ctx);
    if (!autre.ok) throw new Error(autre.erreur);
    expect(await connexionSecondFacteur(pool, autre.jetonSession, codeTotp(secret, t), t, ctx)).toMatchObject({ ok: false });
    await viderTentatives();
  });

  it("un code de secours ne sert qu'une fois", async () => {
    const premier = await connexionMotDePasse(pool, email, motDePasse, ctx);
    if (!premier.ok) throw new Error(premier.erreur);
    const t = prochainInstant();
    expect((await connexionSecondFacteur(pool, premier.jetonSession, codesSecours[0].toUpperCase(), t, ctx)).ok).toBe(true);

    const second = await connexionMotDePasse(pool, email, motDePasse, ctx);
    if (!second.ok) throw new Error(second.erreur);
    expect((await connexionSecondFacteur(pool, second.jetonSession, codesSecours[0], t, ctx)).ok).toBe(false);
    const [journal] = await lignes<{ details: unknown }>(
      pool,
      "SELECT details FROM activity_log WHERE action = 'connexion' ORDER BY id DESC LIMIT 1",
    );
    const details = typeof journal.details === "string" ? JSON.parse(journal.details) : journal.details;
    expect(details).toMatchObject({ methode: "code_secours", codes_restants: 9 });
    await viderTentatives();
  });

  it("bloque après 5 échecs, même avec le bon mot de passe", async () => {
    for (let i = 0; i < 5; i++) await connexionMotDePasse(pool, email, `faux-${i}-mot-de-passe`, ctx);
    expect(await connexionMotDePasse(pool, email, motDePasse, ctx)).toEqual({ ok: false, erreur: MESSAGES.bloque });
    // Une autre adresse IP reste bloquée au-delà de 10 échecs sur le compte.
    const autreIp = { ...ctx, ip: "198.51.100.7" };
    for (let i = 0; i < 5; i++) await connexionMotDePasse(pool, email, `faux-${i}-mot-de-passe`, autreIp);
    expect(await connexionMotDePasse(pool, email, motDePasse, { ...ctx, ip: "192.0.2.1" })).toEqual({
      ok: false,
      erreur: MESSAGES.bloque,
    });
    await viderTentatives();
    expect((await connexionMotDePasse(pool, email, motDePasse, ctx)).ok).toBe(true);
  });

  it("ferme les sessions inactives ou expirées", async () => {
    const jeton = await seConnecter();
    const session = await lireSession(pool, jeton);
    expect(session?.etape).toBe("complete");
    await pool.execute("UPDATE sessions SET last_seen_at = UTC_TIMESTAMP(3) - INTERVAL 3 HOUR WHERE id = ?", [session!.id]);
    expect(await lireSession(pool, jeton)).toBeNull();
    expect(await lignes(pool, "SELECT id FROM sessions WHERE id = ?", [session!.id])).toHaveLength(0);

    const attente = await connexionMotDePasse(pool, email, motDePasse, ctx);
    if (!attente.ok) throw new Error(attente.erreur);
    await pool.execute("UPDATE sessions SET expires_at = UTC_TIMESTAMP(3) - INTERVAL 1 SECOND WHERE stage = 'second_factor'");
    const t = prochainInstant();
    expect(await connexionSecondFacteur(pool, attente.jetonSession, codeTotp(secret, t), t, ctx)).toMatchObject({
      ok: false,
      recommencer: true,
    });
  });

  it("enregistre les dates en UTC", async () => {
    const [ligne] = await lignes<{ ecart: number }>(
      pool,
      "SELECT ABS(TIMESTAMPDIFF(SECOND, created_at, UTC_TIMESTAMP())) AS ecart FROM activity_log ORDER BY id DESC LIMIT 1",
    );
    expect(Number(ligne.ecart)).toBeLessThan(60);
    const [session] = await lignes<{ created_at: Date }>(pool, "SELECT created_at FROM sessions ORDER BY created_at DESC LIMIT 1");
    expect(Math.abs(session.created_at.getTime() - Date.now())).toBeLessThan(120_000);
  });

  it("change le mot de passe et ferme les autres sessions", async () => {
    const autreAppareil = await seConnecter();
    const jeton = await seConnecter();
    const session = (await lireSession(pool, jeton))!;
    expect((await etatCompte(pool, session)).autresSessions).toBeGreaterThanOrEqual(1);

    const nouveau = "Deuxieme-mot-de-passe-43";
    let t = prochainInstant();
    expect(
      await changerMotDePasse(pool, session, { actuel: "faux", nouveau, confirmation: nouveau, code: codeTotp(secret, t) }, t, ctx),
    ).toMatchObject({ ok: false });
    t = prochainInstant();
    expect(
      await changerMotDePasse(pool, session, { actuel: motDePasse, nouveau, confirmation: nouveau, code: codeTotp(secret, t) }, t, ctx),
    ).toEqual({ ok: true });
    expect(await lireSession(pool, autreAppareil)).toBeNull();
    expect(await lireSession(pool, jeton)).not.toBeNull();
    expect((await connexionMotDePasse(pool, email, motDePasse, ctx)).ok).toBe(false);
    motDePasse = nouveau;
    await viderTentatives();
    await seConnecter();
  });

  it("régénère les codes de secours", async () => {
    const session = (await lireSession(pool, await seConnecter()))!;
    const t = prochainInstant();
    const resultat = await regenererCodesSecours(pool, session, codeTotp(secret, t), t, ctx);
    expect(resultat.ok).toBe(true);
    if (!resultat.ok) return;
    expect(resultat.codesSecours).toHaveLength(10);
    expect((await etatCompte(pool, session)).codesRestants).toBe(10);
    const attente = await connexionMotDePasse(pool, email, motDePasse, ctx);
    if (!attente.ok) throw new Error(attente.erreur);
    expect((await connexionSecondFacteur(pool, attente.jetonSession, codesSecours[1], t, ctx)).ok).toBe(false);
    codesSecours = resultat.codesSecours;
    await viderTentatives();
  });

  it("réinitialise le compte (téléphone perdu) et ferme toutes les sessions", async () => {
    const ancienne = await seConnecter();
    const jeton = await creerLien("reset");
    expect(await lireLienInstallation(pool, jeton)).toMatchObject({ type: "reset", emailActuel: email });
    const nouveau = "Troisieme-mot-de-passe-44";
    expect(await enregistrerIdentifiants(pool, jeton, email, nouveau, nouveau, ctx)).toEqual({ ok: true });
    const attente = await secretEnAttente(pool, jeton);
    expect(attente!.secret).not.toBe(secret);
    const t = prochainInstant();
    const fin = await finaliserInstallation(pool, jeton, codeTotp(attente!.secret, t), t, ctx);
    expect(fin.ok).toBe(true);

    expect(await lireSession(pool, ancienne)).toBeNull();
    expect(await lignes(pool, "SELECT id FROM users")).toHaveLength(1);
    expect((await connexionMotDePasse(pool, email, motDePasse, ctx)).ok).toBe(false);
    secret = attente!.secret;
    motDePasse = nouveau;
    await viderTentatives();
    expect(await seConnecter()).toBeTruthy();
  });

  it("garde une trace des opérations sensibles", async () => {
    const actions = (await lignes<{ action: string }>(pool, "SELECT DISTINCT action FROM activity_log")).map((l) => l.action);
    expect(actions).toEqual(
      expect.arrayContaining([
        "compte_cree",
        "connexion",
        "connexion_refusee",
        "mot_de_passe_modifie",
        "codes_secours_regeneres",
        "compte_reinitialise",
      ]),
    );
    const journal = JSON.stringify(await lignes(pool, "SELECT * FROM activity_log"));
    expect(journal).not.toContain(motDePasse);
    expect(journal).not.toContain(secret);
  });
});
