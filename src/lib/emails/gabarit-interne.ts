import { echapperHtml } from "./format";

/**
 * Mise en page des e-mails automatiques adressés à Hugo (rapport du matin, alertes de surveillance) — demande du 16/12/2026 :
 * bandeau coloré, chiffres en tuiles, cartes par rubrique, boutons, pictos. HTML « à l'ancienne » (tableaux, styles en ligne)
 * pour un affichage correct dans Gmail, Apple Mail et Outlook. Tout texte venant de la base est échappé.
 * La version texte (pour les messageries sans HTML) reste celle d'avant.
 */

export type Ton = "rouge" | "orange" | "vert" | "bleu" | "violet" | "gris" | "encre";

const COULEURS: Record<Ton, { fond: string; texte: string; clair: string; trait: string }> = {
  rouge: { fond: "#e5293a", texte: "#ffffff", clair: "#fdecee", trait: "#e5293a" },
  orange: { fond: "#f59e0b", texte: "#110020", clair: "#fff6e5", trait: "#f59e0b" },
  vert: { fond: "#008a20", texte: "#ffffff", clair: "#e7f6ea", trait: "#008a20" },
  bleu: { fond: "#0e7490", texte: "#ffffff", clair: "#e6f4f7", trait: "#0e7490" },
  violet: { fond: "#6d28d9", texte: "#ffffff", clair: "#f1ebfd", trait: "#6d28d9" },
  gris: { fond: "#e9e6ee", texte: "#110020", clair: "#f6f5f8", trait: "#c9c3d3" },
  encre: { fond: "#110020", texte: "#ffffff", clair: "#f6f5f8", trait: "#110020" },
};

const POLICE = "font-family:Arial,Helvetica,sans-serif;";
const e = (t: string) => echapperHtml(t);

export type ElementCarte = { titre: string; detail?: string | null; lien?: string | null; badge?: { texte: string; ton: Ton } | null };

export type Bloc =
  | { type: "texte"; html: string }
  | { type: "chiffres"; tuiles: { valeur: string; libelle: string; ton: Ton }[] }
  | { type: "section"; emoji: string; titre: string; ton: Ton; elements: ElementCarte[]; plus?: string | null }
  | { type: "faits"; lignes: [string, string][] }
  | { type: "etapes"; emoji: string; titre: string; etapes: string[]; ton: Ton }
  | { type: "bouton"; libelle: string; lien: string; ton?: Ton }
  | { type: "liste"; emoji: string; titre: string; lignes: string[] };

export type Gabarit = {
  objet: string;
  /** Texte d'aperçu affiché par la messagerie à côté de l'objet. */
  apercu: string;
  bandeau: { emoji: string; surtitre: string; titre: string; soustitre?: string | null; ton: Ton };
  blocs: Bloc[];
  pied: string;
};

/** Texte simple → HTML échappé, avec **gras** et retours à la ligne. */
export function enrichir(texte: string): string {
  return e(texte).replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>").replace(/\n/g, "<br>");
}

function tuiles(liste: { valeur: string; libelle: string; ton: Ton }[]): string {
  const largeur = Math.floor(100 / Math.max(1, liste.length));
  return `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="margin:0 0 20px 0;"><tr>${liste
    .map((t, i) => {
      const c = COULEURS[t.ton];
      return `<td width="${largeur}%" valign="top" style="padding:0 ${i < liste.length - 1 ? "8px" : "0"} 0 0;">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0"><tr><td style="background:${c.fond};border-radius:14px;padding:14px 12px;${POLICE}color:${c.texte};text-align:center;">
<div style="font-size:30px;line-height:34px;font-weight:bold;">${e(t.valeur)}</div>
<div style="font-size:12px;line-height:16px;font-weight:bold;opacity:0.9;">${e(t.libelle)}</div>
</td></tr></table></td>`;
    })
    .join("")}</tr></table>`;
}

function section(b: Extract<Bloc, { type: "section" }>): string {
  const c = COULEURS[b.ton];
  const lignes = b.elements
    .map((el) => {
      const titre = el.lien ? `<a href="${e(el.lien)}" style="color:#110020;text-decoration:none;font-weight:bold;">${e(el.titre)}</a>` : `<strong>${e(el.titre)}</strong>`;
      const badge = el.badge
        ? ` <span style="display:inline-block;background:${COULEURS[el.badge.ton].fond};color:${COULEURS[el.badge.ton].texte};border-radius:999px;padding:1px 8px;font-size:11px;font-weight:bold;">${e(el.badge.texte)}</span>`
        : "";
      const ouvrir = el.lien ? `<td width="70" align="right" valign="middle" style="padding-left:8px;"><a href="${e(el.lien)}" style="${POLICE}font-size:12px;font-weight:bold;color:${c.trait === "#c9c3d3" ? "#110020" : c.trait};text-decoration:none;white-space:nowrap;">Ouvrir&nbsp;›</a></td>` : "";
      return `<tr><td style="padding:10px 14px;border-top:1px solid #eeeaf2;"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0"><tr>
<td valign="middle" style="${POLICE}font-size:14px;line-height:20px;color:#110020;">${titre}${badge}${el.detail ? `<div style="font-size:13px;line-height:18px;color:#5b4f66;">${e(el.detail)}</div>` : ""}</td>${ouvrir}
</tr></table></td></tr>`;
    })
    .join("");
  return `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="margin:0 0 16px 0;border:1px solid #e4dfea;border-left:5px solid ${c.trait};border-radius:12px;background:#ffffff;">
<tr><td style="padding:11px 14px;background:${c.clair};border-radius:0 11px 0 0;${POLICE}font-size:14px;font-weight:bold;color:#110020;">${b.emoji}&nbsp; ${e(b.titre)} <span style="display:inline-block;background:${c.fond};color:${c.texte};border-radius:999px;padding:1px 8px;font-size:12px;margin-left:4px;">${b.elements.length}${b.plus ? "+" : ""}</span></td></tr>
${lignes}${b.plus ? `<tr><td style="padding:8px 14px;border-top:1px solid #eeeaf2;${POLICE}font-size:13px;color:#5b4f66;">${e(b.plus)}</td></tr>` : ""}
</table>`;
}

function bloc(b: Bloc): string {
  switch (b.type) {
    case "texte":
      return `<p style="margin:0 0 16px 0;${POLICE}font-size:15px;line-height:22px;color:#110020;">${b.html}</p>`;
    case "chiffres":
      return tuiles(b.tuiles);
    case "section":
      return section(b);
    case "faits":
      return `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="margin:0 0 18px 0;background:#f6f5f8;border-radius:12px;">${b.lignes
        .map(([k, v]) => `<tr><td width="34%" valign="top" style="padding:9px 14px;${POLICE}font-size:13px;color:#5b4f66;">${e(k)}</td><td valign="top" style="padding:9px 14px;${POLICE}font-size:14px;font-weight:bold;color:#110020;">${enrichir(v)}</td></tr>`)
        .join("")}</table>`;
    case "etapes": {
      const c = COULEURS[b.ton];
      return `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="margin:0 0 18px 0;border:1px solid #e4dfea;border-radius:12px;">
<tr><td colspan="2" style="padding:11px 14px;background:${c.clair};border-radius:11px 11px 0 0;${POLICE}font-size:14px;font-weight:bold;color:#110020;">${b.emoji}&nbsp; ${e(b.titre)}</td></tr>
${b.etapes
  .map(
    (t, i) => `<tr><td width="34" valign="top" style="padding:10px 0 10px 14px;"><div style="width:24px;height:24px;line-height:24px;border-radius:12px;background:${c.fond};color:${c.texte};text-align:center;${POLICE}font-size:12px;font-weight:bold;">${i + 1}</div></td>
<td valign="top" style="padding:10px 14px 10px 6px;${POLICE}font-size:14px;line-height:20px;color:#110020;">${enrichir(t)}</td></tr>`,
  )
  .join("")}</table>`;
    }
    case "bouton": {
      const c = COULEURS[b.ton ?? "encre"];
      return `<table role="presentation" cellspacing="0" cellpadding="0" border="0" style="margin:6px 0 22px 0;"><tr><td style="background:${c.fond};border-radius:12px;">
<a href="${e(b.lien)}" style="display:inline-block;padding:13px 22px;${POLICE}font-size:15px;font-weight:bold;color:${c.texte};text-decoration:none;">${e(b.libelle)}&nbsp;→</a></td></tr></table>`;
    }
    case "liste":
      return `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="margin:0 0 18px 0;background:#f6f5f8;border-radius:12px;">
<tr><td style="padding:11px 14px 4px 14px;${POLICE}font-size:14px;font-weight:bold;color:#110020;">${b.emoji}&nbsp; ${e(b.titre)}</td></tr>
${b.lignes.map((l) => `<tr><td style="padding:3px 14px;${POLICE}font-size:13px;line-height:19px;color:#5b4f66;">• ${enrichir(l)}</td></tr>`).join("")}
<tr><td style="height:10px;line-height:10px;font-size:1px;">&nbsp;</td></tr></table>`;
  }
}

export function gabaritInterne(g: Gabarit): string {
  const c = COULEURS[g.bandeau.ton];
  return `<!DOCTYPE html>
<html lang="fr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light">
<title>${e(g.objet)}</title>
</head>
<body style="margin:0;padding:0;background:#f1eef4;">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;">${e(g.apercu)}</div>
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background:#f1eef4;"><tr><td align="center" style="padding:24px 12px;">
<table role="presentation" width="600" cellspacing="0" cellpadding="0" border="0" style="width:100%;max-width:600px;">
<tr><td style="background:${c.fond};border-radius:20px 20px 0 0;padding:26px 28px 24px 28px;${POLICE}color:${c.texte};">
<div style="font-size:12px;line-height:16px;font-weight:bold;letter-spacing:1.5px;text-transform:uppercase;opacity:0.85;">${e(g.bandeau.surtitre)}</div>
<div style="font-size:26px;line-height:32px;font-weight:bold;margin-top:6px;">${g.bandeau.emoji}&nbsp; ${e(g.bandeau.titre)}</div>
${g.bandeau.soustitre ? `<div style="font-size:15px;line-height:21px;margin-top:6px;opacity:0.92;">${e(g.bandeau.soustitre)}</div>` : ""}
</td></tr>
<tr><td style="background:#ffffff;border-radius:0 0 20px 20px;padding:24px 28px 10px 28px;">
${g.blocs.map(bloc).join("\n")}
</td></tr>
<tr><td style="padding:16px 28px;${POLICE}font-size:12px;line-height:17px;color:#7a6f86;text-align:center;">${enrichir(g.pied)}<br>COM'HUGO · GESTION WEB</td></tr>
</table>
</td></tr></table>
</body>
</html>`;
}
