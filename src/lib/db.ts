import mysql from "mysql2/promise";
import type { Pool, PoolConnection, ResultSetHeader, RowDataPacket } from "mysql2/promise";
import { lireConfiguration } from "./env";

/**
 * Accès à MariaDB. Les requêtes sont TOUJOURS paramétrées (jamais de concaténation de valeurs).
 * Dates et heures : la base est réglée sur l'heure de Paris ; le code n'utilise donc jamais NOW()
 * ni de valeur par défaut, mais UTC_TIMESTAMP() et des dates JavaScript converties en UTC.
 */

export type Requetable = Pool | PoolConnection;
export type ValeurSql = string | number | boolean | Date | Buffer | null;

let pool: Pool | undefined;

export function creerPool(uri: string): Pool {
  return mysql.createPool({ uri, connectionLimit: 5, timezone: "Z", dateStrings: ["DATE"] });
}

/** Connexion partagée de l'application. */
export function db(): Pool {
  pool ??= creerPool(lireConfiguration().DATABASE_URL);
  return pool;
}

/** Requête de lecture : renvoie les lignes. */
export async function lignes<T>(base: Requetable, sql: string, valeurs: ValeurSql[] = []): Promise<T[]> {
  const [resultat] = await (base as Pool).execute<RowDataPacket[]>(sql, valeurs);
  return resultat as unknown as T[];
}

/** Requête d'écriture : renvoie le nombre de lignes touchées, etc. */
export async function executer(base: Requetable, sql: string, valeurs: ValeurSql[] = []): Promise<ResultSetHeader> {
  const [resultat] = await (base as Pool).execute<ResultSetHeader>(sql, valeurs);
  return resultat;
}

/** Exécute `travail` dans une transaction : tout est enregistré, ou rien. */
export async function transaction<T>(base: Pool, travail: (connexion: PoolConnection) => Promise<T>): Promise<T> {
  const connexion = await base.getConnection();
  try {
    await connexion.beginTransaction();
    const resultat = await travail(connexion);
    await connexion.commit();
    return resultat;
  } catch (erreur) {
    await connexion.rollback();
    throw erreur;
  } finally {
    connexion.release();
  }
}
