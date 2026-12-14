/** Fichiers de tableur : CSV à la française et Excel (.xlsx) écrit sans bibliothèque, relu ici octet par octet. */
import { inflateRawSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { colonne, crc32, ecrireCsv, ecrireXlsx, texteXml, type Tableau } from "@/lib/exports/tableur";

/** Relit une archive ZIP : vérifie signatures, tailles et CRC de chaque fichier. */
function lireZip(zip: Buffer): Map<string, string> {
  const fichiers = new Map<string, string>();
  const fin = zip.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  expect(fin).toBeGreaterThan(0);
  const nombre = zip.readUInt16LE(fin + 10);
  let p = zip.readUInt32LE(fin + 16);
  for (let i = 0; i < nombre; i++) {
    expect(zip.readUInt32LE(p)).toBe(0x02014b50);
    const taille = zip.readUInt32LE(p + 20);
    const brute = zip.readUInt32LE(p + 24);
    const crc = zip.readUInt32LE(p + 16);
    const longNom = zip.readUInt16LE(p + 28);
    const nom = zip.subarray(p + 46, p + 46 + longNom).toString("utf8");
    const local = zip.readUInt32LE(p + 42);
    expect(zip.readUInt32LE(local)).toBe(0x04034b50);
    const debut = local + 30 + zip.readUInt16LE(local + 26) + zip.readUInt16LE(local + 28);
    const contenu = inflateRawSync(zip.subarray(debut, debut + taille));
    expect(contenu.length, nom).toBe(brute);
    expect(crc32(contenu), nom).toBe(crc);
    fichiers.set(nom, contenu.toString("utf8"));
    p += 46 + longNom + zip.readUInt16LE(p + 30) + zip.readUInt16LE(p + 32);
  }
  return fichiers;
}

const T: Tableau = {
  entetes: ["Client", "Téléphone", "Notes"],
  lignes: [
    ["Boulangerie « Martin » & fils", "0612345678", 'Dit "bonjour"; à rappeler\nlundi'],
    ["=HYPERLINK(\"http://pirate.example\")", "+33 6 12 34 56 78", null],
    ["@SOMME(A1)", "-1", " espaces "],
  ],
};

describe("CSV", () => {
  it("UTF-8 avec BOM, point-virgule, CRLF, guillemets doublés", () => {
    const csv = ecrireCsv(T).toString("utf8");
    expect(csv.startsWith("﻿Client;Téléphone;Notes\r\n")).toBe(true);
    expect(csv).toContain('Boulangerie « Martin » & fils;0612345678;"Dit ""bonjour""; à rappeler\nlundi"\r\n');
    expect(csv.endsWith("\r\n")).toBe(true);
  });
  it("aucune formule ne peut s'exécuter à l'ouverture (apostrophe devant = + - @)", () => {
    const csv = ecrireCsv(T).toString("utf8");
    expect(csv).toContain(`"'=HYPERLINK(""http://pirate.example"")";'+33 6 12 34 56 78;`);
    expect(csv).toContain(`'@SOMME(A1);'-1;" espaces "`);
  });
});

describe("Excel (.xlsx)", () => {
  const fichiers = lireZip(ecrireXlsx(T, "Clients et contacts"));

  it("archive complète et valide (CRC, tailles), parties Office attendues", () => {
    expect([...fichiers.keys()].sort()).toEqual(["[Content_Types].xml", "_rels/.rels", "xl/_rels/workbook.xml.rels", "xl/styles.xml", "xl/workbook.xml", "xl/worksheets/sheet1.xml"]);
    expect(fichiers.get("xl/workbook.xml")).toContain('<sheet name="Clients et contacts" sheetId="1" r:id="rId1"/>');
  });

  it("cellules en texte (jamais de formule), 0 du téléphone conservé, XML échappé, en-tête en gras figé et filtrable", () => {
    const feuille = fichiers.get("xl/worksheets/sheet1.xml")!;
    expect(feuille).not.toContain("<f>");
    expect(feuille).toContain('<c r="B2" s="0" t="inlineStr"><is><t xml:space="preserve">0612345678</t></is></c>');
    expect(feuille).toContain("Boulangerie « Martin » &amp; fils");
    expect(feuille).toContain("=HYPERLINK(&quot;http://pirate.example&quot;)");
    expect(feuille).toContain('<c r="A1" s="1" t="inlineStr">');
    expect(feuille).toContain('state="frozen"');
    expect(feuille).toContain('<autoFilter ref="A1:C4"/>');
    // Cellule vide : absente.
    expect(feuille).not.toContain('r="C3"');
  });

  it("caractères interdits en XML retirés, colonnes nommées comme Excel", () => {
    expect(texteXml("a\u0000b\u0007c<d>")).toBe("abc&lt;d&gt;");
    expect([0, 25, 26, 27, 51, 52, 701, 702].map(colonne)).toEqual(["A", "Z", "AA", "AB", "AZ", "BA", "ZZ", "AAA"]);
  });

  it("nom de feuille : caractères interdits remplacés, 31 caractères au plus", () => {
    const f = lireZip(ecrireXlsx({ entetes: ["A"], lignes: [] }, "Clients/contacts: [2026] et beaucoup plus long"));
    expect(f.get("xl/workbook.xml")).toContain('<sheet name="Clients contacts   2026  et bea"');
  });
});
