import mysql from "mysql2/promise";
import { lireConfiguration } from "./env";

let pool: mysql.Pool | undefined;

/** Connexion partagée à MariaDB. Les requêtes doivent toujours être paramétrées (jamais de concaténation). */
export function db(): mysql.Pool {
  if (!pool) {
    const { DATABASE_URL } = lireConfiguration();
    pool = mysql.createPool({
      uri: DATABASE_URL,
      connectionLimit: 5,
      timezone: "Z",
      dateStrings: ["DATE"],
    });
  }
  return pool;
}
