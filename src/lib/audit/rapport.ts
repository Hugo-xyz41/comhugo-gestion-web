import type { Constat, Notes } from "@/lib/seo/controles";
import { POIDS, pageAccueil } from "@/lib/seo/controles";
import type { Exploration, OutilsAudit } from "@/lib/seo/robot";
import { nomDuSite } from "@/lib/seo/suggestions";
import type { PageCollectee } from "./collecte";
import { controlerCoherence } from "./coherence";
import { schemaContenu, type Bloc, type BlocDonnees, type ContenuAudit, type Correctif, type Optimisation, type Positif, type PropositionTitre } from "./contenu";
import { controlerSite, liste, nomPage } from "./controles";
import { verifierOrthographe, type OutilOrthographe } from "./orthographe";
import { proposerDonnees, proposerTitres } from "./propositions";

/**
 * Rapport complet d'un audit SEO (un seul audit, gratuit) : contrôles SEO de l'audit, contrôles du contenu, cohérence
 * des coordonnées et des liens, orthographe (correcteur gratuit LanguageTool) et propositions d'optimisation.
 */

export const IMAGES_PESEES = 30;

/** Effort estimé pour corriger chaque contrôle SEO (1 facile … 3 lourd). */
const EFFORT: Record<string, number> = {
  title: 1, meta_description: 1, h1: 1, hierarchie: 1, images_alt: 1, canonical: 1, robots_txt: 1, sitemap: 1, indexabilite: 1, https: 2,
  redirections: 2, liens_casses: 1, erreurs_http: 2, structure_url: 3, contenu: 3, maillage: 2, duplication: 2, temps_reponse: 2,
  performance_generale: 3, core_web_vitals: 3, temps_chargement: 2, images_optimisees: 2, poids_pages: 2, ressources_bloquantes: 3, responsive: 3,
};
const borne = (n: number) => Math.min(3, Math.max(1, Math.round(n)));

function etapesDesElements(k: Constat): Bloc[] {
  if (!k.elements.length) return [];
  const lignes = k.elements.slice(0, 12).map((x) => `**${nomPage(x.page)}** : ${x.constat}${x.correctif ? ` → ${x.correctif}` : ""}`);
  if (k.elements.length > 12) lignes.push(`… et ${k.elements.length - 12} autre(s) : voir le détail de l'audit dans l'application.`);
  return [{ k: "steps", steps: lignes }];
}

/** Contrôles de l'audit SEO : critique → à corriger en premier ; à améliorer → optimisation ; correct → ce qui va bien. */
export function convertirConstats(constats: Constat[], titres: PropositionTitre[]): { items: Correctif[]; seo: Optimisation[]; good: Positif[] } {
  const items: Correctif[] = [];
  const seo: Optimisation[] = [];
  const good: Positif[] = [];
  const titresDejaTraites = titres.length > 0;
  for (const k of constats) {
    if (k.niveau === "non_verifie") continue;
    if (k.niveau === "correct") {
      good.push({ title: k.titre, detail: k.detail });
      continue;
    }
    if (titresDejaTraites && (k.code === "title" || k.code === "meta_description")) continue;
    if (k.niveau === "critique")
      items.push({
        id: "", type: "fix", prio: "urgent", cat: "SEO", title: k.titre, where: k.pages.length ? liste(k.pages) : "Tout le site", why: k.detail,
        blocks: [...(k.recommandation ? [{ k: "text" as const, label: "Que faire", text: k.recommandation }] : []), ...etapesDesElements(k)],
      });
    else
      seo.push({
        id: "", impact: borne(POIDS[k.code] ?? 1), effort: EFFORT[k.code] ?? 2, title: k.titre, why: k.detail, how: k.recommandation ?? "",
        blocks: etapesDesElements(k), titres: false, donnees: false,
      });
  }
  if (titresDejaTraites) {
    const t = constats.find((k) => k.code === "title");
    const d = constats.find((k) => k.code === "meta_description");
    const constatsTitres = [t, d].filter((k): k is Constat => Boolean(k && (k.niveau === "critique" || k.niveau === "a_ameliorer")));
    seo.push({
      id: "", impact: 3, effort: 1, titres: true, donnees: false, blocks: [],
      title: "Titres et descriptions pour Google",
      why: `${constatsTitres.map((k) => k.detail).join(" ")} Google coupe les titres vers 60 caractères et les descriptions vers 155.`.trim(),
      how: "Extension SEO (Yoast, Rank Math…) › « Titre SEO » et « Méta description » de chaque page. Les propositions ci-dessous sont tirées du texte de chaque page : modifiez-les ici (le compteur passe au rouge si c'est trop long), puis copiez-les.",
    });
  }
  return { items, seo, good };
}

const PRIO = { urgent: 0, important: 1, bonus: 2 } as const;
const pl = (n: number, mot: string, motPluriel = `${mot}s`) => `${n} ${n > 1 ? motPluriel : mot}`;

export function assemblerRapport(e: {
  site: { nom: string; url: string }; date: string; pages: string[]; constructeur: string | null; notes: Notes;
  parties: { items: Correctif[]; seo: Optimisation[]; good: Positif[] }[]; titles: PropositionTitre[]; donnees: BlocDonnees[];
  remarques: string[]; fautes: number;
}): ContenuAudit {
  const items = e.parties.flatMap((p) => p.items).sort((a, b) => PRIO[a.prio] - PRIO[b.prio]).map((x, i) => ({ ...x, id: `i${i + 1}` }));
  const seo = e.parties.flatMap((p) => p.seo).map((x, i) => ({ ...x, id: `s${i + 1}` }));
  const good = e.parties.flatMap((p) => p.good).slice(0, 40);
  const urgents = items.filter((i) => i.prio === "urgent" && i.type === "fix").length;
  const correctifs = items.filter((i) => i.prio !== "urgent" && i.type === "fix").length;
  const verifs = items.filter((i) => i.type === "check").length;
  const n = e.notes;
  const resume = [
    n.globale !== null ? `Note SEO **${n.globale}/100** (technique ${n.technique ?? "–"}, éditorial ${n.editorial ?? "–"}, performance ${n.performance ?? "–"}).` : "",
    `${pl(urgents, "urgence")}, ${pl(correctifs, "correctif")}, ${pl(verifs, "point")} à vérifier et ${pl(seo.length, "piste")} d'optimisation.`,
    e.fautes ? `${pl(e.fautes, "faute")} d'orthographe ou de grammaire repérée${e.fautes > 1 ? "s" : ""}.` : "",
  ].filter(Boolean).join(" ");
  return schemaContenu.parse({
    version: 1, site: { nom: e.site.nom.slice(0, 200), url: e.site.url.slice(0, 500) }, date: e.date, pages: e.pages.map((p) => p.slice(0, 2048)),
    constructeur: e.constructeur, resume, items, seo, titles: e.titles, donnees: e.donnees, good, notes: e.notes, remarques: e.remarques,
  });
}

export type OutilsRapport = { robot: OutilsAudit; orthographe?: OutilOrthographe };

/** Construit le rapport complet à partir de ce que l'audit SEO vient de lire. */
export async function construireRapport(e: {
  site: { nom: string; url: string }; exploration: Exploration; collectees: PageCollectee[]; constats: Constat[]; notes: Notes;
  constructeur: string | null; outils: OutilsRapport; aujourdhui: string;
}): Promise<ContenuAudit> {
  const { exploration, collectees: pages } = e;
  const accueilLu = pageAccueil(exploration);
  const origine = accueilLu?.adresse ?? exploration.depart;
  const remarques: string[] = [];

  // Poids réel des images (requête légère), les premières rencontrées d'abord.
  const poidsImages = new Map<string, number>();
  const images = [...new Set(pages.flatMap((p) => p.images.map((i) => i.src)))].filter((s) => /\.(jpe?g|png|webp|gif|avif)(\?|$)/i.test(s)).slice(0, IMAGES_PESEES);
  for (const src of images) {
    await e.outils.robot.attendre(200);
    const r = await e.outils.robot.lire(src, { tete: true });
    if (r.ok && r.statut === 200 && r.octets) poidsImages.set(src, r.octets);
  }

  const contenu = controlerSite({ pages, poidsImages });
  const coherence = controlerCoherence({ pages, origine, annee: Number(e.aujourdhui.slice(0, 4)) });
  let orthographe = { items: [] as Correctif[], fautes: 0 };
  if (e.outils.orthographe) {
    const o = await verifierOrthographe(pages, e.outils.orthographe, e.outils.robot.attendre);
    orthographe = o;
    if (o.remarque) remarques.push(o.remarque);
  } else remarques.push("Orthographe non vérifiée.");

  const lues = exploration.pages.filter((p) => p.statut === 200 && p.analyse).map((p) => ({ adresse: p.adresse, analyse: p.analyse! }));
  // Nom du site pour les titres : celui de la fiche s'il figure dans les titres actuels, sinon la fin commune des titres (si courte).
  const sansAccents = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const nomFiche = e.site.nom.trim();
  const detecte = nomDuSite(lues.map((p) => p.analyse.titre));
  const nom = nomFiche && lues.filter((p) => sansAccents(p.analyse.titre ?? "").includes(sansAccents(nomFiche))).length >= 2 ? nomFiche : detecte && detecte.length <= 30 ? detecte : null;
  const titles = proposerTitres(lues, nom, coherence.coordonnees.ville, accueilLu?.adresse ?? null);
  const donnees = proposerDonnees({ pages, nom: nom ?? e.site.nom, origine, coord: coherence.coordonnees, accueil: pages.find((p) => p.url === accueilLu?.adresse) ?? pages[0] ?? null });
  const seoAudit = convertirConstats(e.constats, titles);

  return assemblerRapport({
    site: e.site, date: e.aujourdhui, pages: pages.map((p) => p.url), constructeur: e.constructeur, notes: e.notes,
    parties: [coherence, contenu, orthographe.items.length ? { items: orthographe.items, seo: [], good: [] } : { items: [], seo: [], good: e.outils.orthographe && !remarques.length ? [{ title: "Orthographe", detail: "Aucune faute repérée par le correcteur dans le texte des pages." }] : [] }, seoAudit, { items: [], ...donnees }],
    titles, donnees: donnees.donnees, remarques, fautes: orthographe.fautes,
  });
}
