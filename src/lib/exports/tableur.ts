import { deflateRawSync } from "node:zlib";

/**
 * Fichiers de tableur, sans bibliothèque externe :
 *  - CSV « à la française » : UTF-8 avec BOM, séparateur point-virgule, fins de ligne CRLF (s'ouvre directement dans Excel) ;
 *  - Excel (.xlsx) : archive ZIP de quelques fichiers XML (format Office Open XML), cellules en texte.
 * Protection contre l'injection de formules : une valeur commençant par = + - @ (ou tabulation, retour chariot)
 * est précédée d'une apostrophe dans le CSV ; dans le fichier Excel, toutes les cellules sont du texte, jamais une formule.
 */

export type Cellule = string | number | null;
export type Tableau = { entetes: string[]; lignes: Cellule[][] };

// ── CSV ─────────────────────────────────────────────────────────────────────

function celluleCsv(v: Cellule): string {
  if (v === null) return "";
  let texte = String(v);
  if (typeof v === "string" && /^[=+\-@\t\r]/.test(texte)) texte = `'${texte}`;
  return /[";\r\n]/.test(texte) || texte !== texte.trim() ? `"${texte.replace(/"/g, '""')}"` : texte;
}

export function ecrireCsv(t: Tableau): Buffer {
  const lignes = [t.entetes, ...t.lignes].map((l) => l.map(celluleCsv).join(";"));
  return Buffer.from(`﻿${lignes.join("\r\n")}\r\n`, "utf8");
}

// ── ZIP (méthode « deflate », sans chiffrement) ─────────────────────────────

const TABLE_CRC = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

export function crc32(donnees: Buffer): number {
  let c = 0xffffffff;
  for (const octet of donnees) c = TABLE_CRC[(c ^ octet) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** Date et heure au format MS-DOS (fixes : le contenu seul compte). 1er janvier 2026, 0 h. */
const DATE_DOS = ((2026 - 1980) << 9) | (1 << 5) | 1;

export function ecrireZip(fichiers: { nom: string; contenu: Buffer }[]): Buffer {
  const locaux: Buffer[] = [];
  const centraux: Buffer[] = [];
  let position = 0;
  for (const f of fichiers) {
    const nom = Buffer.from(f.nom, "utf8");
    const compresse = deflateRawSync(f.contenu);
    const crc = crc32(f.contenu);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4); // version nécessaire
    local.writeUInt16LE(0x0800, 6); // noms en UTF-8
    local.writeUInt16LE(8, 8); // deflate
    local.writeUInt16LE(0, 10);
    local.writeUInt16LE(DATE_DOS, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(compresse.length, 18);
    local.writeUInt32LE(f.contenu.length, 22);
    local.writeUInt16LE(nom.length, 26);
    local.writeUInt16LE(0, 28);
    locaux.push(local, nom, compresse);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0x0800, 8);
    central.writeUInt16LE(8, 10);
    central.writeUInt16LE(0, 12);
    central.writeUInt16LE(DATE_DOS, 14);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(compresse.length, 20);
    central.writeUInt32LE(f.contenu.length, 24);
    central.writeUInt16LE(nom.length, 28);
    central.writeUInt32LE(position, 42);
    centraux.push(central, nom);
    position += 30 + nom.length + compresse.length;
  }
  const tailleCentral = centraux.reduce((n, b) => n + b.length, 0);
  const fin = Buffer.alloc(22);
  fin.writeUInt32LE(0x06054b50, 0);
  fin.writeUInt16LE(fichiers.length, 8);
  fin.writeUInt16LE(fichiers.length, 10);
  fin.writeUInt32LE(tailleCentral, 12);
  fin.writeUInt32LE(position, 16);
  return Buffer.concat([...locaux, ...centraux, fin]);
}

// ── Excel (.xlsx) ───────────────────────────────────────────────────────────

/** Échappe le XML et retire les caractères de contrôle interdits en XML. */
export function texteXml(v: string): string {
  return v
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]/g, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/** A, B, …, Z, AA, AB… */
export function colonne(index: number): string {
  let n = index + 1;
  let nom = "";
  while (n > 0) {
    const reste = (n - 1) % 26;
    nom = String.fromCharCode(65 + reste) + nom;
    n = Math.floor((n - 1) / 26);
  }
  return nom;
}

/** Excel limite une cellule à 32 767 caractères. */
const LIMITE_CELLULE = 32_767;

export function ecrireXlsx(t: Tableau, nomFeuille: string): Buffer {
  const feuille = texteXml(nomFeuille.replace(/[\\/?*[\]:]/g, " ").slice(0, 31) || "Feuille 1");
  const largeurs = t.entetes.map((e, i) =>
    Math.min(60, Math.max(10, e.length + 2, ...t.lignes.slice(0, 500).map((l) => (l[i] === null ? 0 : String(l[i]).length + 2)))),
  );
  const ligneXml = (cellules: Cellule[], rang: number, style: number) =>
    `<row r="${rang}">${cellules
      .map((v, i) => {
        if (v === null || v === "") return "";
        const ref = `${colonne(i)}${rang}`;
        if (typeof v === "number" && Number.isFinite(v)) return `<c r="${ref}" s="${style}"><v>${v}</v></c>`;
        return `<c r="${ref}" s="${style}" t="inlineStr"><is><t xml:space="preserve">${texteXml(String(v).slice(0, LIMITE_CELLULE))}</t></is></c>`;
      })
      .join("")}</row>`;
  const derniere = `${colonne(Math.max(0, t.entetes.length - 1))}${t.lignes.length + 1}`;
  const sheet = [
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
    '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">',
    '<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>',
    `<cols>${largeurs.map((l, i) => `<col min="${i + 1}" max="${i + 1}" width="${l}" customWidth="1"/>`).join("")}</cols>`,
    `<sheetData>${ligneXml(t.entetes, 1, 1)}${t.lignes.map((l, i) => ligneXml(l, i + 2, 0)).join("")}</sheetData>`,
    `<autoFilter ref="A1:${derniere}"/>`,
    "</worksheet>",
  ].join("");

  const fichiers: [string, string][] = [
    [
      "[Content_Types].xml",
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>',
    ],
    [
      "_rels/.rels",
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>',
    ],
    [
      "xl/workbook.xml",
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="${feuille}" sheetId="1" r:id="rId1"/></sheets><definedNames><definedName name="_xlnm._FilterDatabase" localSheetId="0" hidden="1">'${feuille.replace(/'/g, "''")}'!$A$1:$${colonne(Math.max(0, t.entetes.length - 1))}$${t.lignes.length + 1}</definedName></definedNames></workbook>`,
    ],
    [
      "xl/_rels/workbook.xml.rels",
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>',
    ],
    [
      "xl/styles.xml",
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs></styleSheet>',
    ],
    ["xl/worksheets/sheet1.xml", sheet],
  ];
  return ecrireZip(fichiers.map(([nom, contenu]) => ({ nom, contenu: Buffer.from(contenu, "utf8") })));
}
