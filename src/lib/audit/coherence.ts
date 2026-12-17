import { RE_EMAIL, RE_TELEPHONE, telephoneNormalise, type PageCollectee } from "./collecte";
import type { Correctif, Optimisation, Positif } from "./contenu";
import { liste, nomPage } from "./controles";

/**
 * Cohérence du site d'une page à l'autre : téléphones, e-mails, adresses, liens d'appel et d'e-mail, itinéraires,
 * réseaux sociaux, liens vers un site de test, textes d'exemple oubliés, année du copyright.
 * Tout vient du texte et des liens réellement lus ; ce qui peut être voulu (deux numéros…) est présenté « À vérifier ».
 */

export type Adresse = { texte: string; numero: string; rue: string; codePostal: string; ville: string; pages: string[] };
export type Coordonnees = {
  telephones: { valeur: string; pages: string[] }[];
  emails: { valeur: string; pages: string[] }[];
  adresses: Adresse[];
  /** Ville la plus citée dans les adresses (pour le référencement local), ou null. */
  ville: string | null;
  /** Pages des réseaux sociaux de l'entreprise (liens vers un profil précis). */
  reseaux: string[];
};

const RESEAUX: { nom: string; hote: RegExp }[] = [
  { nom: "Facebook", hote: /(^|\.)facebook\.com$|(^|\.)fb\.com$/ },
  { nom: "Instagram", hote: /(^|\.)instagram\.com$/ },
  { nom: "LinkedIn", hote: /(^|\.)linkedin\.com$/ },
  { nom: "X (Twitter)", hote: /(^|\.)(twitter|x)\.com$/ },
  { nom: "YouTube", hote: /(^|\.)youtube\.com$/ },
  { nom: "TikTok", hote: /(^|\.)tiktok\.com$/ },
  { nom: "Pinterest", hote: /(^|\.)pinterest\.(com|fr)$/ },
];
/** Liens de réseau social laissés par un thème ou vers l'accueil du réseau, pas vers la page de l'entreprise. */
const PROFIL_FACTICE = /^\/?$|^\/(sharer|share|intent|home)\b|\/(your|votre|username|user-name|example|exemple|wordpress|elegantthemes|envato|themeforest|divi|themes?)\b/i;
const NUMEROS_EXEMPLE = new Set(["01 23 45 67 89", "06 12 34 56 78", "01 02 03 04 05", "06 00 00 00 00", "01 00 00 00 00", "00 00 00 00 00"]);
const EMAIL_EXEMPLE = /@(example|exemple|domain|domaine|votredomaine|votre-domaine|monsite|mon-site|test)\.|^(email|e-mail|votre-?email|nom|prenom|test|john|jean\.dupont)@/i;
const TEXTE_EXEMPLE = /lorem ipsum|dolor sit amet|hello world|bonjour tout le monde|page d['’]exemple|exemple de page|sample page|votre (texte|titre|contenu) ici|your (text|title|content) here|just another wordpress site|un site utilisant wordpress|texte (de remplacement|factice)|ceci est un exemple/i;
const HOTE_DE_TEST = /^(localhost|127\.0\.0\.1)$|\.local$|\.test$|(^|[.-])(staging|preprod|pre-prod|recette|dev|demo|sandbox)[.-]|\.o2switch\.net$|\.universe\.wf$|\.wpengine\.com$|\.kinsta\.cloud$|\.lws-hosting\.com$|\.planethoster\.(net|world)$/i;
const TEXTE_LIEN_VAGUE = /^(cliquez ici|cliquer ici|ici|en savoir plus|lire la suite|voir plus|suite|plus|découvrir|découvrez|click here|read more|more|voir|lien)$/i;
const CARTES = /(^|\.)google\.[a-z.]+$|maps\.app\.goo\.gl$|goo\.gl$|waze\.com$|maps\.apple\.com$/i;

const hote = (u: string) => {
  try {
    return new URL(u).hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return "";
  }
};
const sansAccents = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
/** « 02 54 00 00 01 » → « +33 2 54 00 00 01 ». */
export const telephoneInternational = (t: string) => (/^0\d( \d{2}){4}$/.test(t) ? `+33 ${t.slice(1)}` : t);

function regrouper<T extends string>(paires: { valeur: T; page: string }[]): { valeur: T; pages: string[] }[] {
  const m = new Map<T, Set<string>>();
  for (const p of paires) m.set(p.valeur, (m.get(p.valeur) ?? new Set()).add(p.page));
  return [...m].map(([valeur, pages]) => ({ valeur, pages: [...pages] })).sort((a, b) => b.pages.length - a.pages.length);
}

/** « 5 rue du Pont 41400 Montrichard » → numéro, rue, code postal, ville. */
export function lireAdresse(texte: string): Omit<Adresse, "pages"> | null {
  const m = texte.match(/^(\d{1,4}(?:\s?(?:bis|ter))?),?\s+(.+?),?\s+(\d{5})\s+(.+)$/i);
  if (!m) return null;
  const mots = m[4].trim().split(/\s+/);
  // La ville s'arrête au premier mot (sauf « Le Mans », « Saint Aignan »…) : la suite du texte n'en fait pas partie.
  const ville = /^(le|la|les|l['’]|saint|sainte|st|ste)$/i.test(mots[0]) && mots[1] ? `${mots[0]} ${mots[1]}` : mots[0];
  return { texte: `${m[1]} ${m[2]} ${m[3]} ${ville}`, numero: m[1].replace(/\s+/g, ""), rue: m[2].trim(), codePostal: m[3], ville: ville.replace(/[.,;]$/, "") };
}

export function releverCoordonnees(pages: PageCollectee[]): Coordonnees {
  const telephones = regrouper(pages.flatMap((p) => p.telephones.map((valeur) => ({ valeur, page: p.url }))));
  const emails = regrouper(pages.flatMap((p) => p.emails.map((valeur) => ({ valeur, page: p.url }))));
  const adresses = new Map<string, Adresse>();
  for (const p of pages)
    for (const brut of p.adresses) {
      const a = lireAdresse(brut);
      if (!a) continue;
      const cle = sansAccents(a.texte);
      const deja = adresses.get(cle);
      if (deja) deja.pages = [...new Set([...deja.pages, p.url])];
      else adresses.set(cle, { ...a, pages: [p.url] });
    }
  const villes = regrouper([...adresses.values()].flatMap((a) => a.pages.map((page) => ({ valeur: a.ville, page }))));
  const reseaux = [
    ...new Set(
      pages.flatMap((p) =>
        p.liens.filter((l) => !l.interne && RESEAUX.some((r) => r.hote.test(hote(l.href))) && !PROFIL_FACTICE.test(new URL(l.href).pathname)).map((l) => l.href.replace(/\/$/, "")),
      ),
    ),
  ].slice(0, 8);
  return { telephones, emails, adresses: [...adresses.values()].sort((a, b) => b.pages.length - a.pages.length), ville: villes[0]?.valeur ?? null, reseaux };
}

export type ResultatCoherence = { items: Correctif[]; seo: Optimisation[]; good: Positif[]; coordonnees: Coordonnees };

export function controlerCoherence(c: { pages: PageCollectee[]; origine: string; annee: number }): ResultatCoherence {
  const { pages } = c;
  const items: Correctif[] = [];
  const seo: Optimisation[] = [];
  const good: Positif[] = [];
  const coord = releverCoordonnees(pages);
  const fix = (x: Omit<Correctif, "id" | "type">) => items.push({ id: "", type: "fix", ...x });
  const listePages = (l: string[]) => liste(l);

  // ── Textes d'exemple oubliés ──
  const exemples = pages.flatMap((p) => p.texte.split("\n").filter((l) => TEXTE_EXEMPLE.test(l)).map((l) => ({ page: p.url, ligne: l })))
    .concat(pages.filter((p) => TEXTE_EXEMPLE.test(p.titre ?? "")).map((p) => ({ page: p.url, ligne: `Titre de la page : ${p.titre}` })));
  if (exemples.length)
    fix({
      prio: "urgent", cat: "Contenu", title: "Texte d'exemple oublié sur le site", where: listePages(exemples.map((x) => x.page)),
      why: "Un texte de démonstration (lorem ipsum, « Hello world », page d'exemple…) est visible : il fait amateur et Google l'indexe.",
      blocks: exemples.slice(0, 5).map((x) => ({ k: "text", label: `Trouvé sur : ${nomPage(x.page)}`, text: x.ligne.slice(0, 400) })),
    });

  // ── Téléphones ──
  const exemplesTel = coord.telephones.filter((t) => NUMEROS_EXEMPLE.has(t.valeur));
  for (const t of exemplesTel)
    fix({ prio: "urgent", cat: "Contact", title: `Numéro d'exemple affiché : ${t.valeur}`, where: listePages(t.pages), why: "Ce numéro ressemble à un numéro de démonstration du thème : les visiteurs ne peuvent pas joindre l'entreprise.", blocks: [{ k: "swap", before: t.valeur, after: "(le vrai numéro de l'entreprise)" }] });
  const vraisTel = coord.telephones.filter((t) => !NUMEROS_EXEMPLE.has(t.valeur));
  if (vraisTel.length > 1) {
    const principal = vraisTel[0];
    const isole = vraisTel.some((t) => t.pages.length === 1) && principal.pages.length >= 3;
    items.push({
      id: "", type: "check", prio: isole ? "urgent" : "important", cat: "Contact",
      title: `${vraisTel.length} numéros de téléphone différents sur le site`,
      where: vraisTel.map((t) => `**${t.valeur}** (${listePages(t.pages)})`).join(" · "),
      why: isole
        ? `Le numéro **${principal.valeur}** est sur ${principal.pages.length} pages, mais d'autres n'apparaissent qu'une fois : probablement un ancien numéro ou une faute de frappe.`
        : "Plusieurs numéros sont affichés. Si c'est voulu (fixe et portable, plusieurs services), rien à faire ; sinon, garder le bon partout.",
      blocks: [],
    });
  }

  // ── Liens d'appel et d'e-mail qui ne correspondent pas au texte affiché ──
  const vusContacts = new Set<string>();
  for (const p of pages)
    for (const l of p.contacts) {
      const cle = `${l.type}|${l.href}|${l.texte}`;
      if (vusContacts.has(cle)) continue;
      vusContacts.add(cle);
      if (l.type === "tel") {
        const numeroLien = telephoneNormalise(l.href);
        const affiche = [...l.texte.matchAll(RE_TELEPHONE)].map((m) => telephoneNormalise(m[0]))[0];
        if (!/^0\d( \d{2}){4}$/.test(numeroLien))
          fix({ prio: "urgent", cat: "Contact", title: `Bouton d'appel cassé : « tel:${l.href} »`, where: `${nomPage(p.url)}, lien « ${l.texte || "sans texte"} »`, why: "Le numéro du lien est incomplet ou mal écrit : le téléphone ne pourra pas appeler.", blocks: affiche ? [{ k: "swap", before: `tel:${l.href}`, after: `tel:${telephoneInternational(affiche).replace(/ /g, "")}` }] : [] });
        else if (affiche && affiche !== numeroLien)
          fix({ prio: "urgent", cat: "Contact", title: `Le bouton « ${affiche} » appelle un autre numéro (${numeroLien})`, where: `${nomPage(p.url)}, lien « ${l.texte} »`, why: "Le numéro affiché et le numéro appelé au clic sont différents.", blocks: [{ k: "swap", before: `tel:${l.href}`, after: `tel:${telephoneInternational(affiche).replace(/ /g, "")}` }] });
      } else {
        const affiche = l.texte.match(RE_EMAIL)?.[0]?.toLowerCase();
        if (affiche && affiche !== l.href.toLowerCase())
          fix({ prio: "urgent", cat: "Contact", title: `Le lien « ${affiche} » écrit à une autre adresse (${l.href})`, where: `${nomPage(p.url)}`, why: "L'adresse affichée et l'adresse utilisée au clic sont différentes.", blocks: [{ k: "swap", before: `mailto:${l.href}`, after: `mailto:${affiche}` }] });
      }
    }
  const contacts = pages.flatMap((p) => p.contacts);
  if (vraisTel.length && !contacts.some((l) => l.type === "tel"))
    fix({
      prio: "important", cat: "Contact", title: "Numéro de téléphone non cliquable", where: listePages(vraisTel[0].pages),
      why: `**${vraisTel[0].valeur}** est écrit en texte simple : sur mobile, un numéro cliquable déclenche l'appel en un geste (beaucoup de visiteurs appellent depuis Google).`,
      blocks: [{ k: "code", label: "Lien à mettre à la place du numéro (module Texte en mode HTML, ou bouton avec ce lien)", code: `<a href="tel:${telephoneInternational(vraisTel[0].valeur).replace(/ /g, "")}">${vraisTel[0].valeur}</a>` }],
    });

  // ── E-mails ──
  for (const e of coord.emails.filter((x) => EMAIL_EXEMPLE.test(x.valeur)))
    fix({ prio: "urgent", cat: "Contact", title: `Adresse e-mail d'exemple : ${e.valeur}`, where: listePages(e.pages), why: "Adresse de démonstration laissée par le thème ou un formulaire : personne ne la lit.", blocks: [{ k: "swap", before: e.valeur, after: "(la vraie adresse de l'entreprise)" }] });
  const vraisEmails = coord.emails.filter((x) => !EMAIL_EXEMPLE.test(x.valeur));
  const domaines = new Set(vraisEmails.map((x) => x.valeur.split("@")[1]));
  if (vraisEmails.length > 1 && domaines.size > 1)
    items.push({
      id: "", type: "check", prio: "bonus", cat: "Contact", title: `${vraisEmails.length} adresses e-mail différentes`,
      where: vraisEmails.map((x) => `**${x.valeur}** (${listePages(x.pages)})`).join(" · "),
      why: "Plusieurs adresses, sur des domaines différents : vérifier qu'elles sont toutes lues, et préférer l'adresse au nom du site (plus professionnelle).", blocks: [],
    });

  // ── Adresses : même rue, numéros différents ──
  const parRue = new Map<string, Adresse[]>();
  for (const a of coord.adresses) {
    const cle = `${sansAccents(a.rue)}|${a.codePostal}`;
    parRue.set(cle, [...(parRue.get(cle) ?? []), a]);
  }
  for (const versions of parRue.values()) {
    const numeros = new Set(versions.map((v) => v.numero));
    if (numeros.size < 2) continue;
    const [principale] = [...versions].sort((a, b) => b.pages.length - a.pages.length);
    items.push({
      id: "", type: "check", prio: "urgent", cat: "Adresse",
      title: `Deux adresses différentes : ${[...numeros].join(" ou ")} ${principale.rue} ?`,
      where: versions.map((v) => `**${v.texte}** (${listePages(v.pages)})`).join(" · "),
      why: "La même rue apparaît avec des numéros différents : Google, les GPS et les clients peuvent se tromper. Vérifier la bonne adresse et la mettre partout (pied de page, contact, mentions légales, fiche Google).",
      blocks: versions.filter((v) => v !== principale).map((v) => ({ k: "swap", before: v.texte, after: principale.texte })),
    });
  }

  // ── Itinéraires ──
  const cartes = regrouper(pages.flatMap((p) => p.liens.filter((l) => !l.interne && CARTES.test(hote(l.href)) && /maps|goo\.gl|waze/i.test(l.href)).map((l) => ({ valeur: l.href, page: p.url }))));
  if (cartes.length > 1)
    items.push({
      id: "", type: "check", prio: "important", cat: "Adresse", title: `${cartes.length} liens d'itinéraire différents`,
      where: listePages(cartes.flatMap((x) => x.pages)),
      why: "Les boutons « Itinéraire » ou « Google Maps » ne mènent pas tous au même endroit : ouvrir chacun et vérifier qu'il montre bien l'établissement.",
      blocks: [{ k: "steps", steps: cartes.slice(0, 6).map((x) => `\`${x.valeur.slice(0, 120)}\` (${listePages(x.pages)})`) }],
    });

  // ── Réseaux sociaux ──
  const factices = regrouper(pages.flatMap((p) => p.liens.filter((l) => !l.interne && RESEAUX.some((r) => r.hote.test(hote(l.href))) && PROFIL_FACTICE.test(new URL(l.href).pathname)).map((l) => ({ valeur: l.href, page: p.url }))));
  if (factices.length)
    fix({
      prio: "important", cat: "Liens", title: `${factices.length} lien${factices.length > 1 ? "s" : ""} de réseau social qui ne mène${factices.length > 1 ? "nt" : ""} pas à votre page`,
      where: listePages(factices.flatMap((x) => x.pages)),
      why: `Lien vers l'accueil du réseau ou lien d'exemple du thème : ${factices.slice(0, 5).map((x) => `\`${x.valeur}\``).join(", ")}. Mettre l'adresse de la page de l'entreprise, ou retirer l'icône.`,
      blocks: [],
    });

  // ── Liens vers un site de test ou en http:// ──
  const test = regrouper(pages.flatMap((p) => p.liens.filter((l) => !l.interne && HOTE_DE_TEST.test(hote(l.href)) && hote(l.href) !== hote(c.origine)).map((l) => ({ valeur: l.href, page: p.url }))));
  if (test.length)
    fix({
      prio: "urgent", cat: "Liens", title: `${test.length} lien${test.length > 1 ? "s" : ""} vers une adresse de test ou de développement`,
      where: listePages(test.flatMap((x) => x.pages)),
      why: `Ces liens mènent à une copie de travail du site, pas au site public : ${test.slice(0, 5).map((x) => `\`${x.valeur.slice(0, 120)}\``).join(", ")}.`,
      blocks: [{ k: "steps", steps: ["Remplacer l'adresse de test par l'adresse du site public dans chaque lien (menu, boutons, textes).", "Avec l'extension **Better Search Replace**, remplacer l'ancienne adresse dans toute la base (faire une sauvegarde avant)."] }],
    });
  if (c.origine.startsWith("https://")) {
    const http = regrouper(pages.flatMap((p) => p.liens.filter((l) => l.interne && l.href.startsWith("http://")).map((l) => ({ valeur: l.href, page: p.url }))));
    if (http.length)
      fix({
        prio: "important", cat: "Liens", title: `${http.length} lien${http.length > 1 ? "s" : ""} interne${http.length > 1 ? "s" : ""} en http:// au lieu de https://`,
        where: listePages(http.flatMap((x) => x.pages)),
        why: `Chaque clic passe par une redirection, plus lente : ${http.slice(0, 4).map((x) => `\`${x.valeur.slice(0, 100)}\``).join(", ")}.`,
        blocks: [{ k: "steps", steps: ["Corriger ces liens en https://.", "Pour tout le site d'un coup : extension **Better Search Replace**, remplacer `http://" + hote(c.origine) + "` par `https://" + hote(c.origine) + "` (sauvegarde avant)."] }],
      });
  }

  // ── Copyright ──
  const copyright = pages.map((p) => p.texte.match(/(?:©|copyright)\s*((?:19|20)\d{2})(?:\s*[-–]\s*((?:19|20)\d{2}))?/i)).find(Boolean);
  if (copyright) {
    const fin = Number(copyright[2] ?? copyright[1]);
    if (fin < c.annee)
      fix({
        prio: "bonus", cat: "Contenu", title: `Copyright daté de ${fin}`, where: "Pied de page",
        why: "Une année ancienne en bas de page donne l'impression d'un site abandonné.",
        blocks: [{ k: "swap", before: copyright[0], after: copyright[2] ? copyright[0].replace(copyright[2], String(c.annee)) : `${copyright[0]}-${c.annee}` }],
      });
  }

  // ── Textes de liens peu parlants ──
  const vagues = pages.flatMap((p) => p.liens.filter((l) => l.interne && TEXTE_LIEN_VAGUE.test(l.texte)).map((l) => ({ page: p.url, texte: l.texte, cible: l.href })));
  if (vagues.length >= 3)
    seo.push({
      id: "", impact: 1, effort: 1, title: "Textes de liens peu parlants", titres: false, donnees: false,
      why: `${vagues.length} liens disent seulement « ${[...new Set(vagues.map((v) => v.texte))].slice(0, 3).join(" », « ")} » (${listePages(vagues.map((v) => v.page))}). Google se sert du texte du lien pour comprendre la page visée.`,
      how: "Remplacer par un texte qui dit où mène le lien, par exemple « Voir nos menus » ou « Demander un devis de rénovation ».",
      blocks: [{ k: "steps", steps: vagues.slice(0, 8).map((v) => `**${nomPage(v.page)}** : « ${v.texte} » → mène à \`${nomPage(v.cible)}\``) }],
    });

  // ── Ce qui va bien ──
  if (vraisTel.length === 1) good.push({ title: "Un seul numéro de téléphone", detail: `**${vraisTel[0].valeur}** sur toutes les pages où un numéro apparaît.` });
  if (coord.adresses.length && ![...parRue.values()].some((v) => new Set(v.map((x) => x.numero)).size > 1)) good.push({ title: "Adresse cohérente", detail: `**${coord.adresses[0].texte}**, identique partout où elle apparaît.` });
  if (coord.reseaux.length && !factices.length) good.push({ title: "Réseaux sociaux reliés", detail: `${coord.reseaux.length} lien${coord.reseaux.length > 1 ? "s" : ""} vers les pages de l'entreprise.` });
  if (contacts.some((l) => l.type === "tel") && !items.some((i) => i.cat === "Contact" && i.title.startsWith("Le bouton"))) good.push({ title: "Téléphone cliquable", detail: "Les liens d'appel correspondent aux numéros affichés." });

  return { items, seo, good, coordonnees: coord };
}
