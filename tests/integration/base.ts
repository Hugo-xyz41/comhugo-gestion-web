import { randomBytes } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import mysql, { type Pool, type RowDataPacket } from "mysql2/promise";
import { creerPool } from "@/lib/db";

/** URL de la base de test (préproduction : sc3lmay3747_test ; GitHub Actions : service MariaDB). */
export const URL_TEST = process.env.TEST_DATABASE_URL;

/**
 * Vide la base de test et y applique toutes les migrations, puis renvoie une connexion.
 * Refuse toute base dont le nom ne se termine pas par « _test » : toutes les tables sont supprimées.
 */
export async function preparerBase(): Promise<Pool> {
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
  return creerPool(URL_TEST!);
}
