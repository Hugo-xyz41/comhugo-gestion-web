/**
 * Mise en page des e-mails écrits en texte : volontairement aucune mise en page (ni bandeau, ni cadre, ni couleurs),
 * pour qu'ils ressemblent à un message écrit à la main dans une messagerie ; seule la signature HTML de Hugo est ajoutée.
 * Une version texte accompagne chaque message. Tout le texte est échappé : aucune balise saisie n'est interprétée.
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
  contrat: "Type de contrat, prêt à écrire après « contrat » : « de maintenance », « d'hébergement »…",
  formule: "Formule de maintenance",
  echeance: "Date d'échéance",
  delai_echeance: "Délai avant l'échéance : « dans 30 jours », « demain », « aujourd'hui »",
  date_limite: "Date limite de signature du devis",
  jours_restants: "Jours restants avant la date limite",
  montant_ht: "Montant HT du renouvellement",
  montant_ttc: "Montant TTC du renouvellement",
  offre_renouvellement: "Rappels : formules de maintenance n°1, n°2, n°3 et leur résumé (ou l'hébergement), selon la prestation, sans prix",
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
    morceaux.push(`<a href="${cible}">${texte}</a>`);
    dernier = m.index! + m[0].length;
  }
  morceaux.push(grasHtml(echapperHtml(ligne.slice(dernier))));
  return morceaux.join("");
}

function grasHtml(texteEchappe: string): string {
  return texteEchappe.replace(/\*\*(.+?)\*\*/g, "<b>$1</b>");
}

/** Corps du message en HTML, comme l'écrit une messagerie : une ligne par <div>, une ligne vide entre les paragraphes. */
export function texteVersHtml(texte: string): string {
  return texte
    .replace(/\r\n?/g, "\n")
    .trim()
    .split(/\n{2,}/)
    .filter((p) => p.trim())
    .map((p) => p.split("\n").map((l) => `<div>${ligneHtml(l) || "<br>"}</div>`).join("\n"))
    .join("\n<div><br></div>\n");
}

/** Version texte : sans les ** du gras. */
export function texteBrut(texte: string): string {
  return texte.replace(/\r\n?/g, "\n").trim().replace(/\*\*(.+?)\*\*/g, "$1");
}

export type Message = { html: string; texte: string };

/**
 * Message complet, sans mise en page : le texte avec la police par défaut de la messagerie du destinataire,
 * puis la signature HTML de Hugo (et « -- » suivi de sa version texte dans la version texte).
 */
export function composerMessage(p: { objet: string; corps: string; signature: string | null }): Message {
  const signature = p.signature?.trim() ?? "";
  const html = `<!DOCTYPE html>
<html lang="fr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${echapperHtml(p.objet)}</title>
</head>
<body>
<div dir="ltr">
${texteVersHtml(p.corps)}
${signature ? `<div><br></div>\n<div><br></div>\n<div class="signature">\n${signature}\n</div>` : ""}
</div>
</body>
</html>`;
  const texteSignature = signature ? htmlVersTexte(signature) : "";
  const texte = [texteBrut(p.corps), texteSignature ? `-- \n${texteSignature}` : ""].filter(Boolean).join("\n\n");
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

// ── Modèles HTML (mis en page par Hugo) ─────────────────────────────────────

/** « dans 30 jours », « demain », « aujourd'hui », « dépassée depuis 3 jours » (jours restants avant l'échéance). */
/** Valeurs d'exemple pour les aperçus de modèles (« dans 30 jours »). */
export function variablesExemple(): Variables {
  return {
    prenom: "Marie", nom_contact: "Marie Martin", client: "Boulangerie Martin", site: "Site vitrine", adresse_site: "https://exemple.fr",
    prestation: "maintenance", contrat: "de maintenance", formule: "Corrective", echeance: "15 janvier 2027", delai_echeance: delaiEcheance(30), date_limite: "16 décembre 2026",
    jours_restants: "30", montant_ht: "180,00 €", montant_ttc: "216,00 €",
  };
}

export function delaiEcheance(jours: number): string {
  if (jours > 1) return `dans ${jours} jours`;
  if (jours === 1) return "demain";
  if (jours === 0) return "aujourd'hui";
  return `dépassée depuis ${-jours} jour${jours < -1 ? "s" : ""}`;
}

/**
 * Comme remplirVariables, mais chaque valeur est échappée : un nom de client ne peut pas casser la mise en page.
 * Une valeur sur plusieurs lignes (liste des formules) garde ses retours à la ligne et son **gras**.
 */
export function remplirVariablesHtml(modele: string, variables: Variables): string {
  // Comme pour le texte : une variable vide emporte l'espace qui la précède (« Bonjour {{prenom}} ! » → « Bonjour ! »).
  return modele.replace(/([ \t]*)\{\{\s*([a-z_]+)\s*\}\}/g, (_, espace: string, nom: string) => {
    const valeur = variables[nom];
    if (!valeur) return "";
    return espace + echapperHtml(valeur).replace(/\*\*(.+?)\*\*/g, "<b>$1</b>").replace(/\r?\n/g, "<br>");
  });
}

/**
 * Retire d'un modèle HTML ce qui n'a rien à faire dans un e-mail et pourrait être dangereux : scripts, cadres,
 * formulaires, attributs « on… » et liens « javascript: ». La mise en page (tableaux, styles, images) est conservée.
 */
export function nettoyerHtml(html: string): string {
  return html
    .replace(/<(script|iframe|object|embed|form|frameset)\b[\s\S]*?<\/\1\s*>/gi, "")
    .replace(/<\/?(script|iframe|object|embed|form|frame|frameset|base|link)\b[^>]*>/gi, "")
    .replace(/<meta\s+http-equiv\s*=\s*["']?refresh[^>]*>/gi, "")
    .replace(/\s+on[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, "")
    .replace(/(href|src)\s*=\s*(["'])\s*(javascript|vbscript|data):[^"']*\2/gi, '$1="#"');
}

const ENTITES: Record<string, string> = {
  nbsp: " ", amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", eacute: "é", Eacute: "É", egrave: "è", Egrave: "È", ecirc: "ê", agrave: "à",
  Agrave: "À", acirc: "â", ccedil: "ç", Ccedil: "Ç", ocirc: "ô", ucirc: "û", ugrave: "ù", icirc: "î", rsquo: "’", lsquo: "‘", laquo: "«",
  raquo: "»", hellip: "…", middot: "·", mdash: "—", ndash: "–", euro: "€", copy: "©", rarr: "→", larr: "←", zwnj: "",
};
const decoder = (t: string) =>
  t.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) =>
    e[0] === "#" ? String.fromCodePoint(e[1].toLowerCase() === "x" ? parseInt(e.slice(2), 16) : Number(e.slice(1))) : (Object.hasOwn(ENTITES, e) ? ENTITES[e] : Object.hasOwn(ENTITES, e.toLowerCase()) ? ENTITES[e.toLowerCase()] : m));

/** Version texte d'un e-mail HTML (pour les messageries qui n'affichent pas le HTML, et contre le classement en indésirable). */
export function htmlVersTexte(html: string): string {
  return decoder(
    html
      .replace(/<!--[\s\S]*?-->/g, "")
      .replace(/<(head|style|title)\b[\s\S]*?<\/\1\s*>/gi, "")
      .replace(/<div[^>]*display:\s*none[^>]*>[\s\S]*?<\/div>/gi, "")
      // Lien le plus intérieur d'abord (un bouton est parfois un lien dans un lien).
      .replace(/<a\b[^>]*href\s*=\s*["']([^"']+)["'][^>]*>((?:(?!<a\b)[\s\S])*?)<\/a>/gi, (_, lien: string, contenu: string) => {
        const texte = contenu.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
        const cible = lien.startsWith("mailto:") ? lien.slice(7).split("?")[0] : lien;
        if (!texte) return "";
        return texte === cible || !/^(https?:|mailto:)/.test(lien) ? texte : `${texte} (${cible})`;
      })
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(/<\/(p|div|tr|h[1-6]|li|table)>/gi, "\n")
      .replace(/<hr[^>]*>/gi, "\n----\n")
      .replace(/<[^>]+>/g, " "),
  )
    .split("\n")
    .map((l) => l.replace(/[ \t\u00a0]+/g, " ").trim())
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/**
 * Modèle HTML rempli, prêt à envoyer : variables remplacées (valeurs échappées) et commentaires retirés
 * (notes de travail du modèle) — sauf les commentaires conditionnels « [if mso] » utiles à Outlook.
 */
export function rendreModeleHtml(modele: string, variables: Variables): string {
  return remplirVariablesHtml(modele, variables).replace(/<!--(?!\[if)[\s\S]*?-->/g, "").trim();
}

/** Ajoute un fragment HTML juste avant </body> (ou à la fin s'il n'y en a pas). */
export function ajouterAvantFinCorps(html: string, fragment: string): string {
  return /<\/body>/i.test(html) ? html.replace(/<\/body>/i, `${fragment}\n</body>`) : `${html}\n${fragment}`;
}

/**
 * Fragment à insérer dans un message : si une page complète est collée (<!DOCTYPE>, <html>, <head>, <body>),
 * seul le contenu de <body> est gardé.
 */
export function fragmentHtml(html: string): string {
  const corps = /<body\b[^>]*>([\s\S]*?)(<\/body\s*>|$)/i.exec(html);
  return (corps ? corps[1] : html)
    .replace(/<!DOCTYPE[^>]*>/gi, "")
    .replace(/<head\b[\s\S]*?<\/head\s*>/gi, "")
    .replace(/<\/?(html|head|body)\b[^>]*>/gi, "")
    .trim();
}
