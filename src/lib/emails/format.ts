/**
 * Mise en page des e-mails : le texte simple saisi par Hugo devient un message HTML aux couleurs de Com'Hugo,
 * accompagné d'une version texte. Tout le texte est échappé : aucune balise saisie n'est interprétée.
 *
 * Mise en forme possible : paragraphes (ligne vide), retours à la ligne, **gras**, liens https://… et adresses e-mail.
 */

export type Variables = Record<string, string | null | undefined>;

/** Variables disponibles dans les modèles, avec leur explication (page « Modèles »). */
export const VARIABLES_MODELE: Record<string, string> = {
  prenom: "Prénom du contact",
  nom_contact: "Prénom et nom du contact",
  client: "Nom du client",
  entreprise: "Nom de l'entreprise prospectée",
  site: "Nom du site",
  adresse_site: "Adresse du site",
  prestation: "Intitulé de la prestation",
  formule: "Formule de maintenance",
  echeance: "Date d'échéance",
  date_limite: "Date limite de signature du devis",
  jours_restants: "Jours restants avant la date limite",
  montant_ht: "Montant HT du renouvellement",
  montant_ttc: "Montant TTC du renouvellement",
};

export function echapperHtml(texte: string): string {
  return texte.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

/**
 * Remplace {{variable}} par sa valeur. Une variable vide ou inconnue disparaît, sans laisser d'espace orphelin
 * (« Bonjour {{prenom}}, » sans prénom → « Bonjour, »).
 */
export function remplirVariables(modele: string, variables: Variables): string {
  return modele.replace(/([ \t]*)\{\{\s*([a-z_]+)\s*\}\}/g, (_, espace: string, nom: string) => {
    const valeur = variables[nom];
    return valeur ? `${espace}${valeur}` : "";
  });
}

/** Variables utilisées dans un texte et absentes de la liste connue (pour prévenir Hugo). */
export function variablesInconnues(texte: string): string[] {
  const noms = [...texte.matchAll(/\{\{\s*([a-zA-Z_]+)\s*\}\}/g)].map((m) => m[1]);
  return [...new Set(noms.filter((n) => !(n in VARIABLES_MODELE)))];
}

const LIEN = /(https?:\/\/[^\s<>"]+[^\s<>".,;:!?)])|([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})/g;

/** Une ligne de texte → HTML : échappement, **gras**, liens. */
function ligneHtml(ligne: string): string {
  const morceaux: string[] = [];
  let dernier = 0;
  for (const m of ligne.matchAll(LIEN)) {
    morceaux.push(grasHtml(echapperHtml(ligne.slice(dernier, m.index))));
    const texte = echapperHtml(m[0]);
    const cible = m[1] ? texte : `mailto:${texte}`;
    morceaux.push(`<a href="${cible}" style="color:#E5293A;text-decoration:underline">${texte}</a>`);
    dernier = m.index! + m[0].length;
  }
  morceaux.push(grasHtml(echapperHtml(ligne.slice(dernier))));
  return morceaux.join("");
}

function grasHtml(texteEchappe: string): string {
  return texteEchappe.replace(/\*\*(.+?)\*\*/g, '<strong style="color:#110020">$1</strong>');
}

/** Corps du message en HTML (paragraphes et retours à la ligne). */
export function texteVersHtml(texte: string): string {
  return texte
    .replace(/\r\n?/g, "\n")
    .trim()
    .split(/\n{2,}/)
    .filter((p) => p.trim())
    .map((p) => `<p style="margin:0 0 16px 0">${p.split("\n").map(ligneHtml).join("<br>")}</p>`)
    .join("\n");
}

/** Version texte : sans les ** du gras. */
export function texteBrut(texte: string): string {
  return texte.replace(/\r\n?/g, "\n").trim().replace(/\*\*(.+?)\*\*/g, "$1");
}

export type Message = { html: string; texte: string };

/** Message complet : gabarit Com'Hugo (largeur 600 px, compatible avec les logiciels de messagerie), corps et signature. */
export function composerMessage(p: { objet: string; corps: string; signature: string | null }): Message {
  const signature = p.signature?.trim() ?? "";
  const html = `<!DOCTYPE html>
<html lang="fr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${echapperHtml(p.objet)}</title>
</head>
<body style="margin:0;padding:0;background:#F0F0F0">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F0F0F0">
<tr><td align="center" style="padding:32px 12px">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" style="width:100%;max-width:600px;background:#FFFFFF;border-radius:12px;overflow:hidden">
<tr><td style="background:#110020;padding:22px 32px">
<span style="font-family:Arial,Helvetica,sans-serif;font-size:18px;font-weight:bold;letter-spacing:1px;color:#FFFFFF">COM'HUGO</span>
</td></tr>
<tr><td style="height:4px;background:#E5293A;font-size:0;line-height:0">&nbsp;</td></tr>
<tr><td style="padding:32px;font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.6;color:#110020">
${texteVersHtml(p.corps)}
${signature ? `<div style="margin-top:24px;padding-top:16px;border-top:1px solid #E6E1E8;color:#4A3A55">${texteVersHtml(signature)}</div>` : ""}
</td></tr>
</table>
</td></tr>
</table>
</body>
</html>`;
  const texte = [texteBrut(p.corps), signature ? `--\n${texteBrut(signature)}` : ""].filter(Boolean).join("\n\n");
  return { html, texte };
}

/** En préproduction : bandeau ajouté au message, qui rappelle à qui il aurait été envoyé. */
export function ajouterBandeauPreproduction(message: Message, destinatairePrevu: string): Message {
  const bandeau = `<div style="background:#FFF4CC;border-bottom:2px solid #E5293A;padding:10px 16px;font-family:Arial,Helvetica,sans-serif;font-size:13px;color:#110020">
<strong>Essai de préproduction</strong> : ce message aurait été envoyé à ${echapperHtml(destinatairePrevu)}. Aucun client ne l'a reçu.</div>`;
  return {
    html: message.html.replace(/<body([^>]*)>/, `<body$1>\n${bandeau}`),
    texte: `[ESSAI DE PRÉPRODUCTION — destinataire prévu : ${destinatairePrevu}. Aucun client ne l'a reçu.]\n\n${message.texte}`,
  };
}
