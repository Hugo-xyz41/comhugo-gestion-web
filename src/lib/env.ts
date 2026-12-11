import { z } from "zod";

/** Environnements reconnus. Toute autre valeur bloque l'envoi d'e-mails (voir docs/02-environnements.md). */
export const ENVIRONNEMENTS = ["development", "preproduction", "production"] as const;
export type Environnement = (typeof ENVIRONNEMENTS)[number];

const schema = z.object({
  APP_ENV: z.enum(ENVIRONNEMENTS),
  APP_URL: z.string().url(),
  TZ_METIER: z.string().default("Europe/Paris"),
  DATABASE_URL: z.string().startsWith("mysql://"),
  AUTH_SECRET: z.string().min(32),
  APP_ENCRYPTION_KEY: z.string().min(32),
  CRON_SECRET: z.string().min(32),
  EMAIL_REDIRECTION: z.string().email().optional().or(z.literal("")),
  PAGESPEED_API_KEY: z.string().optional(),
});

export type Configuration = z.infer<typeof schema>;

/** Lit et valide la configuration. Lève une erreur sans jamais afficher les valeurs secrètes. */
export function lireConfiguration(source: Record<string, string | undefined> = process.env): Configuration {
  const resultat = schema.safeParse(source);
  if (!resultat.success) {
    const champs = resultat.error.issues.map((i) => i.path.join(".")).join(", ");
    throw new Error(`Configuration invalide ou incomplète : ${champs}`);
  }
  return resultat.data;
}

/** Libellé affiché dans l'interface. */
export function libelleEnvironnement(env: Environnement): string {
  return { development: "Développement", preproduction: "Préproduction", production: "Production" }[env];
}
