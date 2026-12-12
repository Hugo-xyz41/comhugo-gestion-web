import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { chiffrer, cleChiffrement, dechiffrer } from "@/lib/securite/chiffrement";
import {
  genererCodesSecours,
  genererJeton,
  hacherCodeSecours,
  hacherJeton,
  normaliserCodeSecours,
} from "@/lib/securite/jetons";
import { controlerNouveauMotDePasse, hacherMotDePasse, verifierMotDePasse } from "@/lib/securite/mots-de-passe";
import {
  base32Decoder,
  base32Encoder,
  codeHotp,
  codeTotp,
  genererSecretTotp,
  uriOtpauth,
  verifierTotp,
} from "@/lib/securite/totp";

describe("base32 (RFC 4648)", () => {
  const cas: [string, string][] = [
    ["", ""],
    ["f", "MY"],
    ["fo", "MZXQ"],
    ["foo", "MZXW6"],
    ["foob", "MZXW6YQ"],
    ["fooba", "MZXW6YTB"],
    ["foobar", "MZXW6YTBOI"],
  ];
  it.each(cas)("encode %j en %s", (texte, attendu) => {
    expect(base32Encoder(Buffer.from(texte))).toBe(attendu);
    expect(base32Decoder(attendu).toString()).toBe(texte);
  });
  it("aller-retour sur des octets aléatoires", () => {
    const octets = randomBytes(20);
    expect(base32Decoder(base32Encoder(octets)).equals(octets)).toBe(true);
  });
  it("refuse un caractère invalide", () => {
    expect(() => base32Decoder("ABC1")).toThrow();
  });
});

describe("HOTP / TOTP (RFC 4226 et 6238)", () => {
  const secret = Buffer.from("12345678901234567890");
  it("vecteurs de test HOTP", () => {
    const attendus = ["755224", "287082", "359152", "969429", "338314", "254676", "287922", "162583", "399871", "520489"];
    attendus.forEach((code, compteur) => expect(codeHotp(secret, compteur)).toBe(code));
  });
  it("vecteurs de test TOTP SHA-1 à 8 chiffres", () => {
    const cas: [number, string][] = [
      [59, "94287082"],
      [1111111109, "07081804"],
      [1111111111, "14050471"],
      [1234567890, "89005924"],
      [2000000000, "69279037"],
      [20000000000, "65353130"],
    ];
    for (const [secondes, code] of cas) expect(codeHotp(secret, Math.floor(secondes / 30), 8)).toBe(code);
  });

  const secretB32 = genererSecretTotp();
  const maintenant = Date.UTC(2026, 11, 12, 10, 0, 15);

  it("le secret fait 160 bits (32 caractères base32)", () => {
    expect(secretB32).toMatch(/^[A-Z2-7]{32}$/);
  });
  it("accepte le code courant, le précédent et le suivant", () => {
    for (const ecart of [-30_000, 0, 30_000]) {
      expect(verifierTotp(secretB32, codeTotp(secretB32, maintenant + ecart), maintenant, null)).not.toBeNull();
    }
  });
  it("refuse un code trop ancien ou de mauvais format", () => {
    expect(verifierTotp(secretB32, codeTotp(secretB32, maintenant - 90_000), maintenant, null)).toBeNull();
    expect(verifierTotp(secretB32, "12345", maintenant, null)).toBeNull();
    expect(verifierTotp(secretB32, "abcdef", maintenant, null)).toBeNull();
  });
  it("refuse de réutiliser un code (rejeu)", () => {
    const code = codeTotp(secretB32, maintenant);
    const pas = verifierTotp(secretB32, code, maintenant, null);
    expect(pas).not.toBeNull();
    expect(verifierTotp(secretB32, code, maintenant, pas)).toBeNull();
  });
  it("produit une adresse otpauth lisible par les applications", () => {
    const uri = uriOtpauth("JBSWY3DPEHPK3PXP", "hugo@exemple.fr", "COM'HUGO Gestion");
    expect(uri).toMatch(/^otpauth:\/\/totp\/COM'HUGO%20Gestion:hugo%40exemple\.fr\?secret=JBSWY3DPEHPK3PXP&issuer=COM%27HUGO%20Gestion/);
    expect(uri).toContain("digits=6");
    expect(uri).toContain("period=30");
  });
});

describe("mots de passe", () => {
  it("vérifie le bon mot de passe et refuse les autres", async () => {
    const empreinte = await hacherMotDePasse("Un-mot-de-passe-solide");
    expect(empreinte).toMatch(/^scrypt\$32768\$8\$1\$/);
    expect(empreinte).not.toContain("solide");
    expect(await verifierMotDePasse("Un-mot-de-passe-solide", empreinte)).toBe(true);
    expect(await verifierMotDePasse("un-mot-de-passe-solide", empreinte)).toBe(false);
    expect(await verifierMotDePasse("Un-mot-de-passe-solide", "texte-quelconque")).toBe(false);
  });
  it("deux empreintes du même mot de passe sont différentes (sel)", async () => {
    expect(await hacherMotDePasse("identique-identique")).not.toBe(await hacherMotDePasse("identique-identique"));
  });
  it("contrôle les règles", () => {
    expect(controlerNouveauMotDePasse("court", "a@b.fr")).toMatch(/12 caractères/);
    expect(controlerNouveauMotDePasse("aaaaaaaaaaaaaa", "a@b.fr")).toMatch(/trop simple/);
    expect(controlerNouveauMotDePasse("hugo@exemple.fr", "Hugo@Exemple.fr")).toMatch(/adresse e-mail/);
    expect(controlerNouveauMotDePasse("x".repeat(129), "a@b.fr")).toMatch(/dépasser/);
    expect(controlerNouveauMotDePasse("Correct-Cheval-Pile", "a@b.fr")).toBeNull();
  });
});

describe("chiffrement AES-256-GCM", () => {
  const cle = randomBytes(32);
  it("aller-retour", () => {
    const chiffre = chiffrer("JBSWY3DPEHPK3PXP", cle);
    expect(chiffre.startsWith("v1:")).toBe(true);
    expect(chiffre).not.toContain("JBSWY3DP");
    expect(dechiffrer(chiffre, cle)).toBe("JBSWY3DPEHPK3PXP");
  });
  it("refuse une valeur modifiée ou une autre clé", () => {
    const chiffre = chiffrer("secret", cle);
    const octets = Buffer.from(chiffre.slice(3), "base64");
    octets[octets.length - 1] ^= 1;
    expect(() => dechiffrer("v1:" + octets.toString("base64"), cle)).toThrow();
    expect(() => dechiffrer(chiffre, randomBytes(32))).toThrow();
  });
  it("exige une clé de 32 octets", () => {
    expect(() => cleChiffrement("trop-courte")).toThrow(/32 octets/);
    expect(cleChiffrement(randomBytes(32).toString("base64")).length).toBe(32);
  });
});

describe("jetons et codes de secours", () => {
  it("jetons aléatoires de 256 bits, empreinte SHA-256", () => {
    const jeton = genererJeton();
    expect(jeton).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(genererJeton()).not.toBe(jeton);
    expect(hacherJeton("abc")).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  });
  it("10 codes de secours distincts au format abcde-fghij", () => {
    const codes = genererCodesSecours();
    expect(codes).toHaveLength(10);
    expect(new Set(codes).size).toBe(10);
    for (const code of codes) expect(code).toMatch(/^[2-9a-hjkmnp-z]{5}-[2-9a-hjkmnp-z]{5}$/);
  });
  it("normalise la saisie (majuscules, espaces, tirets)", () => {
    expect(normaliserCodeSecours(" ABCDE-FGHJK ")).toBe("abcdefghjk");
    expect(normaliserCodeSecours("abcde fghjk")).toBe("abcdefghjk");
    expect(normaliserCodeSecours("abcde-fghij")).toBeNull(); // « i » n'existe pas dans l'alphabet
    expect(normaliserCodeSecours("123456")).toBeNull();
  });
  it("empreinte liée au secret du serveur", () => {
    process.env.AUTH_SECRET = "a".repeat(40);
    const premiere = hacherCodeSecours("abcdefghjk");
    process.env.AUTH_SECRET = "b".repeat(40);
    expect(hacherCodeSecours("abcdefghjk")).not.toBe(premiere);
  });
});
