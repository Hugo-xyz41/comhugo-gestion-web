import type { Pagespeed } from "./pagespeed";
import { altDepuisFichier, cheminCourt, couper, nomDuSite, suggererDescription, suggererTitre, sujet, type Element } from "./suggestions";
import type { Exploration, PageLue } from "./robot";

/**
 * Contrôles de l'audit SEO, à partir de ce que le robot a réellement lu (et des mesures de Google si disponibles).
 * Chaque contrôle donne : critique, à améliorer, correct ou non vérifié — jamais de résultat supposé.
 * Notes : par catégorie, moyenne pondérée des contrôles vérifiés (correct = 1, à améliorer = ½, critique = 0), sur 100.
 */

export type Categorie = "technique" | "editorial" | "performance";
export type Niveau = "critique" | "a_ameliorer" | "correct" | "non_verifie";

export type Constat = {
  code: string;
  categorie: Categorie;
  niveau: Niveau;
  titre: string;
  detail: string;
  recommandation: string | null;
  pages: string[];
  /** Détail page par page : ce qui a été trouvé et le correctif proposé (50 au plus). */
  elements: Element[];
};

export type Notes = { globale: number | null; technique: number | null; editorial: number | null; performance: number | null };

export const LIBELLES_NIVEAU: Record<Niveau, string> = {
  critique: "Critique",
  a_ameliorer: "À améliorer",
  correct: "Correct",
  non_verifie: "Non vérifié",
};
export const LIBELLES_CATEGORIE: Record<Categorie, string> = { technique: "Technique", editorial: "Éditorial", performance: "Performance" };

/** Poids de chaque contrôle dans la note de sa catégorie. */
export const POIDS: Record<string, number> = {
  disponibilite: 3, temps_reponse: 2, https: 3, robots_txt: 1, sitemap: 2, indexabilite: 3, canonical: 1, erreurs_http: 3, liens_casses: 2,
  redirections: 1, structure_url: 1,
  title: 3, meta_description: 2, h1: 2, hierarchie: 1, contenu: 2, images_alt: 2, maillage: 2, duplication: 2,
  performance_generale: 3, core_web_vitals: 3, temps_chargement: 2, images_optimisees: 2, poids_pages: 2, ressources_bloquantes: 2, responsive: 2,
};
const POIDS_CATEGORIE: Record<Categorie, number> = { technique: 0.4, editorial: 0.35, performance: 0.25 };

export const SEUILS = {
  reponseCorrecteMs: 800,
  reponseLenteMs: 2000,
  titreMin: 15,
  titreMax: 65,
  descriptionMin: 70,
  descriptionMax: 160,
  motsCourt: 300,
  motsInsuffisant: 100,
  urlLongue: 115,
  lcpBonMs: 2500,
  lcpLentMs: 4000,
  poidsBon: 2_000_000,
  poidsLourd: 4_000_000,
};

const PAGES_MAX = 50;
const liste = (pages: Iterable<string>) => [...new Set(pages)].slice(0, PAGES_MAX);
const pire = (...niveaux: Niveau[]): Niveau =>
  niveaux.includes("critique") ? "critique" : niveaux.includes("a_ameliorer") ? "a_ameliorer" : niveaux.includes("correct") ? "correct" : "non_verifie";
const pluriel = (n: number, mot: string, motPluriel = `${mot}s`) => `${n} ${n > 1 ? motPluriel : mot}`;
const ko = (o: number) => `${Math.round(o / 1000)} Ko`;
const mo = (o: number) => `${(o / 1_000_000).toFixed(1).replace(".", ",")} Mo`;
const sec = (ms: number) => `${(ms / 1000).toFixed(1).replace(".", ",")} s`;

/** Page d'accueil réellement obtenue : on suit les redirections depuis l'adresse de départ. */
export function pageAccueil(e: Exploration): PageLue | null {
  let adresse: string | null = e.depart;
  for (let i = 0; i < 6 && adresse; i++) {
    const p = e.pages.find((x) => x.adresse === adresse);
    if (!p) return null;
    if (p.redirection && p.statut !== null && p.statut >= 300 && p.statut < 400) adresse = p.redirection;
    else return p;
  }
  return null;
}

const nonIndexable = (p: PageLue) => /noindex/i.test(p.analyse?.robots ?? "") || /noindex/i.test(p.robotsTag ?? "");

export function evaluer(e: Exploration, ps: { mesures: Pagespeed } | { erreur: string } | null): Constat[] {
  const c: Constat[] = [];
  const ajouter = (code: string, categorie: Categorie, niveau: Niveau, titre: string, detail: string, recommandation: string | null, pages: Iterable<string> = [], elements: Element[] = []) =>
    c.push({
      code, categorie, niveau, titre, detail,
      recommandation: niveau === "correct" || niveau === "non_verifie" ? null : recommandation,
      pages: liste(pages),
      elements: niveau === "correct" || niveau === "non_verifie" ? [] : elements.slice(0, PAGES_MAX),
    });

  const accueil = pageAccueil(e);
  const lues = e.pages.filter((p) => p.statut === 200 && p.analyse);
  const joignable = accueil !== null && accueil.statut === 200;
  const nv = (raison: string) => `Non vérifié : ${raison}.`;
  const raisonSansPage = "aucune page n'a pu être lue";
  const nom = nomDuSite(lues.map((p) => p.analyse!.titre));
  const sources = (cible: string) => [...(e.liens.get(cible) ?? [])].map(cheminCourt);
  const guillemets = (t: string) => `« ${couper(t, 90)} »`;

  // ── Technique ──────────────────────────────────────────────────────────────
  if (!accueil) ajouter("disponibilite", "technique", "critique", "Disponibilité du site", `Le site ne répond pas : ${e.pages[0]?.erreur ?? "aucune réponse"}.`, "Vérifiez l'hébergement, le nom de domaine et le certificat : le site est inaccessible pour les visiteurs et pour Google.", [e.depart]);
  else if (accueil.statut !== 200)
    ajouter("disponibilite", "technique", "critique", "Disponibilité du site", `La page d'accueil répond avec l'erreur ${accueil.statut ?? accueil.erreur}.`, "Rétablissez la page d'accueil : un site en erreur disparaît rapidement des résultats de recherche.", [accueil.adresse]);
  else ajouter("disponibilite", "technique", "correct", "Disponibilité du site", "La page d'accueil répond normalement.", null);

  if (accueil && accueil.statut !== null) {
    const ms = accueil.duree;
    const niveau: Niveau = ms <= SEUILS.reponseCorrecteMs ? "correct" : ms <= SEUILS.reponseLenteMs ? "a_ameliorer" : "critique";
    ajouter("temps_reponse", "technique", niveau, "Temps de réponse du serveur", `Le serveur commence à répondre en ${ms} ms (bon : moins de ${SEUILS.reponseCorrecteMs} ms).`, "Activez un cache de pages (extension de cache ou cache serveur), vérifiez les extensions lourdes et la version de PHP.", [accueil.adresse]);
  } else ajouter("temps_reponse", "technique", "non_verifie", "Temps de réponse du serveur", nv("le site n'a pas répondu"), null);

  if (!e.depart.startsWith("https://"))
    ajouter("https", "technique", "critique", "HTTPS", "L'adresse du site est en http:// : les échanges ne sont pas chiffrés et les navigateurs affichent « Non sécurisé ».", "Installez un certificat SSL, passez l'adresse du site en https:// et redirigez toutes les pages http:// vers https://.", [e.depart]);
  else if (e.httpVersHttps === false)
    ajouter("https", "technique", "a_ameliorer", "HTTPS", "Le site est en https://, mais la version http:// reste accessible sans redirection.", "Ajoutez une redirection permanente (301) de http:// vers https:// pour éviter les doublons et protéger les visiteurs.");
  else ajouter("https", "technique", "correct", "HTTPS", e.httpVersHttps ? "Le site est en https:// et la version http:// y renvoie." : "Le site est en https:// (redirection depuis http:// non vérifiable).", null);

  if (e.robots.statut === "non_verifie") ajouter("robots_txt", "technique", "non_verifie", "Fichier robots.txt", nv("le fichier n'a pas pu être lu"), null);
  else if (e.robots.statut === "absent") ajouter("robots_txt", "technique", "a_ameliorer", "Fichier robots.txt", "Aucun fichier robots.txt.", "Créez un fichier robots.txt (WordPress et les extensions SEO le font) et indiquez-y l'adresse du sitemap.");
  else if (e.robots.bloqueTout) ajouter("robots_txt", "technique", "critique", "Fichier robots.txt", "Le fichier robots.txt interdit tout le site aux moteurs de recherche.", "Retirez « Disallow: / » du robots.txt (dans WordPress : Réglages › Lecture, décochez « Demander aux moteurs de recherche de ne pas indexer ce site »).");
  else ajouter("robots_txt", "technique", "correct", "Fichier robots.txt", `Fichier présent${e.robots.sitemaps ? ", avec l'adresse du sitemap" : ""}.`, null);

  if (e.sitemap.adresse) ajouter("sitemap", "technique", "correct", "Sitemap XML", `Sitemap trouvé (${pluriel(e.sitemap.pages, "adresse")})${e.robots.sitemaps ? "" : ", mais non déclaré dans robots.txt"}.`, null, [e.sitemap.adresse]);
  else if (e.sitemap.verifie) ajouter("sitemap", "technique", "a_ameliorer", "Sitemap XML", "Aucun sitemap XML trouvé (ni dans robots.txt, ni aux adresses habituelles).", "Activez le sitemap (WordPress le propose d'office ; Yoast ou Rank Math aussi) et déclarez-le dans Google Search Console.");
  else ajouter("sitemap", "technique", "non_verifie", "Sitemap XML", nv("les adresses habituelles n'ont pas répondu"), null);

  if (!joignable) ajouter("indexabilite", "technique", "non_verifie", "Indexabilité des pages", nv(raisonSansPage), null);
  else {
    const bloquees = lues.filter(nonIndexable);
    const accueilBloque = accueil ? nonIndexable(accueil) : false;
    ajouter("indexabilite", "technique", accueilBloque ? "critique" : bloquees.length ? "a_ameliorer" : "correct", "Indexabilité des pages (meta robots)",
      bloquees.length ? `${pluriel(bloquees.length, "page")} demande${bloquees.length > 1 ? "nt" : ""} à ne pas être indexée${bloquees.length > 1 ? "s" : ""} (noindex)${accueilBloque ? ", dont la page d'accueil" : ""}.` : `Les ${pluriel(lues.length, "page lue", "pages lues")} peuvent être indexées.`,
      "Vérifiez que chaque « noindex » est voulu (mentions légales, panier…) ; retirez-le des pages qui doivent apparaître dans Google.", bloquees.map((p) => p.adresse),
      bloquees.map((p) => ({
        page: p.adresse,
        constat: `Consigne trouvée : ${[p.analyse?.robots && `balise robots « ${p.analyse.robots} »`, /noindex/i.test(p.robotsTag ?? "") && `en-tête X-Robots-Tag « ${p.robotsTag} »`].filter(Boolean).join(", ")}.`,
        correctif: p === accueil
          ? "La page d'accueil doit être indexée : retirer le « noindex » (réglages de l'extension SEO, et Réglages › Lecture de WordPress)."
          : "Si cette page doit apparaître dans Google, retirer le « noindex » dans les réglages SEO de la page ; sinon (mentions légales, remerciement…), rien à faire.",
      })));
  }

  if (!joignable) ajouter("canonical", "technique", "non_verifie", "Balises canonical", nv(raisonSansPage), null);
  else {
    const sans = lues.filter((p) => !p.analyse!.canonical);
    const ailleurs = lues.filter((p) => p.analyse!.canonical && new URL(p.analyse!.canonical).hostname.replace(/^www\./, "") !== new URL(p.adresse).hostname.replace(/^www\./, ""));
    ajouter("canonical", "technique", ailleurs.length ? "critique" : sans.length ? "a_ameliorer" : "correct", "Balises canonical",
      ailleurs.length ? `${pluriel(ailleurs.length, "page")} désigne${ailleurs.length > 1 ? "nt" : ""} un autre site comme page de référence.` : sans.length ? `${pluriel(sans.length, "page")} sans balise canonical.` : "Toutes les pages lues ont une balise canonical.",
      ailleurs.length ? "Corrigez la balise canonical : elle doit pointer vers la page elle-même sur ce site, sinon Google ignore la page." : "Activez les balises canonical (Yoast ou Rank Math le font automatiquement).",
      (ailleurs.length ? ailleurs : sans).map((p) => p.adresse),
      [
        ...ailleurs.map((p) => ({ page: p.adresse, constat: `La page désigne ${p.analyse!.canonical} comme page de référence.`, correctif: `Mettre la canonical sur la page elle-même : ${p.adresse}` })),
        ...sans.map((p) => ({ page: p.adresse, constat: "Aucune balise canonical.", correctif: `Ajouter une canonical vers ${p.adresse} (automatique avec Yoast, Rank Math ou SEOPress).` })),
      ]);
  }

  const enErreur = e.pages.filter((p) => p.statut === null || p.statut >= 400);
  if (e.pages.length === 0) ajouter("erreurs_http", "technique", "non_verifie", "Pages en erreur", nv(raisonSansPage), null);
  else
    ajouter("erreurs_http", "technique", enErreur.length ? "critique" : "correct", "Pages en erreur (erreurs HTTP)",
      enErreur.length ? `${pluriel(enErreur.length, "page")} en erreur : ${[...new Set(enErreur.map((p) => p.statut ?? p.erreur))].join(", ")}.` : `Aucune erreur sur les ${pluriel(e.pages.length, "adresse lue", "adresses lues")}.`,
      "Rétablissez ces pages ou redirigez-les (301) vers la page la plus proche, puis corrigez les liens qui y mènent.", enErreur.map((p) => p.adresse),
      enErreur.map((p) => {
        const depuis = sources(p.adresse);
        return {
          page: p.adresse,
          constat: `${p.statut ? `Erreur ${p.statut}` : `Pas de réponse (${p.erreur})`}${depuis.length ? ` ; liens vers cette adresse depuis : ${depuis.slice(0, 5).join(", ")}${depuis.length > 5 ? "…" : ""}` : e.dansSitemap.has(p.adresse) ? " ; adresse listée dans le sitemap" : ""}.`,
          correctif: p.statut === 404 || p.statut === 410
            ? `Créer une redirection 301 vers la page qui la remplace${depuis.length ? ", puis corriger le lien sur les pages indiquées" : ""}.`
            : "Erreur du serveur : vérifier la page dans WordPress (extension en conflit, page supprimée) et les journaux d'erreurs de l'hébergement.",
        };
      }));

  if (e.pages.length === 0) ajouter("liens_casses", "technique", "non_verifie", "Liens cassés", nv(raisonSansPage), null);
  else {
    const ciblesKo = new Set(enErreur.map((p) => p.adresse));
    const sourcesInternes = new Set<string>();
    for (const [cible, sources] of e.liens) if (ciblesKo.has(cible)) sources.forEach((s) => sourcesInternes.add(s));
    const externesKo = e.externes.filter((x) => x.statut === 404 || x.statut === 410 || (x.statut === null && /introuvable/.test(x.erreur ?? "")));
    const nbInternes = [...e.liens.keys()].filter((k) => ciblesKo.has(k)).length;
    ajouter("liens_casses", "technique", nbInternes ? "critique" : externesKo.length ? "a_ameliorer" : "correct", "Liens cassés",
      `${pluriel(nbInternes, "lien interne cassé", "liens internes cassés")}, ${pluriel(externesKo.length, "lien externe cassé", "liens externes cassés")} (${pluriel(e.externes.length, "lien externe vérifié", "liens externes vérifiés")}).`,
      "Corrigez ou retirez ces liens dans les pages indiquées.", [...sourcesInternes, ...externesKo.flatMap((x) => x.sources)],
      [
        ...[...e.liens].filter(([cible]) => ciblesKo.has(cible)).flatMap(([cible, srcs]) => {
          const p = enErreur.find((x) => x.adresse === cible);
          return [...srcs].map((src) => ({ page: src, constat: `Lien vers ${cible} (${p?.statut ? `erreur ${p.statut}` : "sans réponse"}).`, correctif: "Corriger ce lien vers la bonne page, ou le retirer." }));
        }),
        ...externesKo.flatMap((x) => x.sources.map((src) => ({ page: src, constat: `Lien externe vers ${x.adresse} (${x.statut ? `erreur ${x.statut}` : x.erreur}).`, correctif: "Remplacer par l'adresse actuelle du site visé, ou retirer le lien." }))),
      ]);
  }

  if (e.pages.length === 0) ajouter("redirections", "technique", "non_verifie", "Redirections", nv(raisonSansPage), null);
  else {
    const redirigees = new Set(e.pages.filter((p) => p.statut !== null && p.statut >= 300 && p.statut < 400).map((p) => p.adresse));
    redirigees.delete(e.depart);
    const sources = new Set<string>();
    for (const [cible, s] of e.liens) if (redirigees.has(cible)) s.forEach((x) => sources.add(x));
    const chaines = e.pages.filter((p) => p.redirection && e.pages.some((q) => q.adresse === p.redirection && q.redirection));
    ajouter("redirections", "technique", sources.size || chaines.length ? "a_ameliorer" : "correct", "Redirections",
      sources.size || chaines.length ? `${pluriel(redirigees.size, "lien interne passe", "liens internes passent")} par une redirection${chaines.length ? `, ${pluriel(chaines.length, "redirection en chaîne", "redirections en chaîne")}` : ""}.` : "Pas de lien interne vers une adresse redirigée.",
      "Faites pointer les liens directement vers l'adresse finale (menus, boutons, contenus).", [...sources, ...chaines.map((p) => p.adresse)],
      [
        ...[...e.liens].filter(([cible]) => redirigees.has(cible)).flatMap(([cible, srcs]) => {
          const finale = adresseFinale(e, cible);
          return [...srcs].map((src) => ({ page: src, constat: `Lien vers ${cible}, redirigé vers ${finale}.`, correctif: `Remplacer le lien par ${finale}` }));
        }),
        ...chaines.map((p) => ({ page: p.adresse, constat: `Redirection en chaîne : ${p.adresse} › ${p.redirection} › …`, correctif: `Rediriger directement vers ${adresseFinale(e, p.adresse)}` })),
      ]);
  }

  if (lues.length === 0) ajouter("structure_url", "technique", "non_verifie", "Structure des URL", nv(raisonSansPage), null);
  else {
    const douteuses = lues.filter((p) => {
      const u = new URL(p.adresse);
      return /[A-Z_]/.test(u.pathname) || p.adresse.length > SEUILS.urlLongue || [...u.searchParams.keys()].length > 1 || /%[0-9A-F]{2}/i.test(u.pathname) || /\?p=\d+/.test(p.adresse);
    });
    ajouter("structure_url", "technique", douteuses.length ? "a_ameliorer" : "correct", "Structure des URL",
      douteuses.length ? `${pluriel(douteuses.length, "adresse peu lisible", "adresses peu lisibles")} (majuscules, « _ », accents, paramètres ou plus de ${SEUILS.urlLongue} caractères).` : "Adresses courtes et lisibles.",
      "Préférez des adresses courtes en minuscules, avec des tirets (WordPress : Réglages › Permaliens › « Titre de la publication »), en redirigeant les anciennes.", douteuses.map((p) => p.adresse),
      douteuses.map((p) => {
        const u = new URL(p.adresse);
        const raisons = [/[A-Z]/.test(u.pathname) && "majuscules", /_/.test(u.pathname) && "« _ »", /%[0-9A-F]{2}/i.test(u.pathname) && "accents ou caractères spéciaux", [...u.searchParams.keys()].length > 1 && "paramètres", /\?p=\d+/.test(p.adresse) && "adresse par numéro (?p=)", p.adresse.length > SEUILS.urlLongue && `${p.adresse.length} caractères`].filter(Boolean);
        const propre = slug(p.analyse ? (sujet(p.analyse, p.adresse, nom) ?? "") : "") || slug(decodeURI(u.pathname));
        return { page: p.adresse, constat: `Adresse peu lisible : ${raisons.join(", ")}.`, correctif: propre ? `Identifiant proposé : /${propre}/ (puis rediriger l'ancienne adresse en 301).` : null };
      }));
  }

  // ── Éditorial ──────────────────────────────────────────────────────────────
  const editorial = (code: string, titre: string, calcul: () => void) =>
    lues.length === 0 ? ajouter(code, "editorial", "non_verifie", titre, nv(raisonSansPage), null) : calcul();
  const doublons = (valeur: (p: PageLue) => string | null) => {
    const groupes = new Map<string, string[]>();
    for (const p of lues) {
      const v = valeur(p);
      if (v) groupes.set(v, [...(groupes.get(v) ?? []), p.adresse]);
    }
    return [...groupes.values()].filter((g) => g.length > 1);
  };

  editorial("title", "Balises Title", () => {
    const sans = lues.filter((p) => !p.analyse!.titre);
    const longueur = lues.filter((p) => p.analyse!.titre && (p.analyse!.titre.length < SEUILS.titreMin || p.analyse!.titre.length > SEUILS.titreMax));
    const doubles = doublons((p) => p.analyse!.titre?.toLowerCase() ?? null);
    const morceaux = [sans.length && `${pluriel(sans.length, "page")} sans titre`, longueur.length && `${pluriel(longueur.length, "titre")} trop court${longueur.length > 1 ? "s" : ""} ou trop long${longueur.length > 1 ? "s" : ""} (idéal : ${SEUILS.titreMin} à ${SEUILS.titreMax} caractères)`, doubles.length && `${pluriel(doubles.length, "titre")} utilisé${doubles.length > 1 ? "s" : ""} sur plusieurs pages`].filter(Boolean);
    ajouter("title", "editorial", sans.length ? "critique" : longueur.length || doubles.length ? "a_ameliorer" : "correct", "Balises Title",
      morceaux.length ? `${morceaux.join(" ; ")}.` : "Chaque page a un titre unique de bonne longueur.",
      "Donnez à chaque page un titre unique de 50 à 60 caractères, avec le mot-clé principal au début (champ « Titre SEO » de Yoast ou Rank Math).",
      [...sans, ...longueur].map((p) => p.adresse).concat(doubles.flat()),
      lues.flatMap((p) => {
        const t = p.analyse!.titre;
        const autres = doubles.find((g) => g.includes(p.adresse))?.filter((x) => x !== p.adresse) ?? [];
        const souci = !t ? "Aucune balise title." : t.length < SEUILS.titreMin ? `Titre trop court (${t.length} caractères) : ${guillemets(t)}.` : t.length > SEUILS.titreMax ? `Titre trop long (${t.length} caractères, coupé par Google) : ${guillemets(t)}.` : autres.length ? `Titre ${guillemets(t)} identique sur : ${autres.map(cheminCourt).join(", ")}.` : null;
        if (!souci) return [];
        const proposition = suggererTitre(p.analyse!, p.adresse, nom);
        return [{ page: p.adresse, constat: souci, correctif: proposition ? `Titre proposé (${proposition.length} caractères) : « ${proposition} »` : "Rédiger un titre de 50 à 60 caractères qui décrit le sujet de la page." }];
      }));
  });

  editorial("meta_description", "Meta descriptions", () => {
    const sans = lues.filter((p) => !p.analyse!.description);
    const longueur = lues.filter((p) => p.analyse!.description && (p.analyse!.description.length < SEUILS.descriptionMin || p.analyse!.description.length > SEUILS.descriptionMax));
    const doubles = doublons((p) => p.analyse!.description?.toLowerCase() ?? null);
    const morceaux = [sans.length && `${pluriel(sans.length, "page")} sans meta description`, longueur.length && `${pluriel(longueur.length, "description")} hors de ${SEUILS.descriptionMin} à ${SEUILS.descriptionMax} caractères`, doubles.length && `${pluriel(doubles.length, "description")} en double`].filter(Boolean);
    ajouter("meta_description", "editorial", sans.length > lues.length / 2 ? "critique" : morceaux.length ? "a_ameliorer" : "correct", "Meta descriptions",
      morceaux.length ? `${morceaux.join(" ; ")}.` : "Chaque page a une description unique de bonne longueur.",
      "Rédigez pour chaque page une description de 120 à 155 caractères qui donne envie de cliquer (champ « Méta description » de l'extension SEO).",
      [...sans, ...longueur].map((p) => p.adresse).concat(doubles.flat()),
      lues.flatMap((p) => {
        const d = p.analyse!.description;
        const autres = doubles.find((g) => g.includes(p.adresse))?.filter((x) => x !== p.adresse) ?? [];
        const souci = !d ? "Aucune meta description : Google choisit lui-même un extrait." : d.length < SEUILS.descriptionMin ? `Description trop courte (${d.length} caractères) : ${guillemets(d)}.` : d.length > SEUILS.descriptionMax ? `Description trop longue (${d.length} caractères, coupée par Google) : ${guillemets(d)}.` : autres.length ? `Même description que : ${autres.map(cheminCourt).join(", ")}.` : null;
        if (!souci) return [];
        const proposition = suggererDescription(p.analyse!);
        return [{ page: p.adresse, constat: souci, correctif: proposition ? `Description proposée, tirée du texte de la page (à retoucher pour donner envie de cliquer) : « ${proposition} »` : "Rédiger 120 à 155 caractères : ce que propose la page, pour qui, où, et une incitation (devis, contact…)." }];
      }));
  });

  editorial("h1", "Titre principal (H1)", () => {
    const sans = lues.filter((p) => p.analyse!.h1 === 0);
    const plusieurs = lues.filter((p) => p.analyse!.h1 > 1);
    ajouter("h1", "editorial", sans.length > lues.length / 2 ? "critique" : sans.length || plusieurs.length ? "a_ameliorer" : "correct", "Titre principal (H1)",
      sans.length || plusieurs.length ? `${pluriel(sans.length, "page")} sans H1, ${pluriel(plusieurs.length, "page")} avec plusieurs H1.` : "Chaque page a un seul titre H1.",
      "Gardez un seul H1 par page, qui résume son sujet ; les autres titres en H2 et H3.", [...sans, ...plusieurs].map((p) => p.adresse),
      [
        ...sans.map((p) => {
          const premier = p.analyse!.titresTextes[0];
          const s2 = sujet(p.analyse!, p.adresse, nom);
          return {
            page: p.adresse,
            constat: premier ? `Aucun H1 ; le premier titre de la page est un H${premier.niveau} : « ${premier.texte} ».` : "Aucun titre (H1 à H6) sur la page.",
            correctif: premier && premier.niveau === 2 ? `Passer « ${premier.texte} » en H1.` : s2 ? `Ajouter un H1 en haut de la page, par exemple : « ${couper(s2, 70)} ».` : "Ajouter un H1 en haut de la page qui résume son sujet.",
          };
        }),
        ...plusieurs.map((p) => {
          const h1 = p.analyse!.titresTextes.filter((t) => t.niveau === 1).map((t) => t.texte);
          return {
            page: p.adresse,
            constat: `${p.analyse!.h1} H1 : ${h1.map((t) => `« ${t} »`).join(", ")}.`,
            correctif: h1.length > 1 ? `Garder « ${h1[0]} » en H1 ; passer ${h1.slice(1).map((t) => `« ${t} »`).join(", ")} en H2.` : "Garder un seul H1 et passer les autres en H2.",
          };
        }),
      ]);
  });

  editorial("hierarchie", "Hiérarchie des titres H1, H2, H3", () => {
    const sautes = lues.filter((p) => p.analyse!.titres.some((n, i, t) => i > 0 && n > t[i - 1] + 1));
    ajouter("hierarchie", "editorial", sautes.length ? "a_ameliorer" : "correct", "Hiérarchie des titres H1, H2, H3",
      sautes.length ? `${pluriel(sautes.length, "page saute", "pages sautent")} un niveau de titre (par exemple un H3 directement après le H1).` : "Les niveaux de titres se suivent dans l'ordre.",
      "Respectez l'ordre H1 › H2 › H3 : choisissez le niveau selon la structure du texte, pas selon la taille d'affichage.", sautes.map((p) => p.adresse),
      sautes.map((p) => {
        const t = p.analyse!.titresTextes;
        const sauts = t.flatMap((x, i) => (i > 0 && x.niveau > t[i - 1].niveau + 1 ? [{ avant: t[i - 1], apres: x }] : [])).slice(0, 3);
        return {
          page: p.adresse,
          constat: sauts.length
            ? sauts.map((x) => `H${x.avant.niveau} « ${couper(x.avant.texte, 50)} » suivi directement d'un H${x.apres.niveau} « ${couper(x.apres.texte, 50)} »`).join(" ; ") + "."
            : "Un niveau de titre est sauté.",
          correctif: sauts.length ? sauts.map((x) => `passer « ${couper(x.apres.texte, 50)} » en H${x.avant.niveau + 1}`).join(" ; ").replace(/^p/, "P") + " (ou garder le niveau et changer seulement la taille d'affichage)." : null,
        };
      }));
  });

  editorial("contenu", "Quantité de contenu", () => {
    const vides = lues.filter((p) => p.analyse!.mots < SEUILS.motsInsuffisant);
    const courts = lues.filter((p) => p.analyse!.mots >= SEUILS.motsInsuffisant && p.analyse!.mots < SEUILS.motsCourt);
    const accueilVide = accueil?.analyse ? accueil.analyse.mots < SEUILS.motsInsuffisant : false;
    ajouter("contenu", "editorial", accueilVide || vides.length > lues.length * 0.3 ? "critique" : vides.length || courts.length ? "a_ameliorer" : "correct", "Quantité de contenu",
      vides.length || courts.length ? `${pluriel(vides.length, "page")} avec moins de ${SEUILS.motsInsuffisant} mots, ${pluriel(courts.length, "page")} entre ${SEUILS.motsInsuffisant} et ${SEUILS.motsCourt} mots.` : `Toutes les pages lues ont au moins ${SEUILS.motsCourt} mots.`,
      "Étoffez les pages importantes (services, produits) : au moins 300 mots utiles, qui répondent aux questions des clients.", [...vides, ...courts].map((p) => p.adresse),
      [...vides, ...courts].map((p) => {
        const s2 = sujet(p.analyse!, p.adresse, nom);
        return {
          page: p.adresse,
          constat: `${p.analyse!.mots} mots de texte sur la page.`,
          correctif: `Ajouter environ ${Math.max(50, Math.ceil((SEUILS.motsCourt - p.analyse!.mots) / 50) * 50)} mots${s2 ? ` sur « ${couper(s2, 60)} »` : ""} : présentation, avantages, zone d'intervention, questions fréquentes, appel à l'action.`,
        };
      }));
  });

  editorial("images_alt", "Images sans attribut ALT", () => {
    const total = lues.reduce((s, p) => s + p.analyse!.images, 0);
    const sans = lues.reduce((s, p) => s + p.analyse!.imagesSansAlt, 0);
    ajouter("images_alt", "editorial", total && sans / total > 0.5 ? "critique" : sans ? "a_ameliorer" : "correct", "Images sans attribut ALT",
      total ? `${sans} image${sans > 1 ? "s" : ""} sur ${total} sans attribut ALT.` : "Aucune image dans les pages lues.",
      "Renseignez le « Texte alternatif » de chaque image dans la médiathèque (une courte description de l'image).", lues.filter((p) => p.analyse!.imagesSansAlt > 0).map((p) => p.adresse),
      lues.filter((p) => p.analyse!.imagesSansAlt > 0).map((p) => {
        const imgs = p.analyse!.imagesSansAltSources;
        const fichier = (src: string) => cheminCourt(src).split("/").pop() || src;
        const montrees = imgs.slice(0, 6);
        return {
          page: p.adresse,
          constat: `${p.analyse!.imagesSansAlt} image${p.analyse!.imagesSansAlt > 1 ? "s" : ""} sans ALT : ${montrees.map(fichier).join(", ")}${imgs.length > montrees.length || p.analyse!.imagesSansAlt > imgs.length ? "…" : ""}.`,
          correctif: montrees.map((src) => {
            const alt = altDepuisFichier(src);
            return `${fichier(src)} › ${alt ? `« ${alt} »` : "à décrire (nom de fichier peu parlant)"}`;
          }).join(" ; ") + ". Une image purement décorative peut garder un ALT vide.",
        };
      }));
  });

  editorial("maillage", "Liens internes et maillage", () => {
    const orphelines = [...e.dansSitemap].filter((a) => e.pages.some((p) => p.adresse === a && p.statut === 200) && !e.liens.has(a) && a !== e.depart && a !== accueil?.adresse);
    const sansLien = lues.filter((p) => p.analyse!.liensInternes.length === 0);
    const moyInt = Math.round(lues.reduce((s, p) => s + p.analyse!.liensInternes.length, 0) / lues.length);
    const moyExt = Math.round(lues.reduce((s, p) => s + p.analyse!.liensExternes.length, 0) / lues.length);
    ajouter("maillage", "editorial", orphelines.length || sansLien.length ? "a_ameliorer" : "correct", "Liens internes et maillage",
      `En moyenne ${moyInt} lien${moyInt > 1 ? "s" : ""} interne${moyInt > 1 ? "s" : ""} et ${moyExt} lien${moyExt > 1 ? "s" : ""} externe${moyExt > 1 ? "s" : ""} par page. ${pluriel(orphelines.length, "page")} sans aucun lien interne vers elle${e.sitemap.adresse ? "" : " (non vérifiable sans sitemap)"}, ${pluriel(sansLien.length, "page")} sans lien vers le reste du site.`,
      "Reliez chaque page à au moins deux ou trois autres pages du site (menus, liens dans le texte, « voir aussi »).", [...orphelines, ...sansLien.map((p) => p.adresse)],
      [
        ...orphelines.map((a) => {
          const p = e.pages.find((x) => x.adresse === a);
          const s2 = p?.analyse ? sujet(p.analyse, a, nom) : null;
          return { page: a, constat: "Aucun lien interne ne mène à cette page : elle n'est trouvée que par le sitemap.", correctif: `Ajouter un lien vers cette page${s2 ? ` (« ${couper(s2, 60)} »)` : ""} depuis la page d'accueil, une page proche ou le menu ; ou la supprimer si elle est obsolète.` };
        }),
        ...sansLien.map((p) => ({ page: p.adresse, constat: "La page ne contient aucun lien vers le reste du site.", correctif: "Ajouter le menu ou des liens vers 2 ou 3 pages proches (services, contact)." })),
      ]);
  });

  editorial("duplication", "Contenus en double", () => {
    const doubles = doublons((p) => p.analyse!.empreinte);
    ajouter("duplication", "editorial", doubles.length ? "a_ameliorer" : "correct", "Contenus en double",
      doubles.length ? `${pluriel(doubles.length, "groupe")} de pages au texte identique.` : "Pas de page au texte identique parmi les pages lues.",
      "Réécrivez ou regroupez les pages identiques, ou désignez la page de référence avec une balise canonical.", doubles.flat(),
      doubles.flatMap((g) => g.map((a, i) => ({
        page: a,
        constat: `Texte identique à : ${g.filter((x) => x !== a).map(cheminCourt).join(", ")}.`,
        correctif: i === 0 ? "Garder cette page comme référence et réécrire les autres." : `Réécrire le texte de cette page, ou la rediriger (301) vers ${cheminCourt(g[0])} si elle fait doublon.`,
      }))));
  });

  // ── Performance ────────────────────────────────────────────────────────────
  const m = ps && "mesures" in ps ? ps.mesures : null;
  const sansGoogle = ps === null ? "mesure Google PageSpeed non configurée (clé absente)" : "erreur" in ps ? `Google PageSpeed : ${ps.erreur}` : "";
  const parGoogle = (code: string, titre: string, calcul: (m: Pagespeed) => void) => (m ? calcul(m) : ajouter(code, "performance", "non_verifie", titre, nv(sansGoogle), null));
  const parScore = (s: number): Niveau => (s >= 0.9 ? "correct" : s >= 0.5 ? "a_ameliorer" : "critique");

  parGoogle("performance_generale", "Performance générale (Google, mobile)", (m) =>
    m.note === null
      ? ajouter("performance_generale", "performance", "non_verifie", "Performance générale (Google, mobile)", nv("Google n'a pas donné de note"), null)
      : ajouter("performance_generale", "performance", m.note >= 90 ? "correct" : m.note >= 50 ? "a_ameliorer" : "critique", "Performance générale (Google, mobile)", `Note Google PageSpeed sur mobile : ${m.note}/100.`, "Commencez par les points « À améliorer » ci-dessous (images, ressources bloquantes, cache).", [m.adresse]));

  parGoogle("core_web_vitals", "Core Web Vitals (vrais visiteurs)", (m) => {
    const t = m.terrain;
    if (!t) return ajouter("core_web_vitals", "performance", "non_verifie", "Core Web Vitals (vrais visiteurs)", nv("Google n'a pas assez de visites réelles de ce site"), null);
    const cats = [t.lcpMs?.categorie, t.inpMs?.categorie, t.cls?.categorie].filter((x): x is NonNullable<typeof x> => !!x);
    const niveau: Niveau = cats.includes("lent") ? "critique" : cats.includes("moyen") ? "a_ameliorer" : cats.length ? "correct" : "non_verifie";
    const morceaux = [t.lcpMs && `LCP ${sec(t.lcpMs.valeur)}`, t.inpMs && `INP ${Math.round(t.inpMs.valeur)} ms`, t.cls && `CLS ${t.cls.valeur.toFixed(2).replace(".", ",")}`].filter(Boolean);
    ajouter("core_web_vitals", "performance", niveau, "Core Web Vitals (vrais visiteurs)", `${morceaux.join(" · ")} — données des 28 derniers jours ${t.source === "page" ? "pour cette page" : "pour l'ensemble du site"}.`, "Améliorez d'abord la mesure la plus lente : LCP (image principale, serveur), INP (scripts), CLS (dimensions des images et bandeaux).", [m.adresse]);
  });

  parGoogle("temps_chargement", "Temps de chargement", (m) => {
    const lcp = m.labo.lcpMs;
    if (lcp === null) return ajouter("temps_chargement", "performance", "non_verifie", "Temps de chargement", nv("Google n'a pas mesuré l'affichage"), null);
    ajouter("temps_chargement", "performance", lcp <= SEUILS.lcpBonMs ? "correct" : lcp <= SEUILS.lcpLentMs ? "a_ameliorer" : "critique", "Temps de chargement",
      `Contenu principal affiché en ${sec(lcp)} sur mobile (bon : moins de ${sec(SEUILS.lcpBonMs)})${m.labo.fcpMs !== null ? ` ; premier affichage en ${sec(m.labo.fcpMs)}` : ""}.`,
      "Allégez l'image principale, activez la mise en cache et un chargement différé des images sous la ligne de flottaison.", [m.adresse]);
  });

  parGoogle("images_optimisees", "Optimisation des images", (m) => {
    const i = m.diagnostics.images;
    if (!i) return ajouter("images_optimisees", "performance", "non_verifie", "Optimisation des images", nv("diagnostic absent de la réponse de Google"), null);
    ajouter("images_optimisees", "performance", parScore(i.score), "Optimisation des images",
      i.gainOctets ? `Environ ${ko(i.gainOctets)} pourraient être économisés sur les images.` : "Pas de gain important repéré sur les images.",
      "Compressez les images et servez-les en WebP ou AVIF, à la bonne taille (extension d'optimisation d'images).", [m.adresse]);
  });

  parGoogle("poids_pages", "Poids des pages", (m) => {
    const p = m.diagnostics.poidsOctets;
    const html = lues.length ? Math.round(lues.reduce((s, x) => s + x.octets, 0) / lues.length) : null;
    if (p === null) return ajouter("poids_pages", "performance", "non_verifie", "Poids des pages", nv("poids total non mesuré par Google"), null);
    ajouter("poids_pages", "performance", p <= SEUILS.poidsBon ? "correct" : p <= SEUILS.poidsLourd ? "a_ameliorer" : "critique", "Poids des pages",
      `Page d'accueil : ${mo(p)} au total${html ? ` ; code HTML moyen des pages : ${ko(html)}` : ""}.`,
      "Réduisez le poids : images compressées, vidéos hébergées ailleurs, extensions et polices inutiles retirées.", [m.adresse]);
  });

  parGoogle("ressources_bloquantes", "Ressources bloquant le rendu", (m) => {
    const r = m.diagnostics.ressourcesBloquantes;
    if (!r) return ajouter("ressources_bloquantes", "performance", "non_verifie", "Ressources bloquant le rendu", nv("diagnostic absent de la réponse de Google"), null);
    ajouter("ressources_bloquantes", "performance", parScore(r.score), "Ressources bloquant le rendu",
      r.gainMs ? `Les fichiers CSS et JavaScript retardent l'affichage d'environ ${r.gainMs} ms.` : "Pas de ralentissement notable dû aux CSS et JavaScript.",
      "Différez les scripts non essentiels et regroupez ou allégez les CSS (extension d'optimisation : différer le JavaScript, CSS critique).", [m.adresse]);
  });

  if (lues.length === 0 && !m) ajouter("responsive", "performance", "non_verifie", "Affichage mobile (responsive)", nv(raisonSansPage), null);
  else {
    const sans = lues.filter((p) => !p.analyse!.viewport);
    const google = m?.diagnostics.viewport;
    const niveau: Niveau = pire(sans.length ? (accueil?.analyse && !accueil.analyse.viewport ? "critique" : "a_ameliorer") : "correct", google === false ? "critique" : "correct");
    ajouter("responsive", "performance", niveau, "Affichage mobile (responsive)",
      sans.length ? `${pluriel(sans.length, "page")} sans réglage d'affichage mobile (balise viewport).` : `Les pages lues sont prévues pour le mobile (balise viewport)${google === true ? ", confirmé par Google" : ""}.`,
      "Ajoutez la balise viewport et vérifiez l'affichage sur téléphone (thème responsive).", sans.map((p) => p.adresse));
  }

  return c;
}

/** Notes sur 100 ; une catégorie sans aucun contrôle vérifié n'a pas de note. */
export function noter(constats: Constat[]): Notes {
  const points: Record<Niveau, number | null> = { correct: 1, a_ameliorer: 0.5, critique: 0, non_verifie: null };
  const note = (cat: Categorie) => {
    let total = 0;
    let poids = 0;
    for (const k of constats.filter((x) => x.categorie === cat)) {
      const p = points[k.niveau];
      if (p === null) continue;
      const w = POIDS[k.code] ?? 1;
      total += p * w;
      poids += w;
    }
    return poids ? Math.round((total / poids) * 100) : null;
  };
  const notes = { technique: note("technique"), editorial: note("editorial"), performance: note("performance") };
  let total = 0;
  let poids = 0;
  for (const cat of Object.keys(notes) as Categorie[]) {
    if (notes[cat] === null) continue;
    total += notes[cat]! * POIDS_CATEGORIE[cat];
    poids += POIDS_CATEGORIE[cat];
  }
  return { globale: poids ? Math.round(total / poids) : null, ...notes };
}

/** Adresse finale après les redirections connues. */
function adresseFinale(e: Exploration, adresse: string): string {
  let a = adresse;
  for (let i = 0; i < 6; i++) {
    const p = e.pages.find((x) => x.adresse === a);
    if (!p?.redirection) break;
    a = p.redirection;
  }
  return a;
}

/** « Création de Site_Internet » → « creation-de-site-internet ». */
function slug(texte: string): string {
  return texte
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "")
    .split("-").filter(Boolean).slice(0, 8).join("-");
}
