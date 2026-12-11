import { describe, expect, it } from "vitest";
import { lireConfiguration } from "@/lib/env";

const valide = {
  APP_ENV: "preproduction",
  APP_URL: "https://exemple.universe.wf",
  DATABASE_URL: "mysql://u:p@localhost:3306/base",
  AUTH_SECRET: "a".repeat(44),
  APP_ENCRYPTION_KEY: "b".repeat(44),
  CRON_SECRET: "c".repeat(64),
};

describe("lireConfiguration", () => {
  it("accepte une configuration complète", () => {
    expect(lireConfiguration(valide).APP_ENV).toBe("preproduction");
  });

  it("refuse un environnement inconnu (sécurité des envois d'e-mails)", () => {
    expect(() => lireConfiguration({ ...valide, APP_ENV: "prod" })).toThrow(/APP_ENV/);
  });

  it("refuse une configuration incomplète sans révéler les secrets", () => {
    try {
      lireConfiguration({ ...valide, AUTH_SECRET: "court" });
      expect.unreachable();
    } catch (e) {
      const message = (e as Error).message;
      expect(message).toMatch(/AUTH_SECRET/);
      expect(message).not.toContain(valide.APP_ENCRYPTION_KEY);
    }
  });
});
